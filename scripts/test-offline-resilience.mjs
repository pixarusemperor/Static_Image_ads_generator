import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
  store.enqueueMutation({ key: 'page:PUT:p1', method: 'PUT', url: '/api/studio/pages/p1', body: { canvas_json: '{"v":1}' } }, storage);
  store.enqueueMutation({ key: 'page:PUT:p2', method: 'PUT', url: '/api/studio/pages/p2', body: { canvas_json: '{"v":1}' } }, storage);
  store.enqueueMutation({ key: 'page:PUT:p1', method: 'PUT', url: '/api/studio/pages/p1', body: { canvas_json: '{"v":2}' } }, storage);

  const q = store.readQueue(storage);
  assert.equal(q.length, 2);
  const p1 = q.find((m) => m.key === 'page:PUT:p1');
  assert.equal(p1.body.canvas_json, '{"v":2}');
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
  assert.equal(result.remaining.length, 2);
  assert.equal(result.remaining[0].key, 'page:PUT:p2');
  assert.equal(result.remaining[1].key, 'page:PUT:p3');
  assert.equal(seen[0], '/p1');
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
  const expected = ['1-a', '1-b', '2-a', '3-a', '3-b', '4-a', '5-a', 'custom'];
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
