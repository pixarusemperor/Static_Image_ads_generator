import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// Run directly against the TypeScript module using Node 22+ native type stripping
// (invoke with: node --experimental-strip-types --test scripts/test-offline-resilience.mjs)
import * as store from '../src/components/studio/lib/offline-store.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('enqueueMutation deduplicates repeated offline saves per key keeping latest payload', () => {
  const storage = makeMemoryStorage();
  const r1 = store.enqueueMutation({ key: 'page:PUT:p1', method: 'PUT', url: '/api/studio/pages/p1', body: { canvas_json: '{"v":1}' } }, storage);
  const r2 = store.enqueueMutation({ key: 'page:PUT:p2', method: 'PUT', url: '/api/studio/pages/p2', body: { canvas_json: '{"v":1}' } }, storage);
  const r3 = store.enqueueMutation({ key: 'page:PUT:p1', method: 'PUT', url: '/api/studio/pages/p1', body: { canvas_json: '{"v":2}' } }, storage);

  assert.equal(r1.persisted, true);
  assert.equal(r2.persisted, true);
  assert.equal(r3.persisted, true);
  const q = store.readQueue(storage);
  assert.equal(q.length, 2);
  const p1 = q.find((m) => m.key === 'page:PUT:p1');
  assert.equal(p1.body.canvas_json, '{"v":2}');
});

test('enqueueMutation returns persisted=false when storage throws QuotaExceededError', () => {
  const storage = makeMemoryStorage();
  store.enqueueMutation({ key: 'page:PUT:p1', method: 'PUT', url: '/p1', body: { v: 1 } }, storage);
  const quotaStorage = {
    getItem: (k) => storage.getItem(k),
    setItem: () => {
      const err = new Error('Quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    },
    removeItem: (k) => storage.removeItem(k),
  };
  const res = store.enqueueMutation({ key: 'page:PUT:p2', method: 'PUT', url: '/p2', body: { v: 2 } }, quotaStorage);
  assert.equal(res.persisted, false);
  const live = store.readQueue(storage);
  assert.equal(live.length, 1);
  assert.equal(live[0].key, 'page:PUT:p1');
});

test('fetchWithRetry retries transient 503 and returns parsed JSON on recovery', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    if (calls === 1) {
      return new Response(JSON.stringify({ error: 'busy' }), { status: 503 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  const res = await store.fetchWithRetry('https://example.test/api', {
    retries: 2,
    baseDelayMs: 5,
    fetchImpl: fakeFetch,
    isOnline: () => true,
  });
  assert.equal(calls, 2);
  assert.deepEqual(res, { ok: true });
});

test('fetchWithRetry fails fast with OfflineError without calling fetch when offline', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    return new Response('{}', { status: 200 });
  };
  await assert.rejects(
    () => store.fetchWithRetry('https://example.test/api', { fetchImpl: fakeFetch, isOnline: () => false }),
    (err) => err.name === 'OfflineError'
  );
  assert.equal(calls, 0);
});

test('fetchWithRetry does not retry non-retryable 400 client errors', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    return new Response(JSON.stringify({ error: 'bad input' }), { status: 400 });
  };
  await assert.rejects(
    () => store.fetchWithRetry('https://example.test/api', { retries: 3, baseDelayMs: 5, fetchImpl: fakeFetch, isOnline: () => true }),
    /bad input/
  );
  assert.equal(calls, 1);
});

test('fetchWithRetry does not replay mutations on 204 No Content or non-JSON 200', async () => {
  let calls204 = 0;
  const fake204 = async () => {
    calls204++;
    return new Response(null, { status: 204 });
  };
  const res204 = await store.fetchWithRetry('https://example.test/api', {
    method: 'DELETE',
    retries: 3,
    baseDelayMs: 5,
    fetchImpl: fake204,
    isOnline: () => true,
  });
  assert.equal(calls204, 1);
  assert.equal(res204, undefined);

  let callsHtml = 0;
  const fakeHtml = async () => {
    callsHtml++;
    return new Response('<html>ok</html>', { status: 200 });
  };
  await assert.rejects(
    () => store.fetchWithRetry('https://example.test/api', {
      method: 'POST',
      body: { a: 1 },
      retries: 3,
      baseDelayMs: 5,
      fetchImpl: fakeHtml,
      isOnline: () => true,
    }),
    SyntaxError
  );
  assert.equal(callsHtml, 1);
});

test('isRetryableStatus classifies 408/429/5xx as retryable and other 4xx as fatal', () => {
  assert.equal(store.isRetryableStatus(408), true);
  assert.equal(store.isRetryableStatus(429), true);
  assert.equal(store.isRetryableStatus(500), true);
  assert.equal(store.isRetryableStatus(503), true);
  assert.equal(store.isRetryableStatus(400), false);
  assert.equal(store.isRetryableStatus(401), false);
  assert.equal(store.isRetryableStatus(403), false);
  assert.equal(store.isRetryableStatus(404), false);
  assert.equal(store.isRetryableStatus(422), false);
});

test('dequeueIfNotNewer removes stale entry while preserving newer mutation and other keys', () => {
  const storage = makeMemoryStorage();
  store.enqueueMutation({ key: 'page:PUT:p1', method: 'PUT', url: '/p1', body: { v: 1 }, updatedAt: 100 }, storage);
  store.enqueueMutation({ key: 'design:rename:d1', method: 'PUT', url: '/d1', body: { name: 'New' }, updatedAt: 250 }, storage);
  store.enqueueMutation({ key: 'page:PUT:p2', method: 'PUT', url: '/p2', body: { v: 1 }, updatedAt: 150 }, storage);

  const after1 = store.dequeueIfNotNewer('design:rename:d1', 200, storage);
  assert.equal(after1.length, 3);
  assert.equal(after1.find((m) => m.key === 'design:rename:d1')?.body.name, 'New');

  const after2 = store.dequeueIfNotNewer('page:PUT:p1', 100, storage);
  assert.equal(after2.length, 2);
  assert.equal(after2.find((m) => m.key === 'page:PUT:p1'), undefined);
  assert.ok(after2.find((m) => m.key === 'page:PUT:p2'));

  store.dequeueIfNotNewer('design:rename:d1', 250, storage);
  const after4 = store.dequeueIfNotNewer('page:PUT:p2', 200, storage);
  assert.equal(after4.length, 0);
  assert.equal(store.readQueue(storage).length, 0);
  assert.equal(storage.getItem('superads:v1:outbox'), null);
});

test('isRetryableError rejects non-retryable 4xx and accepts offline/timeout/408/429/5xx', () => {
  assert.equal(store.isRetryableError(Object.assign(new Error('not found'), { status: 404 })), false);
  assert.equal(store.isRetryableError(Object.assign(new Error('bad request'), { status: 400 })), false);
  assert.equal(store.isRetryableError(Object.assign(new Error('timeout'), { status: 408 })), true);
  assert.equal(store.isRetryableError(Object.assign(new Error('rate limited'), { status: 429 })), true);
  assert.equal(store.isRetryableError(Object.assign(new Error('server error'), { status: 503 })), true);
  assert.equal(store.isRetryableError(new store.OfflineError()), true);
  assert.equal(store.isRetryableError(new TypeError('Failed to fetch')), true);
});

test('flushQueue replays mutations in order and keeps un-synced tail on mid-flush failure', async () => {
  const storage = makeMemoryStorage();
  store.enqueueMutation({ key: 'page:PUT:p1', method: 'PUT', url: '/p1', body: { a: 1 } }, storage);
  store.enqueueMutation({ key: 'page:PUT:p2', method: 'PUT', url: '/p2', body: { a: 2 } }, storage);
  store.enqueueMutation({ key: 'page:PUT:p3', method: 'PUT', url: '/p3', body: { a: 3 } }, storage);

  const seen = [];
  const fakeFetch = async (url) => {
    seen.push(url);
    if (url === '/p2') throw new Error('network drop');
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const result = await store.flushQueue({ storage, fetchImpl: fakeFetch, isOnline: () => true, timeoutMs: 2000 });
  assert.equal(result.flushed, 1);
  assert.equal(result.dropped.length, 0);
  assert.equal(result.remaining.length, 2);
  assert.equal(result.remaining[0].key, 'page:PUT:p2');
  assert.equal(result.remaining[1].key, 'page:PUT:p3');
  assert.equal(seen[0], '/p1');
});

test('flushQueue preserves mutations enqueued or superseded during an in-flight flush', async () => {
  const storage = makeMemoryStorage();
  store.enqueueMutation({ key: 'page:PUT:p1', method: 'PUT', url: '/p1', body: { v: 1 } }, storage);

  const fakeFetch = async (url) => {
    if (url === '/p1') {
      store.enqueueMutation({ key: 'page:PUT:p1', method: 'PUT', url: '/p1', body: { v: 2 } }, storage);
      store.enqueueMutation({ key: 'page:PUT:p2', method: 'PUT', url: '/p2', body: { v: 1 } }, storage);
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const result = await store.flushQueue({ storage, fetchImpl: fakeFetch, isOnline: () => true, timeoutMs: 2000 });
  assert.equal(result.flushed, 1);
  assert.equal(result.remaining.length, 2);
  assert.deepEqual(result.remaining.find((m) => m.key === 'page:PUT:p1')?.body, { v: 2 });
  assert.deepEqual(result.remaining.find((m) => m.key === 'page:PUT:p2')?.body, { v: 1 });
  assert.equal(store.readQueue(storage).length, 2);
});

test('flushQueue drops non-retryable 4xx entries without blocking later queued edits', async () => {
  const storage = makeMemoryStorage();
  store.enqueueMutation({ key: 'page:PUT:missing', method: 'PUT', url: '/missing', body: { v: 1 } }, storage);
  store.enqueueMutation({ key: 'page:PUT:ok', method: 'PUT', url: '/ok', body: { v: 2 } }, storage);

  const fakeFetch = async (url) => {
    if (url === '/missing') {
      return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const result = await store.flushQueue({ storage, fetchImpl: fakeFetch, isOnline: () => true, timeoutMs: 2000 });
  assert.equal(result.flushed, 1);
  assert.equal(result.dropped.length, 1);
  assert.equal(result.dropped[0].key, 'page:PUT:missing');
  assert.equal(result.remaining.length, 0);
  assert.equal(store.readQueue(storage).length, 0);
});

test('next.config.ts configures immutable cache for /templates and no-cache for /sw.js', async () => {
  const mod = await import('../next.config.ts');
  const cfg = mod.default;
  assert.equal(cfg.compress, true);
  assert.equal(typeof cfg.headers, 'function');
  const rules = await cfg.headers();
  const tplRule = rules.find((r) => r.source === '/templates/:path*');
  const swRule = rules.find((r) => r.source === '/sw.js');
  assert.ok(tplRule && tplRule.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('immutable')));
  assert.ok(swRule && swRule.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('no-cache')));
});

test('public/templates/thumbnails WebP assets exist and are >=10x smaller than PNG counterparts', () => {
  const dir = path.join(repoRoot, 'public/templates/thumbnails');
  const expected = ['1-a', '1-b', '2-a', '3-a', '3-b', '4-a', '5-a', 'custom', 'ladbible-237'];
  let pngSum = 0;
  let webpSum = 0;
  for (const id of expected) {
    const pngPath = path.join(dir, `${id}.png`);
    const webpPath = path.join(dir, `${id}.webp`);
    assert.ok(fs.existsSync(webpPath), `Missing WebP thumbnail: ${id}.webp`);
    const pngSize = fs.statSync(pngPath).size;
    const webpSize = fs.statSync(webpPath).size;
    pngSum += pngSize;
    webpSum += webpSize;
    assert.ok(webpSize < pngSize, `${id}.webp (${webpSize}B) should be smaller than ${id}.png (${pngSize}B)`);
  }
  const ratio = pngSum / webpSum;
  assert.ok(ratio >= 10, `Expected >=10x thumbnail reduction, got ${ratio.toFixed(1)}x`);
});

test('public/sw.js uses superads-v3, caches fonts and plate thumbs/previews, and returns 401 directly without stale cache', async () => {
  const swPath = path.join(repoRoot, 'public/sw.js');
  const swSource = fs.readFileSync(swPath, 'utf-8');
  const listeners = new Map();
  const cacheStore = new Map();
  const fetchCalls = [];
  let fetchHandler = async () => new Response('ok', { status: 200 });

  function getBucket(name) {
    if (!cacheStore.has(name)) cacheStore.set(name, new Map());
    return cacheStore.get(name);
  }

  const cachesMock = {
    open: async (name) => {
      const bucket = getBucket(name);
      return {
        match: async (req) => {
          const key = typeof req === 'string' ? req : req.url;
          return bucket.get(key) || null;
        },
        put: async (req, res) => {
          const key = typeof req === 'string' ? req : req.url;
          bucket.set(key, res);
        },
        delete: async (req) => {
          const key = typeof req === 'string' ? req : req.url;
          return bucket.delete(key);
        },
      };
    },
    keys: async () => [...cacheStore.keys()],
    delete: async (name) => cacheStore.delete(name),
  };

  const sandbox = {
    URL,
    Request,
    Response,
    Headers,
    AbortController,
    setTimeout,
    clearTimeout,
    caches: cachesMock,
    fetch: async (req, init) => {
      const url = typeof req === 'string' ? req : req.url;
      fetchCalls.push(url);
      return fetchHandler(url, init);
    },
    self: {
      location: { origin: 'https://superads.test' },
      addEventListener: (type, fn) => listeners.set(type, fn),
      skipWaiting: () => {},
      clients: { claim: () => {} },
    },
  };

  vm.runInNewContext(swSource, sandbox, { filename: 'public/sw.js' });
  assert.equal(vm.runInNewContext('CACHE_VERSION', sandbox), 'superads-v3');

  const dispatchFetch = async (url, mode = 'cors') => {
    let responsePromise = null;
    const waitUntils = [];
    const req = { url, method: 'GET', mode };
    listeners.get('fetch')({
      request: req,
      respondWith: (p) => { responsePromise = p; },
      waitUntil: (p) => { waitUntils.push(p); },
    });
    const res = responsePromise ? await responsePromise : null;
    await Promise.allSettled(waitUntils);
    return res;
  };

  const makeBasicResponse = (body, status = 200, url = '') => {
    const res = new Response(body, { status });
    Object.defineProperty(res, 'type', { value: 'basic' });
    Object.defineProperty(res, 'url', { value: url });
    return res;
  };

  const thumbUrl1 = 'https://superads.test/api/presets/plate/scene.jpg?thumb=1';
  const thumbUrl2 = 'https://superads.test/api/presets/plate/scene_deadbeef.webp?dir=thumbs';
  const origUrl1 = 'https://superads.test/api/presets/plate/scene.jpg';
  const origUrl2 = 'https://superads.test/api/presets/plate/scene.webp';

  fetchHandler = async (url) => makeBasicResponse(`bytes:${url}`, 200, url);

  const t1First = await dispatchFetch(thumbUrl1);
  assert.equal(await t1First.text(), `bytes:${thumbUrl1}`);
  const callsAfterFirst = fetchCalls.length;
  const t1Second = await dispatchFetch(thumbUrl1);
  assert.equal(await t1Second.text(), `bytes:${thumbUrl1}`);
  assert.equal(fetchCalls.length, callsAfterFirst, '?thumb=1 must hit cache-first');

  const t2First = await dispatchFetch(thumbUrl2);
  assert.equal(await t2First.text(), `bytes:${thumbUrl2}`);
  const callsAfterT2 = fetchCalls.length;
  const t2Second = await dispatchFetch(thumbUrl2);
  assert.equal(await t2Second.text(), `bytes:${thumbUrl2}`);
  assert.equal(fetchCalls.length, callsAfterT2, '?dir=thumbs must hit cache-first');

  assert.equal(await dispatchFetch(origUrl1), null, 'full original .jpg plate must bypass SW cache-first');
  assert.equal(await dispatchFetch(origUrl2), null, 'full original .webp plate must bypass SW cache-first');

  const assetsUrl = 'https://superads.test/api/assets?brand=AZADI';
  let lastSignal = null;
  fetchHandler = async (url, init) => {
    lastSignal = init?.signal || null;
    return makeBasicResponse(JSON.stringify({ assets: ['cached'] }), 200, url);
  };
  const okRes = await dispatchFetch(assetsUrl);
  assert.equal(okRes.status, 200);
  assert.ok(lastSignal, 'network-first API fetch must pass AbortController signal');
  assert.ok(cacheStore.get('superads-v3-api')?.has(assetsUrl));

  fetchHandler = async () => { throw new Error('timeout'); };
  const fallbackRes = await dispatchFetch(assetsUrl);
  assert.equal(fallbackRes.status, 200, 'timeout/offline must fall back to cached 200');

  fetchHandler = async (url) => makeBasicResponse(JSON.stringify({ error: 'unauthorized' }), 401, url);
  const unauthRes = await dispatchFetch(assetsUrl);
  assert.equal(unauthRes.status, 401, '401 on /api/assets must return 401 directly instead of stale cached 200');
  assert.equal(cacheStore.get('superads-v3-api')?.has(assetsUrl), false, 'stale entry should be cleared on 401');

  const designsUrl = 'https://superads.test/api/studio/designs';
  fetchHandler = async (url) => makeBasicResponse(JSON.stringify({ designs: ['d1'] }), 200, url);
  await dispatchFetch(designsUrl);
  assert.ok(cacheStore.get('superads-v3-api')?.has(designsUrl));
  fetchHandler = async (url) => makeBasicResponse(JSON.stringify({ error: 'unauthorized' }), 401, url);
  const designsUnauth = await dispatchFetch(designsUrl);
  assert.equal(designsUnauth.status, 401);
  assert.equal(cacheStore.get('superads-v3-api')?.has(designsUrl), false, 'stale /api/studio/designs entry must be cleared on 401');
});
