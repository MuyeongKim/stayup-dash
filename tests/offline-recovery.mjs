// Node-only storage failures. No real map data, browser profile or network access.
import test from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../offline-map-engine.js', import.meta.url), 'utf8');

function fixture(firstFailure) {
  const requests = [];
  const indexedDB = {
    open() {
      const req = {};
      requests.push(req);
      if (requests.length === 1 && firstFailure === 'throw') throw Error('unavailable');
      req.result = {
        closed: false,
        close() { this.closed = true; },
        transaction(store) {
          if (this.closed) throw Error('closed');
          if (store === 'meta') throw Error('epoch unavailable');
          assert.equal(store, 'packs');
          return {objectStore: () => ({
            getAll() {
              const query = {result: []};
              queueMicrotask(() => query.onsuccess());
              return query;
            }
          })};
        }
      };
      const blocked = requests.length === 1 && firstFailure === 'blocked';
      queueMicrotask(() => blocked ? req.onblocked() : req.onsuccess());
      return req;
    }
  };
  const window = {indexedDB, maplibregl: {}, pmtiles: {}};
  const document = {
    createElement: () => ({}),
    head: {appendChild: link => queueMicrotask(() => link.onload())}
  };
  vm.runInNewContext(source, {window, indexedDB, document, location: {href:'https://example.org/'},
    AbortController, TextEncoder, URL, crypto, setTimeout, clearTimeout});
  return {engine: window.STAYUP_OFFLINE, requests};
}

test('a temporary synchronous storage failure does not poison later map reads', async () => {
  const {engine, requests} = fixture('throw');
  await assert.rejects(engine.list(), /unavailable/);
  await Promise.all([engine.list(), engine.list()]);
  assert.equal(requests.length, 2);
});

test('a blocked open can be retried, and a late success closes only its own handle', async () => {
  const {engine, requests} = fixture('blocked');
  await assert.rejects(engine.list(), /다른 STAY UP/);
  await engine.list();
  requests[0].onsuccess();
  assert.equal(requests[0].result.closed, true);
  await engine.list();
  assert.equal(requests.length, 2);
});

test('an unexpectedly closed map database reconnects on the next operation', async () => {
  const {engine, requests} = fixture();
  await engine.list();
  const db = requests[0].result;
  db.closed = true;
  db.onclose?.();
  await engine.list();
  assert.equal(requests.length, 2);
});

test('repeated failed epoch reads leave no download abort listeners', async () => {
  const {engine} = fixture();
  const {signal} = new AbortController();
  for (let i = 0; i < 500; i++) {
    await assert.rejects(engine.download({signal, bbox:[127,35,127.01,35.01], maxZoom:1}), /epoch unavailable/);
    assert.equal(getEventListeners(signal, 'abort').length, 0);
  }
});
