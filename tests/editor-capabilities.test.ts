import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

// Pure relative imports so Node 22 `--experimental-strip-types --test` runs directly
// without requiring node_modules/tsx, and `tsx --test` also runs cleanly in CI.
import {
  buildPlateUrl,
  resolvePlateFile,
  sanitizePlateDir,
  withPlatePreviewParam,
} from '../src/core/presets/plate-store.ts';
import {
  computeExportMultiplier,
  computeFitScale,
  guardFabricHiddenTextarea,
  isEditableKeyboardTarget,
  normalizeHexColor,
  transformTextCase,
} from '../src/core/layers/studio-utils.ts';

function withTempPlateDir(fn: (dir: string) => void) {
  const prev = process.env.SANDHA_PLATE_DIR;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-preview-test-'));
  process.env.SANDHA_PLATE_DIR = dir;
  try {
    fn(dir);
  } finally {
    if (prev === undefined) delete process.env.SANDHA_PLATE_DIR;
    else process.env.SANDHA_PLATE_DIR = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('plate-store serves 1080px WebP editing previews (?preview=1) with safe fallback and traversal rejection', () => {
  withTempPlateDir((dir) => {
    fs.mkdirSync(path.join(dir, 'previews'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'thumbs'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'fresh_agy'), { recursive: true });

    fs.writeFileSync(path.join(dir, 'hero.jpg'), Buffer.from('raw-3mb-jpeg'));
    fs.writeFileSync(path.join(dir, 'previews', 'hero.webp'), Buffer.from('preview-150kb-webp'));
    fs.writeFileSync(path.join(dir, 'thumbs', 'hero.webp'), Buffer.from('thumb-25kb-webp'));
    fs.writeFileSync(path.join(dir, 'fresh_agy', 'night.jpg'), Buffer.from('fresh-raw'));
    fs.writeFileSync(path.join(dir, 'previews', 'night.webp'), Buffer.from('fresh-preview-webp'));
    fs.writeFileSync(path.join(dir, 'nopreview.jpg'), Buffer.from('raw-only'));

    // Preview takes precedence over thumb and returns distinct -p ETag
    const preview = resolvePlateFile('hero.jpg', { preview: true, thumb: true });
    assert.ok(preview);
    assert.equal(preview.isPreview, true);
    assert.equal(preview.isThumb, false);
    assert.equal(preview.contentType, 'image/webp');
    assert.equal(path.basename(preview.filePath), 'hero.webp');
    assert.ok(preview.etag.endsWith('-p"'), `expected -p ETag, got ${preview.etag}`);

    // Subdir plate resolves root previews/<stem>.webp
    const freshPreview = resolvePlateFile('night.jpg', { dir: 'fresh_agy', preview: true });
    assert.ok(freshPreview);
    assert.equal(freshPreview.isPreview, true);
    assert.equal(path.basename(freshPreview.filePath), 'night.webp');

    // Missing preview falls back cleanly to original file
    const fallback = resolvePlateFile('nopreview.jpg', { preview: true });
    assert.ok(fallback);
    assert.equal(fallback.isPreview, false);
    assert.equal(fallback.contentType, 'image/jpeg');

    // Direct previews dir is allowlisted; traversal stays rejected
    assert.equal(sanitizePlateDir('previews'), 'previews');
    assert.equal(sanitizePlateDir('../previews'), null);
    assert.equal(resolvePlateFile('../../etc/passwd.jpg', { preview: true }), null);

    // URL builder + preview param rewriter
    assert.equal(buildPlateUrl('hero.jpg', { preview: true }), '/api/presets/plate/hero.jpg?preview=1');
    assert.equal(
      buildPlateUrl('night.jpg', { dir: 'fresh_agy', preview: true }),
      '/api/presets/plate/night.jpg?dir=fresh_agy&preview=1'
    );
    assert.equal(
      withPlatePreviewParam('/api/presets/plate/hero.jpg?thumb=1'),
      '/api/presets/plate/hero.jpg?preview=1'
    );
    assert.equal(
      withPlatePreviewParam('/api/presets/plate/night.jpg?dir=fresh_agy'),
      '/api/presets/plate/night.jpg?dir=fresh_agy&preview=1'
    );
    // Keep dir=thumbs, uploads, and external URLs untouched
    assert.equal(
      withPlatePreviewParam('/api/presets/plate/abc.webp?dir=thumbs'),
      '/api/presets/plate/abc.webp?dir=thumbs'
    );
    assert.equal(withPlatePreviewParam('/api/assets?file=azadi__1.png'), '/api/assets?file=azadi__1.png');
    assert.equal(withPlatePreviewParam('https://example.com/a.jpg'), 'https://example.com/a.jpg');
  });
});

test('studio-utils normalize colors, guard editable inputs, transform French case, and compute DPR-safe export/fit', () => {
  // normalizeHexColor
  assert.equal(normalizeHexColor('#E50914'), '#e50914');
  assert.equal(normalizeHexColor('#fff'), '#ffffff');
  assert.equal(normalizeHexColor('rgb(229, 9, 20)'), '#e50914');
  assert.equal(normalizeHexColor('rgba(15, 23, 42, 0.85)'), '#0f172a');
  assert.equal(normalizeHexColor('not-a-color', '#123456'), '#123456');

  // isEditableKeyboardTarget prevents Backspace/Delete in sidebar inputs from deleting canvas layers
  assert.equal(isEditableKeyboardTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'input' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'SELECT' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'DIV', getAttribute: (n: string) => (n === 'contenteditable' ? 'true' : null) }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'CANVAS' }), false);
  assert.equal(isEditableKeyboardTarget({ tagName: 'BODY' }), false);
  assert.equal(isEditableKeyboardTarget(null), false);

  // transformTextCase preserves [highlight] delimiters and French accents
  assert.equal(transformTextCase('elle cache [son téléphone] ?', 'upper'), 'ELLE CACHE [SON TÉLÉPHONE] ?');
  assert.equal(transformTextCase('ÉCOUTE [LE SECRET]', 'lower'), 'écoute [le secret]');
  assert.equal(transformTextCase('elle cache [son téléphone]', 'title'), 'Elle Cache [Son Téléphone]');

  // computeExportMultiplier guarantees exact target width across DPR=1/2/3 backing widths
  assert.equal(1080 * computeExportMultiplier(1080, 1080), 1080);
  assert.equal(2160 * computeExportMultiplier(1080, 2160), 1080);
  assert.equal(Math.round(3240 * computeExportMultiplier(1080, 3240)), 1080);

  // computeFitScale adapts padding for mobile (390x844) vs desktop (1440x900)
  const mobileFit = computeFitScale(390, 740, 1080, 1350);
  assert.ok(mobileFit * 1080 <= 390 && mobileFit * 1350 <= 740);
  assert.ok(mobileFit > 0.3, `expected mobile canvas reasonably large, got ${mobileFit}`);

  const desktopFit = computeFitScale(850, 780, 1080, 1350);
  assert.ok(desktopFit * 1080 <= 850 && desktopFit * 1350 <= 780);
  assert.ok(desktopFit > mobileFit);
});

test('service worker v3 caches /api/fonts and ?preview=1 cache-first while never caching 401 or mutations', async () => {
  const swPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/sw.js');
  const code = fs.readFileSync(swPath, 'utf-8');

  const store = new Map<string, { status: number; body: string }>();
  const cacheObj = {
    async match(req: { url: string }) {
      const key = typeof req === 'string' ? req : req.url;
      return store.get(key) ?? undefined;
    },
    async put(req: { url: string }, res: { status: number; body: string }) {
      const key = typeof req === 'string' ? req : req.url;
      store.set(key, res);
    },
    async delete(req: { url: string }) {
      const key = typeof req === 'string' ? req : req.url;
      store.delete(key);
    },
  };

  let fetchCalls = 0;
  let nextStatus = 200;
  let nextHeaders: Record<string, string> = {};
  const listeners = new Map<string, (ev: any) => void>();

  const sandbox = {
    URL,
    Request: class FakeRequest {
      url: string;
      method: string;
      constructor(url: string, init: { method?: string } = {}) {
        this.url = url;
        this.method = init.method || 'GET';
      }
    },
    Response: class FakeResponse {
      status: number;
      body: string;
      ok: boolean;
      type: string;
      headers: Headers;
      constructor(body: string, init: { status?: number; statusText?: string; headers?: Record<string, string> } = {}) {
        this.body = body;
        this.status = init.status ?? 200;
        this.ok = this.status >= 200 && this.status < 300;
        this.type = 'basic';
        this.headers = new Headers(init.headers);
      }
      clone() {
        return this;
      }
    },
    self: {
      location: { origin: 'https://superads.orizongroup.online' },
      addEventListener(name: string, fn: (ev: any) => void) {
        listeners.set(name, fn);
      },
      skipWaiting() {},
      clients: { claim() {} },
    },
    caches: {
      async open() {
        return cacheObj;
      },
      async keys() {
        return ['superads-v2-static'];
      },
      async delete() {
        return true;
      },
    },
    fetch: async () => {
      fetchCalls += 1;
      return new sandbox.Response(`body-${fetchCalls}`, { status: nextStatus, headers: nextHeaders });
    },
    setTimeout,
    clearTimeout,
  };

  vm.runInNewContext(code, sandbox);
  const onFetch = listeners.get('fetch');
  assert.ok(onFetch, 'sw.js must register a fetch listener');

  const dispatch = async (
    url: string,
    method = 'GET'
  ): Promise<{ intercepted: false; res: null } | { intercepted: true; res: { status: number } }> => {
    const state: { promised: Promise<any> | null } = { promised: null };
    const bg: Promise<any>[] = [];
    onFetch({
      request: { url, method, mode: 'cors' },
      respondWith(p: Promise<any>) {
        state.promised = p;
      },
      waitUntil(p: Promise<any>) {
        bg.push(p);
      },
    });
    if (!state.promised) return { intercepted: false, res: null };
    const res = await state.promised;
    await Promise.all(bg);
    return { intercepted: true, res };
  };

  // 1. Immutable /api/fonts?family=... is cache-first; bare /api/fonts catalog bypasses SW
  const fontCatalog = await dispatch('https://superads.orizongroup.online/api/fonts');
  assert.equal(fontCatalog.intercepted, false, 'dynamic /api/fonts catalog must not be cached indefinitely');

  const fontUrl = 'https://superads.orizongroup.online/api/fonts?family=Anton&weight=400&style=normal';
  const f1 = await dispatch(fontUrl);
  assert.equal(f1.intercepted, true);
  assert.ok(f1.res);
  assert.equal(f1.res.status, 200);
  assert.equal(fetchCalls, 1);
  const f2 = await dispatch(fontUrl);
  assert.equal(f2.intercepted, true);
  assert.equal(fetchCalls, 1, 'second font request must be served from SW cache without network fetch');

  // 2. ?preview=1 plate is cache-first only when not falling back to original
  nextHeaders = { 'X-Plate-Variant': 'original' };
  const fallbackPreviewUrl = 'https://superads.orizongroup.online/api/presets/plate/nopreview.jpg?preview=1';
  const pf = await dispatch(fallbackPreviewUrl);
  assert.equal(pf.intercepted, true);
  assert.equal(store.has(fallbackPreviewUrl), false, 'X-Plate-Variant: original fallback must not be cached permanently');

  nextHeaders = { 'X-Plate-Variant': 'preview-webp' };
  const previewUrl = 'https://superads.orizongroup.online/api/presets/plate/hero.jpg?preview=1';
  const p1 = await dispatch(previewUrl);
  assert.equal(p1.intercepted, true);
  assert.equal(fetchCalls, 3);
  await dispatch(previewUrl);
  assert.equal(fetchCalls, 3, 'second ?preview=1 WebP request must hit SW cache');
  nextHeaders = {};

  // 3. 401 response MUST NOT be cached
  nextStatus = 401;
  const unauthUrl = 'https://superads.orizongroup.online/api/fonts?family=Inter&weight=400&style=normal';
  const u1 = await dispatch(unauthUrl);
  assert.equal(u1.intercepted, true);
  assert.ok(u1.res);
  assert.equal(u1.res.status, 401);
  assert.equal(store.has(unauthUrl), false, '401 response must never be cached');

  // 4. Raw full-res plate & POST mutations bypass SW completely
  nextStatus = 200;
  const raw = await dispatch('https://superads.orizongroup.online/api/presets/plate/hero.jpg');
  assert.equal(raw.intercepted, false, 'full original plate should bypass SW');
  const post = await dispatch('https://superads.orizongroup.online/api/studio/designs', 'POST');
  assert.equal(post.intercepted, false, 'POST mutation must bypass SW');
});

test('guardFabricHiddenTextarea pins Fabric v6 textarea to (0,0) fixed 16px and prevents viewport scroll', () => {
  const focusCalls: Array<FocusOptions | undefined> = [];
  const fakeTextarea = {
    style: {
      position: 'absolute',
      top: '1027.99px',
      left: '906px',
      width: '1px',
      height: '1px',
      fontSize: '1px',
      padding: '',
      paddingTop: '73.44px',
      margin: '',
      border: '',
      opacity: '0',
      pointerEvents: 'auto',
      zIndex: '-999',
    },
    focus(options?: FocusOptions) {
      focusCalls.push(options);
    },
  };

  let initCount = 0;
  const fakeTextbox = {
    type: 'textbox',
    hiddenTextarea: null as typeof fakeTextarea | null,
    _calcTextareaPosition() {
      return { left: '906px', top: '1027.99px', fontSize: '73.44px' };
    },
    initHiddenTextarea() {
      initCount += 1;
      fakeTextbox.hiddenTextarea = fakeTextarea;
    },
  };

  // Non-text objects are untouched
  assert.equal(guardFabricHiddenTextarea({ type: 'image' }), false);
  assert.equal(guardFabricHiddenTextarea(null), false);

  // Textbox gets guarded once (idempotent)
  assert.equal(guardFabricHiddenTextarea(fakeTextbox), true);
  assert.equal(guardFabricHiddenTextarea(fakeTextbox), true);

  assert.deepEqual(fakeTextbox._calcTextareaPosition(), {
    left: '0px',
    top: '0px',
    fontSize: '0px',
  });

  // Calling initHiddenTextarea pins the created textarea & wraps focus with preventScroll: true
  fakeTextbox.initHiddenTextarea();
  assert.equal(initCount, 1);
  assert.equal(fakeTextarea.style.position, 'fixed');
  assert.equal(fakeTextarea.style.top, '0px');
  assert.equal(fakeTextarea.style.left, '0px');
  assert.equal(fakeTextarea.style.fontSize, '16px');
  assert.equal(fakeTextarea.style.padding, '0px');
  assert.equal(fakeTextarea.style.paddingTop, '0px');
  assert.equal(fakeTextarea.style.pointerEvents, 'none');

  fakeTextarea.focus();
  assert.deepEqual(focusCalls, [{ preventScroll: true }]);
});

test('globals.css keeps canonical font URLs (zero duplicate Studio fetches) and pins Fabric textarea', () => {
  const cssPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src/app/globals.css');
  const css = fs.readFileSync(cssPath, 'utf-8');

  // Every /api/fonts?family=... declaration must include explicit &style= to match browser-fonts.ts
  const fontUrls = css.match(/\/api\/fonts\?family=[^'")\s]+/g) || [];
  assert.ok(fontUrls.length >= 4, `expected at least 4 @font-face URLs, got ${fontUrls.length}`);
  for (const url of fontUrls) {
    assert.ok(url.includes('&style='), `font URL missing canonical &style= param: ${url}`);
  }

  // CSS belt-and-suspenders guard for Fabric v6 hiddenTextarea
  assert.ok(css.includes('textarea[data-fabric="textarea"]'), 'missing Fabric hiddenTextarea CSS guard');
  assert.ok(css.includes('position: fixed !important'), 'Fabric hiddenTextarea must be position: fixed');
  assert.ok(css.includes('font-size: 16px !important'), 'Fabric hiddenTextarea must use 16px font-size');
});
