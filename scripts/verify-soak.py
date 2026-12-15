"""Read the raw local log independently. Never use a partial run as a pass."""
import argparse
import json
import time
from pathlib import Path
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))
DAY = 86400000


def require(ok, message):
    if not ok:
        raise ValueError(message)


def verify(directory):
    status = json.loads((directory / 'status.json').read_text())
    if status['status'] == 'stopped' and not status['samples']:
        require(json.loads((directory / 'result.json').read_text()) == status, '종료 기록 불일치')
        print('첫 신호 수신 전 중단')
        return 2
    last = None
    max_gap = 0
    cells = set()
    with (directory / 'heartbeat.jsonl').open() as log:
        for i, line in enumerate(log, 1):
            row = json.loads(line)
            s = row['sample']
            require(s['runId'] == status['runId'] and i == s['beats'], f'신호 불연속 {i}')
            require(not s['errors'] and s['status'] in ['running', 'passed'], str(s['errors']))
            require(s['clockChecks'] == i and s['minutes'] == s['snapshotChecks'], f'검사 누락 {i}')
            if last:
                delta = row['receivedAt'] - last['receivedAt']
                mono = row['serverElapsedMs'] - last['serverElapsedMs']
                prev = last['sample']
                require(prev['status'] == 'running', '종료 신호 중복')
                require(min(delta, mono) > 0 and max(delta, mono, s['maxGapMs']) <= 90000, f'시각 불연속 {i}')
                max_gap = max(max_gap, delta, mono)
                require(0 <= s['writes'] - prev['writes'] <= 1, f'저장 순서 {i}')
                require(s['wallRevision'] >= prev['lastWriteRevision'], f'동기화 지연 {i}')
                require(s['renewals'] >= prev['renewals'], f'편집권 갱신 순서 {i}')
            else:
                first = row
            n = s['writes'] - 1
            cell = chr(65 + (n // 12) % 12) + str(n % 12 + 1)
            require(n >= 0 and s['lastCell'] == cell, f'조회 순서 {i}')
            cells.add(cell)
            last = row
    require(last is not None, '신호 없음')
    start = datetime.fromtimestamp(s['startedAt'] / 1000, KST)
    print('시작', start.isoformat(), '최종 수신', datetime.fromtimestamp(last['receivedAt'] / 1000, KST).isoformat())
    print('경과 초', s['elapsedMs']/1000, '검증한 분', s['minutes'], '격자 종류', len(cells),
          '신호', i, '최대 수신 간격 초', max_gap/1000, '갱신', s['renewals'])
    require(status['status'] in ['running', 'passed', 'stopped'], status.get('reason', '서버 실패'))
    if status['status'] == 'running':
        require(time.time()*1000 - last['receivedAt'] <= 90000, '신호 중단')
        print('진행 중')
        return 2
    result = json.loads((directory / 'result.json').read_text())
    require(result == status and result['samples'] == i and result['sample'] == s, '종료 기록 불일치')
    if status['status'] == 'stopped':
        print('중도 종료 · 24시간 검증 미완료')
        return 2
    require(s['status'] == 'passed' and s['writes'] == s['minutes'] == 1440 and len(cells) == 144, '검사 미완료')
    require(s['elapsedMs'] >= DAY and s['at'] - s['startedAt'] >= DAY, '브라우저 24시간 미달')
    require(last['serverElapsedMs'] >= DAY - 1000 and last['receivedAt'] - first['receivedAt'] >= DAY - 1000,
            '서버 경과 시간 미달')
    require(s['revision'] == s['wallRevision'] and s['renewals'] > 0, '편집권 또는 최종 버전 오류')
    print('24시간 연속 운용 검증 통과')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    args = parser.parse_args()
    try:
        code = verify(args.directory)
    except (OSError, KeyError, TypeError, ValueError) as error:
        parser.exit(1, f'검증 실패 · {error}\n')
    parser.exit(code or 0)
