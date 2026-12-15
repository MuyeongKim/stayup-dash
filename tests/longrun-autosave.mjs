// node --test tests/longrun-autosave.mjs
// Simulated clock, file writer and download sink. No real files or browser permissions.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../stayup-dash.html', import.meta.url), 'utf8');
function section(first, last) {
  const start = html.indexOf(first);
  const end = html.indexOf(last, start);
  assert.ok(start >= 0 && end > start, first);
  return html.slice(start, end);
}
const interval = Number(html.match(/setInterval\(autoSaveTick,\s*(\d+)\)/)[1]);
const source = [
  section('function p2(', 'function clamp('),
  section('function sanInt(', 'function sanSafetyLimit('),
  section('function validMapData(', 'function decodeMapData('),
  section('function backupFileName(', 'var lastManualBackup'),
  section('var AUTOSAVE_MIN', 'function refreshAutoSavePill('),
  section('function autoSaveTick(', 'function buildReport('),
  section('function exportPayload(', 'function mapBlobClear(')
].join('\n');

function session() {
  let time = Date.UTC(2026, 11, 15, 12);
  const sink = {file: 0, download: 0, abort: 0};
  const handle = {
    name: 'training.json',
    async createWritable() {
      let pending;
      return {
        async write(body) {
          if (sink.deny) throw new DOMException('access denied', 'NotAllowedError');
          pending = JSON.parse(body);
          if (sink.onWrite) sink.onWrite();
        },
        async close() { sink.last = pending; sink.file++; },
        async abort() { sink.abort++; }
      };
    }
  };
  const env = {
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [time])); }
      static now() { return time; }
    },
    S: {meta: {revision: 1}, ui: {autoSave: true}, mission: {title: '훈련'},
        grid: {mapVer: 1, hasMap: true, mapId: 'map-A'}},
    MAPDATA: 'data:image/png;base64,AAAA', mapVerLoaded: 1, mapIdLoaded: 'map-A',
    aiCache: {image: 'sample'}, aiImageIds: () => ['image'], aiWarm() {},
    APP_VERSION: 'test', MAX_IMPORT_BYTES: 24*1024*1024, TextEncoder,
    PRACTICE_MODE: false, mapCharCap: () => 1024, refreshAutoSavePill() {},
    clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
    ownsEditorLock: () => !sink.lockLost,
    download(name, body) {
      if (sink.blocked) throw Error('download blocked');
      sink.name = name;
      sink.last = JSON.parse(body);
      sink.download++;
    }
  };
  vm.runInNewContext(source, env);
  env.autoSaveHandle = handle;
  async function tick(step = interval) {
    time += step;
    env.autoSaveTick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(env.autoSaveBusy, false);
  }
  return {env, sink, tick};
}

test('48시간 가상 운용 중 지정 파일 쓰기, 지도 누락 복구, 권한 상실과 다운로드 전환', async t => {
  const {env, sink, tick} = session();
  assert.equal(interval, 30_000);
  const day = 24*3600*1000 / interval;
  for (let i = 1; i <= day; i++) {
    // Every hour: one unchanged tick and one delayed map load.
    const unchanged = i % 120 === 2;
    const loading = i % 120 === 3;
    if (!unchanged && i % 120 !== 4) env.S.meta.revision++;
    if (loading) {
      env.S.grid.mapVer++;
      env.mapVerLoaded++;
      env.S.grid.mapId = 'map-' + i;
      env.MAPDATA = 'data:image/png;base64,' + Buffer.from(String(i)).toString('base64');
    } else {
      env.mapIdLoaded = env.S.grid.mapId;
    }
    const before = sink.file;
    await tick();
    assert.equal(sink.file - before, Number(!unchanged && !loading));
    if (loading) {
      assert.match(env.autoSaveErr, /지도/);
      continue;
    }
    assert.equal(env.autoSaveErr, '');
    assert.equal(sink.last.meta.revision, env.S.meta.revision);
    assert.equal(sink.last.grid.mapId, env.S.grid.mapId);
    assert.equal(sink.last.map, env.MAPDATA);
    assert.equal(sink.last.aiImages.image, env.aiCache.image);
  }
  assert.equal(sink.file, 2832);
  sink.deny = true;
  env.S.meta.revision++;
  await tick();
  assert.equal(sink.abort, 1);
  assert.equal(env.autoSaveHandle, null);
  assert.match(env.autoSaveErr, /NotAllowedError/);
  for (let i = 2; i <= day; i++) {
    env.S.meta.revision++;
    const before = sink.download;
    await tick();
    assert.equal(sink.download - before, Number(i % 20 === 0));
  }
  assert.equal(sink.download, 144);
  assert.equal(env.autoSaveErr, '');
  assert.equal(sink.last.meta.revision, env.S.meta.revision);
  assert.equal(sink.last.map, env.MAPDATA);
  assert.match(sink.name, /^stayup-자동보관-훈련-/);
  t.diagnostic('5,760 scheduled ticks · 2,832 file writes · 144 download requests · 24 delayed maps');
});

test('시계가 1시간 뒤로 보정돼도 변경된 자료는 다음 주기에 백업', async () => {
  for (const mode of ['file', 'download']) {
    const {env, sink, tick} = session();
    if (mode === 'download') env.autoSaveHandle = null;
    await tick();
    env.S.meta.revision++;
    await tick(interval - 3600_000);
    assert.equal(sink[mode], 2, mode);
    assert.equal(sink.last.meta.revision, env.S.meta.revision);
  }
});

test('쓰기 도중 편집권 상실 시 파일 변경 취소 후 다시 저장', async () => {
  const {sink, tick} = session();
  sink.onWrite = () => { sink.lockLost = true; };
  await tick();
  assert.equal(sink.file, 0);
  assert.equal(sink.abort, 1);
  await tick();
  assert.equal(sink.file, 0);
  sink.onWrite = null;
  sink.lockLost = false;
  await tick();
  assert.equal(sink.file, 1);
});

test('절전 복귀 후 지연된 다운로드 실패를 다음 검사에서 복구하고 중복 요청 차단', async () => {
  const {env, sink, tick} = session();
  env.autoSaveHandle = null;
  await tick();
  env.S.meta.revision++;
  sink.blocked = true;
  await tick(8*3600_000);
  assert.match(env.autoSaveErr, /download blocked/);
  assert.equal(sink.download, 1);
  sink.blocked = false;
  await tick();
  assert.equal(sink.download, 2);
  assert.equal(env.autoSaveErr, '');
  await tick(3600_000);
  assert.equal(sink.download, 2);
});

test('쓰기 중 지도 교체 시 백업 상태에는 저장한 파일의 버전을 표시', async () => {
  const {env, sink, tick} = session();
  sink.onWrite = () => {
    env.S.meta.revision++;
    env.S.grid.mapId = env.mapIdLoaded = 'map-B';
    env.S.grid.mapVer = ++env.mapVerLoaded;
    env.MAPDATA = 'data:image/png;base64,BBBB';
  };
  await tick();
  assert.equal(sink.last.grid.mapId, 'map-A');
  assert.equal(env.autoSavedMapVer, sink.last.grid.mapVer);
  assert.notEqual(env.autoSavedMapVer, env.S.grid.mapVer);
  sink.onWrite = null;
  await tick();
  assert.equal(sink.last.grid.mapId, 'map-B');
  assert.equal(sink.last.map, env.MAPDATA);
  assert.equal(env.autoSavedMapVer, env.S.grid.mapVer);
});
