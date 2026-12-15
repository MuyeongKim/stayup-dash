"""Serve one immutable, loopback-only STAY UP practice run and audit its real time."""
import hashlib
import json
import mimetypes
import os
import signal
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DAY = 86_400_000
LIMIT = 90_000


def stamp():
    return time.time_ns() // 1_000_000


def monotonic():
    return time.monotonic_ns() // 1_000_000


def save(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    tmp.replace(path)


class Audit:
    def __init__(self, directory, build, url):
        self.directory = directory
        self.started = self.last = monotonic()
        self.last_wall = stamp()
        self.result = dict(build=build, url=url, status='waiting', samples=0,
                           pid=os.getpid(), maxServerGapMs=0)
        save(directory / 'status.json', self.result)

    def finish(self, status, reason):
        self.result.update(status=status, reason=reason, endedAt=stamp())
        save(self.directory / 'status.json', self.result)
        save(self.directory / 'result.json', self.result)

    def gap(self):
        return max(stamp() - self.last_wall, monotonic() - self.last)

    def check_timeout(self):
        if self.gap() > LIMIT:
            self.finish('failed', '상태 신호가 90초 넘게 끊겼습니다.')
        elif monotonic() - self.started > DAY + 300_000:
            self.finish('failed', '종료 결과 미수신')

    def receive(self, sample):
        r = self.result
        # A retried POST after a lost reply is not another clock sample.
        prev = r.get('sample', {})
        if prev and all(sample[k] == prev[k] for k in ('runId', 'beats', 'at', 'status')):
            return
        now, wall, gap = monotonic(), stamp(), self.gap()
        if not r['samples']:
            self.started = now
            r.update(runId=sample['runId'], firstReceivedAt=wall, status='running')
            gap = 0
        duration = now - self.started
        event = dict(receivedAt=wall, serverElapsedMs=duration, serverGapMs=gap, sample=sample)
        with (self.directory / 'heartbeat.jsonl').open('a', encoding='utf-8') as log:
            log.write(json.dumps(event, ensure_ascii=False, allow_nan=False) + '\n')
            log.flush()
            if r['samples'] % 6 == 0 or sample['status'] != 'running':
                os.fsync(log.fileno())
        self.last, self.last_wall = now, wall
        r.update(samples=r['samples'] + 1, maxServerGapMs=max(gap, r['maxServerGapMs']), **event)
        if sample['errors'] or sample['status'] == 'failed':
            self.finish('failed', '브라우저 검사 실패')
        elif sample['runId'] != r['runId'] or sample['beats'] != prev.get('beats', 0) + 1:
            self.finish('failed', '실행 식별자 변경 또는 신호 누락')
        elif gap > LIMIT or sample['maxGapMs'] > LIMIT:
            self.finish('failed', '90초 초과 중단')
        elif sample['status'] == 'passed':
            # Receipt of the first message follows the browser start by a few ms.
            ok = (sample['elapsedMs'] >= DAY and sample['at'] - sample['startedAt'] >= DAY
                  and min(duration, wall - r['firstReceivedAt']) >= DAY - 1000
                  and sample['minutes'] == sample['snapshotChecks'] == sample['writes'] == 1440
                  and sample['revision'] == sample['wallRevision'])
            self.finish('passed' if ok else 'failed', '24시간 검사 완료' if ok else '종료 조건 미달')
        else:
            save(self.directory / 'status.json', r)


class Handler(BaseHTTPRequestHandler):
    timeout = 1

    def log_message(self, *args):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if self.headers.get('Host') != self.server.address or path not in self.server.files:
            return self.send_error(404)
        data = self.server.files[path]
        self.send_response(200)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Type', mimetypes.guess_type(path)[0] or 'application/octet-stream')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if (self.path != '/heartbeat' or self.headers.get('Host') != self.server.address
                or self.headers.get('Origin') != 'http://' + self.server.address
                or self.headers.get_content_type() != 'application/json'):
            return self.send_error(403)
        try:
            n = int(self.headers.get('Content-Length', '0'))
            if not 0 < n <= 32768:
                return self.send_error(413)
            data = json.loads(self.rfile.read(n))
            self.server.audit.receive(data)
        except (KeyError, ValueError, TypeError):
            return self.send_error(400)
        self.send_response(204)
        self.end_headers()


def main():
    os.umask(0o077)
    files = {}
    manifest = json.loads((ROOT / 'offline-shell.json').read_text())
    for asset in manifest['assets']:
        data = (ROOT / asset['path']).read_bytes()
        if hashlib.sha256(data).hexdigest() != asset['sha256']:
            raise ValueError(asset['path'])
        files['/' + asset['path']] = data
    for path in ['tests/soak-map.html', 'offline-shell.json', 'service-worker.js']:
        files['/' + path] = (ROOT / path).read_bytes()
    with HTTPServer(('127.0.0.1', 0), Handler) as server:
        server.timeout = 1
        server.files = files
        server.address = '127.0.0.1:' + str(server.server_port)
        url = 'http://' + server.address + '/tests/soak-map.html'
        directory = ROOT / 'output' / 'soak' / datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        directory.mkdir(parents=True)
        save(directory / 'hashes.json', {k: hashlib.sha256(v).hexdigest() for k, v in files.items()})
        server.audit = Audit(directory, manifest['build'], url)
        # Finish an in-flight write before recording a manual shutdown.
        stopping = False

        def request_stop(signum, frame):
            nonlocal stopping
            stopping = True

        signal.signal(signal.SIGINT, request_stop)
        signal.signal(signal.SIGTERM, request_stop)
        print(directory, url, flush=True)
        while server.audit.result['status'] in ('waiting', 'running'):
            if stopping:
                server.audit.finish('stopped', '24시간 도달 전 수동 종료')
                break
            server.handle_request()
            if server.audit.result['status'] in ('waiting', 'running'):
                server.audit.check_timeout()
        print(server.audit.result['status'], flush=True)


if __name__ == '__main__':
    main()
