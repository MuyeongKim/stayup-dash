// Run with node --test tests/offline-entry.mjs. No browser or network required.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const worker = await readFile(new URL('../service-worker.js', import.meta.url), 'utf8');
const manifest = JSON.parse(await readFile(new URL('../offline-shell.json', import.meta.url), 'utf8'));
const scope = 'https://example.org/stayup/';
const app = scope + 'stayup-dash.html';
function fixture({ready = true, online = false, storageError = false} = {}) {
  const handlers = {};
  const cache = {
    async match(url) {
      if (url === scope + '__stayup_offline_ready__') return Response.json({build: manifest.build});
      if (url === scope + 'offline-shell.json') return Response.json(manifest);
      if (manifest.assets.some(asset => scope + asset.path === url)) return new Response('local');
    }
  };
  vm.runInNewContext(worker, {
    self: {registration: {scope}, addEventListener(type, handler) { handlers[type] = handler; }},
    URL, Response, AbortController, setTimeout, clearTimeout,
    caches: {
      async keys() {
        if (storageError) throw new Error('CacheStorage unavailable');
        return ready ? ['stayup-shell-' + manifest.build + '-fixture'] : [];
      },
      async open() { return cache; }
    },
    async fetch() {
      if (online) return new Response('online');
      throw new TypeError('offline');
    }
  });
  return (path, mode = 'navigate') => {
    let result;
    handlers.fetch({
      request: {url: new URL(path, scope).href, headers: new Headers(), method: 'GET', mode},
      respondWith(response) { result = response; }
    });
    return result;
  };
}

test('offline entry redirects to the prepared dashboard and preserves query parameters', async () => {
  const request = fixture();
  for (const path of ['./', 'index.html']) {
    const query = '?view=wall&name=a%2Bb';
    const redirect = await request(path + query);
    assert.equal(redirect?.status, 302);
    assert.equal(redirect.headers.get('location'), app + query);
    assert.equal(await (await request(redirect.headers.get('location'))).text(), 'local');
  }
});

test('online entry uses the server and an unprepared shell never redirects offline', async () => {
  assert.equal(await (await fixture({online: true})('./')).text(), 'online');
  await assert.rejects(fixture({ready: false})('index.html'), /offline/);
});

test('storage failures do not block online navigation', async () => {
  const request = fixture({online: true, storageError: true});
  for (const path of ['./', 'index.html', app]) {
    assert.equal(await (await request(path)).text(), 'online');
  }
});

test('entry fallback excludes non-navigation requests and unrelated paths', () => {
  const request = fixture();
  assert.equal(request('./', 'cors'), undefined);
  assert.equal(request('index.html', 'same-origin'), undefined);
  assert.equal(request('../'), undefined);
  assert.equal(request('other/index.html'), undefined);
  assert.equal(request('https://other.example.org/stayup/'), undefined);
});
