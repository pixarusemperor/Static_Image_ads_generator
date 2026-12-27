import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE_URL = (process.env.E2E_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const SHOT_DIR = process.env.E2E_SCREENSHOT_DIR || '/tmp';

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.CHROME_BIN,
    '/root/.agent-browser/browsers/chrome-157.0.8103.78/chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    'No Chromium binary found. Set CHROME_PATH (tried CHROME_PATH, CHROME_BIN, Chrome for Testing, /usr/bin/google-chrome, /usr/bin/chromium).'
  );
}

function normalizedUrl(value, base = BASE_URL) {
  try {
    const url = new URL(value, base);
    return `${url.pathname}${url.search}`;
  } catch {
    return String(value || '');
  }
}

function expectedEditorPlateUrl(value, base = BASE_URL) {
  try {
    const url = new URL(value, base);
    if (url.pathname.startsWith('/api/presets/plate/') && url.searchParams.get('dir') !== 'thumbs') {
      url.searchParams.delete('thumb');
      url.searchParams.set('preview', '1');
    }
    return `${url.pathname}${url.search}`;
  } catch {
    return String(value || '');
  }
}

async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const chromePath = findChrome();
  const browser = await chromium.launch({
    headless: true,
    executablePath: chromePath,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];
  let trackingFonts = true;
  const fontRequests = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));
  page.on('request', (req) => {
    if (!trackingFonts) return;
    try {
      const url = new URL(req.url());
      if (url.pathname === '/api/fonts' && url.searchParams.has('family')) {
        const key = `${(url.searchParams.get('family') || '').toLowerCase()}:${url.searchParams.get('weight') || '400'}:${url.searchParams.get('style') || 'normal'}`;
        fontRequests.push({ key, url: `${url.pathname}${url.search}` });
      }
    } catch {
      // ignore invalid URLs
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
  });

  const checkErrors = (stage) => {
    const issues = [
      ...consoleErrors.map((text) => `console: ${text}`),
      ...pageErrors.map((text) => `pageerror: ${text}`),
      ...httpErrors.map((text) => `http: ${text}`),
    ];
    assert.equal(issues.length, 0, `${stage}: expected zero console/page/HTTP errors, got:\n${issues.join('\n')}`);
  };

  const fabricObject = (role) =>
    page.evaluate((wantedRole) => {
      const canvas = document.querySelector('canvas');
      const fc = canvas?.__fabricCanvas;
      if (!fc) return null;
      const obj = fc.getObjects().find((item) => item.role === wantedRole);
      if (!obj) return null;
      const src =
        typeof obj.getSrc === 'function'
          ? obj.getSrc()
          : obj._element?.src || obj.src || (typeof obj.fill === 'string' ? obj.fill : '');
      return {
        role: obj.role,
        name: obj.name,
        type: obj.type,
        src,
        text: obj.text,
        rawText: obj.rawText,
        fontFamily: obj.fontFamily,
        styles: obj.styles,
        highlightColor: obj.highlightColor,
        selectable: obj.selectable,
        evented: obj.evented,
        visible: obj.visible,
        locked: obj.locked,
        clipPath: Boolean(obj.clipPath),
        fillType: typeof obj.fill === 'object' && obj.fill ? obj.fill.type : typeof obj.fill,
        fillCoords: typeof obj.fill === 'object' && obj.fill ? obj.fill.coords : null,
        colorStops: typeof obj.fill === 'object' && obj.fill ? obj.fill.colorStops : null,
        top: obj.top,
        height: obj.height,
      };
    }, role);

  try {
    // a. Gallery loads with zero errors, diverse first 4 cards, no badge overlap.
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 90000 });
    await page.waitForSelector('article', { timeout: 30000 });
    await page.waitForFunction(() => document.querySelectorAll('article').length >= 4);
    assert.equal(await page.locator('article').count(), 24, 'expected 24 Sandha preset cards');

    const firstFourBackgrounds = await page
      .locator('article')
      .evaluateAll((cards) =>
        cards.slice(0, 4).map((card) => card.querySelector('img[alt="Background Plate"]')?.getAttribute('src') || '')
      );
    assert.equal(new Set(firstFourBackgrounds).size, 4, `first 4 cards need distinct plates: ${firstFourBackgrounds.join(', ')}`);

    const overlapCheck = await page.locator('article').first().evaluate((card) => {
      const tag = card.querySelector('[data-testid="diversity-tag"]');
      const preview = card.querySelector('[data-testid="variant-preview"]');
      if (!tag || !preview) return { ok: false, reason: 'missing tag or preview' };
      const tagRect = tag.getBoundingClientRect();
      const previewRect = preview.getBoundingClientRect();
      const overlaps = !(
        tagRect.bottom <= previewRect.top ||
        tagRect.top >= previewRect.bottom ||
        tagRect.right <= previewRect.left ||
        tagRect.left >= previewRect.right
      );
      const badge = [...preview.querySelectorAll('span')].find((el) =>
        /237/.test(el.textContent || '') && el.getBoundingClientRect().width > 0
      );
      let badgeOverlap = false;
      if (badge) {
        const badgeRect = badge.getBoundingClientRect();
        badgeOverlap = !(
          tagRect.bottom <= badgeRect.top ||
          tagRect.top >= badgeRect.bottom ||
          tagRect.right <= badgeRect.left ||
          tagRect.left >= badgeRect.right
        );
      }
      return { ok: !overlaps && !badgeOverlap, overlaps, badgeOverlap };
    });
    assert.equal(overlapCheck.ok, true, `diversity tag overlaps gallery card image/badge: ${JSON.stringify(overlapCheck)}`);
    await page.screenshot({ path: path.join(SHOT_DIR, 'e2e-editor-gallery.png') });
    checkErrors('gallery');

    // b. Edit a product-reveal preset (01_heritage_indian_secret, showInset: true) -> Studio opens at Fit zoom, complete 1080x1350 card inside 1440x900.
    // Non-reveal presets default to showInset: false (no Circle Inset layer).
    await page
      .locator('article', { hasText: '01_heritage_indian_secret' })
      .first()
      .locator('button:has-text("Edit")')
      .click();
    await page.waitForSelector('canvas', { timeout: 30000 });
    await page.waitForFunction(
      () => (document.querySelector('canvas')?.__fabricCanvas?.getObjects?.().length || 0) >= 6,
      null,
      { timeout: 30000 }
    );
    await page.waitForFunction(
      () => document.querySelector('[data-testid="zoom-label"]')?.textContent?.trim() === 'Fit',
      null,
      { timeout: 15000 }
    );
    const canvasBox = await page.locator('canvas').first().boundingBox();
    assert.ok(canvasBox, 'canvas should be visible');
    assert.ok(canvasBox.x >= 0 && canvasBox.y >= 0, `canvas starts offscreen: ${JSON.stringify(canvasBox)}`);
    assert.ok(canvasBox.x + canvasBox.width <= 1440 && canvasBox.y + canvasBox.height <= 900, `canvas clipped at 1440x900: ${JSON.stringify(canvasBox)}`);
    const footerTag = await fabricObject('footerTag');
    assert.ok(footerTag && footerTag.visible !== false, 'footer tag layer must be present and visible');
    assert.ok(footerTag.top + footerTag.height <= 1350, 'footer tag must sit inside 1080x1350 canvas');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle', { timeout: 15000 });
    await page.waitForTimeout(250);
    await page.evaluate(() => document.fonts.ready);
    trackingFonts = false;
    const seenFontKeys = new Map();
    const dupFonts = [];
    for (const req of fontRequests) {
      const prev = seenFontKeys.get(req.key);
      if (prev) dupFonts.push(`${req.key} (${prev} vs ${req.url})`);
      else seenFontKeys.set(req.key, req.url);
    }
    assert.equal(dupFonts.length, 0, `duplicate /api/fonts requests on cold Studio load: ${dupFonts.join(', ')}`);
    await page.screenshot({ path: path.join(SHOT_DIR, 'e2e-editor-before.png') });

    // c/d/g. Layers panel: select Background Image, replace from Assets; replace Circle Inset.
    await page.locator('button[title="Layers"]').click();
    await page.waitForSelector('[data-testid="layer-row"]', { timeout: 10000 });
    const layerNames = await page.locator('[data-testid="layer-row"]').allInnerTexts();
    for (const expectedName of [
      'Background Image',
      'Dark Fade Overlay',
      'Circle Inset',
      'Headline Text',
      'Underline Bar',
      'Footer Tag',
    ]) {
      assert.ok(
        layerNames.some((name) => name.includes(expectedName)),
        `Layers panel missing "${expectedName}": ${layerNames.join(', ')}`
      );
    }

    // Layer hide/show, lock/unlock and reorder controls are real verbs, not decoration.
    await page.getByRole('button', { name: 'Hide Footer Tag' }).click();
    await page.waitForFunction(() => {
      const fc = document.querySelector('canvas')?.__fabricCanvas;
      return fc?.getObjects().find((o) => o.role === 'footerTag')?.visible === false;
    });
    await page.getByRole('button', { name: 'Show Footer Tag' }).click();
    await page.waitForFunction(() => {
      const fc = document.querySelector('canvas')?.__fabricCanvas;
      return fc?.getObjects().find((o) => o.role === 'footerTag')?.visible === true;
    });
    await page.getByRole('button', { name: 'Lock Footer Tag' }).click();
    await page.waitForFunction(() => {
      const fc = document.querySelector('canvas')?.__fabricCanvas;
      const obj = fc?.getObjects().find((o) => o.role === 'footerTag');
      return obj?.selectable === false && obj?.evented === false;
    });
    await page.getByRole('button', { name: 'Unlock Footer Tag' }).click();
    await page.waitForFunction(() => {
      const fc = document.querySelector('canvas')?.__fabricCanvas;
      const obj = fc?.getObjects().find((o) => o.role === 'footerTag');
      return obj?.selectable === true && obj?.evented === true;
    });
    const orderBefore = await page.evaluate(() =>
      document.querySelector('canvas').__fabricCanvas.getObjects().map((o) => o.role)
    );
    await page.getByRole('button', { name: 'Bring Headline Text forward' }).click();
    const orderAfter = await page.evaluate(() =>
      document.querySelector('canvas').__fabricCanvas.getObjects().map((o) => o.role)
    );
    assert.notDeepEqual(orderAfter, orderBefore, 'layer reorder should change stacking order');
    await page.getByRole('button', { name: 'Send Headline Text backward' }).click();

    // Select Background Image -> Fit modes + Replace from Assets.
    await page.getByRole('button', { name: 'Select Background Image' }).click();
    await page.waitForSelector('text=Image Properties');
    await page.getByRole('button', { name: 'Fit', exact: true }).click();
    await page.waitForFunction(() => {
      const fc = document.querySelector('canvas')?.__fabricCanvas;
      return fc?.getObjects().find((o) => o.role === 'background')?.imageFit === 'contain';
    });
    await page.getByRole('button', { name: 'Cover', exact: true }).click();
    await page.waitForFunction(() => {
      const fc = document.querySelector('canvas')?.__fabricCanvas;
      return fc?.getObjects().find((o) => o.role === 'background')?.imageFit === 'cover';
    });
    const beforeBgRaw = (await fabricObject('background')).src;
    if (beforeBgRaw.includes('/api/presets/plate/')) {
      assert.ok(beforeBgRaw.includes('preview=1'), `expected ?preview=1 editing preview URL, got ${beforeBgRaw}`);
    }
    const beforeBg = normalizedUrl(beforeBgRaw);
    await page.getByRole('button', { name: 'Replace from Assets' }).click();
    await page.waitForSelector('[data-testid="asset-option"]', { timeout: 20000 });
    const bgOptions = await page.locator('[data-testid="asset-option"]').evaluateAll((els) =>
      els.map((el) => el.getAttribute('data-asset-url') || '')
    );
    const bgOptionIndex = bgOptions.findIndex((url) => url && expectedEditorPlateUrl(url) !== beforeBg);
    assert.ok(bgOptionIndex >= 0, 'expected a different asset option for background');
    const chosenBg = bgOptions[bgOptionIndex];
    const expectedBg = expectedEditorPlateUrl(chosenBg);
    await page.locator('[data-testid="asset-option"]').nth(bgOptionIndex).click();
    await page.waitForFunction(
      (expected) => {
        const fc = document.querySelector('canvas')?.__fabricCanvas;
        const obj = fc?.getObjects().find((o) => o.role === 'background');
        const raw = obj ? (typeof obj.getSrc === 'function' ? obj.getSrc() : obj._element?.src || obj.src) : '';
        try {
          return new URL(raw, location.href).pathname + new URL(raw, location.href).search === expected;
        } catch {
          return raw === expected;
        }
      },
      expectedBg,
      { timeout: 20000 }
    );
    const afterBg = normalizedUrl((await fabricObject('background')).src);
    assert.notEqual(afterBg, beforeBg, 'background image src must change after Replace from Assets');
    assert.equal(afterBg, expectedBg);

    // Select Circle Inset -> border controls + Replace from Assets -> src changes and clipPath stays.
    await page.locator('[data-testid="layer-row"][data-layer-role="insetImage"] button').first().click();
    await page.waitForSelector('text=Image Properties');
    const borderWidthInput = page.locator('input[aria-label="Border width"]');
    await borderWidthInput.waitFor({ state: 'visible', timeout: 10000 });
    await borderWidthInput.fill('12');
    await page.waitForFunction(() => {
      const fc = document.querySelector('canvas')?.__fabricCanvas;
      const border = fc?.getObjects().find((o) => o.role === 'insetImage-border');
      return border?.strokeWidth === 12;
    });
    const beforeInset = normalizedUrl((await fabricObject('insetImage')).src);
    await page.getByRole('button', { name: 'Replace from Assets' }).click();
    await page.waitForSelector('[data-testid="asset-option"]', { timeout: 20000 });
    const insetOptions = await page.locator('[data-testid="asset-option"]').evaluateAll((els) =>
      els.map((el) => el.getAttribute('data-asset-url') || '')
    );
    const insetOptionIndex = insetOptions.findIndex((url) => url && expectedEditorPlateUrl(url) !== beforeInset);
    assert.ok(insetOptionIndex >= 0, 'expected a different asset option for circle inset');
    const chosenInset = insetOptions[insetOptionIndex];
    const expectedInset = expectedEditorPlateUrl(chosenInset);
    await page.locator('[data-testid="asset-option"]').nth(insetOptionIndex).click();
    await page.waitForFunction(
      (expected) => {
        const fc = document.querySelector('canvas')?.__fabricCanvas;
        const obj = fc?.getObjects().find((o) => o.role === 'insetImage');
        const raw = obj ? (typeof obj.getSrc === 'function' ? obj.getSrc() : obj._element?.src || obj.src) : '';
        try {
          return new URL(raw, location.href).pathname + new URL(raw, location.href).search === expected;
        } catch {
          return raw === expected;
        }
      },
      expectedInset,
      { timeout: 20000 }
    );
    const insetAfter = await fabricObject('insetImage');
    assert.notEqual(normalizedUrl(insetAfter.src), beforeInset, 'inset image src must change after replacement');
    assert.equal(normalizedUrl(insetAfter.src), expectedInset);
    assert.equal(insetAfter.clipPath, true, 'circle inset keeps its circular clip after replacement');

    // e. Headline Text: change font, edit text keeping [highlight], adjust highlight color.
    await page.getByRole('button', { name: 'Select Headline Text' }).click();
    await page.waitForSelector('text=Text Properties');
    await page.locator('#studio-font-family').selectOption('Bebas Neue');
    await page.waitForFunction(
      () => {
        const fc = document.querySelector('canvas')?.__fabricCanvas;
        return fc?.getObjects().find((o) => o.role === 'headline')?.fontFamily === 'Bebas Neue';
      },
      null,
      { timeout: 20000 }
    );
    const newHeadlineMarkup = 'E2E TEST [HIGHLIGHT VERT] DOUALA';
    const textInput = page.locator('#studio-text-markup');
    await textInput.fill(newHeadlineMarkup);
    // Regression: Backspace inside the sidebar textarea MUST NOT delete the Headline layer from canvas!
    await textInput.focus();
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(100);
    const headlineStillPresent = await page.evaluate(() =>
      Boolean(document.querySelector('canvas')?.__fabricCanvas?.getObjects().find((o) => o.role === 'headline'))
    );
    assert.equal(headlineStillPresent, true, 'Backspace inside #studio-text-markup must not delete the Headline layer');
    await textInput.fill(newHeadlineMarkup);
    await page.waitForFunction(
      () => {
        const fc = document.querySelector('canvas')?.__fabricCanvas;
        const obj = fc?.getObjects().find((o) => o.role === 'headline');
        return obj?.text?.includes('HIGHLIGHT VERT') && obj?.rawText === 'E2E TEST [HIGHLIGHT VERT] DOUALA';
      },
      null,
      { timeout: 10000 }
    );
    const highlightInput = page.locator('input[aria-label="Highlight color"]');
    await highlightInput.evaluate((el, value) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, '#00ff00');
    await page.waitForFunction(
      () => {
        const fc = document.querySelector('canvas')?.__fabricCanvas;
        const obj = fc?.getObjects().find((o) => o.role === 'headline');
        if (!obj?.styles) return false;
        return Object.values(obj.styles).some((line) =>
          Object.values(line || {}).some((style) => String(style?.fill || '').toLowerCase() === '#00ff00')
        );
      },
      null,
      { timeout: 10000 }
    );
    const headlineAfter = await fabricObject('headline');
    assert.equal(headlineAfter.fontFamily, 'Bebas Neue');
    assert.ok(headlineAfter.text.includes('HIGHLIGHT VERT'));
    assert.equal(headlineAfter.rawText, newHeadlineMarkup);
    assert.equal(headlineAfter.highlightColor.toLowerCase(), '#00ff00');
    await page.screenshot({ path: path.join(SHOT_DIR, 'e2e-editor-after.png') });

    // Add one-click Meta ad markup element (Red Circle) via Elements tab.
    await page.locator('button[title="Elements"]').click();
    await page.locator('[data-testid="add-element-red-circle"]').click();
    await page.waitForFunction(
      () => Boolean(document.querySelector('canvas')?.__fabricCanvas?.getObjects().find((o) => o.role === 'markup-circle')),
      null,
      { timeout: 10000 }
    );
    // Remove added markup before saving so the reload check stays focused on core layers.
    await page.getByRole('button', { name: 'Delete object' }).click();

    // e. Mobile viewport (390x844): sidebars collapse, key toolbar controls fit inside 390px,
    // and double-clicking text MUST NOT blow out scrollWidth or pan into solid #0b0912.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const mobileCanvasBox = await page.locator('canvas').first().boundingBox();
    assert.ok(mobileCanvasBox, 'canvas must be rendered on mobile viewport');
    assert.ok(
      mobileCanvasBox.x >= 0 && mobileCanvasBox.x < 390 && mobileCanvasBox.width >= 200,
      `canvas should be visible on 390x844 mobile viewport, got ${JSON.stringify(mobileCanvasBox)}`
    );

    const mobileToolbarCheck = await page.evaluate(() => {
      const labels = [
        'Toggle tools panel',
        'Back to Gallery',
        'Undo',
        'Redo',
        'Export PNG',
        'Toggle properties panel',
      ];
      const issues = [];
      for (const label of labels) {
        const btn = document.querySelector(`button[aria-label="${label}"]`);
        if (!btn) {
          issues.push(`missing button aria-label="${label}"`);
          continue;
        }
        const r = btn.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || r.left < 0 || r.right > 390) {
          issues.push(`button "${label}" clipped at mobile 390px: left=${r.left} right=${r.right}`);
        }
      }
      const saveBtn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save');
      if (!saveBtn) issues.push('missing Save button');
      else {
        const r = saveBtn.getBoundingClientRect();
        if (r.width === 0 || r.left < 0 || r.right > 390) {
          issues.push(`button "Save" clipped at mobile 390px: left=${r.left} right=${r.right}`);
        }
      }
      return issues;
    });
    assert.equal(mobileToolbarCheck.length, 0, `mobile toolbar overflow: ${mobileToolbarCheck.join('; ')}`);

    // Regression: double-clicking text on mobile must keep hiddenTextarea pinned at (0,0) 16px
    // and never expand scrollWidth or pan visualViewport into solid #0b0912.
    const mobileHeadlinePoint = await page.evaluate(() => {
      const fc = document.querySelector('canvas')?.__fabricCanvas;
      const obj = fc?.getObjects().find((o) => o.role === 'headline');
      const cr = fc?.upperCanvasEl?.getBoundingClientRect();
      if (!fc || !obj || !cr) return null;
      const b = obj.getBoundingRect();
      return {
        x: cr.left + (b.left + b.width / 2) * (cr.width / fc.width),
        y: cr.top + (b.top + b.height / 2) * (cr.height / fc.height),
      };
    });
    assert.ok(mobileHeadlinePoint, 'headline coordinates should be computable on mobile');
    await page.mouse.dblclick(mobileHeadlinePoint.x, mobileHeadlinePoint.y);
    await page.waitForTimeout(300);
    const mobileEditState = await page.evaluate(() => {
      const fc = document.querySelector('canvas')?.__fabricCanvas;
      const ao = fc?.getActiveObject();
      const ht = ao?.hiddenTextarea || document.querySelector('textarea[data-fabric="textarea"]');
      const htRect = ht?.getBoundingClientRect();
      const htStyle = ht ? getComputedStyle(ht) : null;
      return {
        innerWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        vvOffsetLeft: window.visualViewport?.offsetLeft ?? 0,
        vvOffsetTop: window.visualViewport?.offsetTop ?? 0,
        isEditing: Boolean(ao?.isEditing),
        htPos: htStyle?.position,
        htFontSize: htStyle?.fontSize,
        htLeft: htRect ? Math.round(htRect.left) : null,
        htTop: htRect ? Math.round(htRect.top) : null,
      };
    });
    assert.equal(mobileEditState.isEditing, true, 'double-clicking headline on mobile enters inline editing');
    assert.equal(mobileEditState.innerWidth, 390, `mobile innerWidth exploded: ${JSON.stringify(mobileEditState)}`);
    assert.ok(mobileEditState.scrollWidth <= 390, `mobile scrollWidth overflowed: ${JSON.stringify(mobileEditState)}`);
    assert.equal(mobileEditState.scrollX, 0);
    assert.equal(mobileEditState.scrollY, 0);
    assert.equal(mobileEditState.vvOffsetLeft, 0);
    assert.equal(mobileEditState.vvOffsetTop, 0);
    assert.equal(mobileEditState.htPos, 'fixed');
    assert.equal(mobileEditState.htFontSize, '16px');
    assert.equal(mobileEditState.htLeft, 0);
    assert.equal(mobileEditState.htTop, 0);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);

    // Regression: double-clicking headline on desktop 1440x900 must not scroll toolbar offscreen.
    const desktopHeadlinePoint = await page.evaluate(() => {
      const fc = document.querySelector('canvas')?.__fabricCanvas;
      const obj = fc?.getObjects().find((o) => o.role === 'headline');
      const cr = fc?.upperCanvasEl?.getBoundingClientRect();
      if (!fc || !obj || !cr) return null;
      const b = obj.getBoundingRect();
      return {
        x: cr.left + (b.left + b.width * 0.3) * (cr.width / fc.width),
        y: cr.top + (b.top + b.height * 0.3) * (cr.height / fc.height),
      };
    });
    assert.ok(desktopHeadlinePoint, 'headline coordinates should be computable on desktop');
    await page.mouse.dblclick(desktopHeadlinePoint.x, desktopHeadlinePoint.y);
    await page.waitForTimeout(250);
    const desktopEditState = await page.evaluate(() => {
      const fc = document.querySelector('canvas')?.__fabricCanvas;
      const ao = fc?.getActiveObject();
      const ht = ao?.hiddenTextarea || document.querySelector('textarea[data-fabric="textarea"]');
      const htStyle = ht ? getComputedStyle(ht) : null;
      return {
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        isEditing: Boolean(ao?.isEditing),
        htPos: htStyle?.position,
        htFontSize: htStyle?.fontSize,
      };
    });
    assert.equal(desktopEditState.isEditing, true, 'double-clicking headline on desktop enters inline editing');
    assert.equal(desktopEditState.scrollY, 0, `desktop scrolled on text edit: ${JSON.stringify(desktopEditState)}`);
    assert.ok(desktopEditState.scrollWidth <= desktopEditState.innerWidth);
    assert.equal(desktopEditState.htPos, 'fixed');
    assert.equal(desktopEditState.htFontSize, '16px');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    // f. Dark fade is a smooth gradient and non-blocking; clicking canvas behind it selects photo.
    const fade = await fabricObject('fade-baked');
    assert.ok(fade, 'fade layer exists');
    assert.equal(fade.selectable, false);
    assert.equal(fade.evented, false);
    assert.equal(fade.fillType, 'linear');
    assert.equal(fade.fillCoords.y1, fade.height);
    assert.equal(fade.fillCoords.y2, 0);
    assert.equal(fade.colorStops[0].offset, 0);
    assert.ok(fade.colorStops[0].opacity > 0.9);
    assert.equal(fade.colorStops[fade.colorStops.length - 1].offset, 1);
    assert.equal(fade.colorStops[fade.colorStops.length - 1].opacity, 0);

    const liveCanvasBox = await page.locator('canvas').first().boundingBox();
    await page.mouse.click(
      liveCanvasBox.x + liveCanvasBox.width * 0.5,
      liveCanvasBox.y + liveCanvasBox.height * (756 / 1350)
    );
    await page.waitForFunction(
      () => {
        const fc = document.querySelector('canvas')?.__fabricCanvas;
        return fc?.getActiveObject()?.role === 'background';
      },
      null,
      { timeout: 10000 }
    );
    assert.equal((await fabricObject('fade-baked')).selectable, false);

    // g. Save, reload page, open saved design from Designs list, assert edits persisted.
    const saveResponsePromise = page.waitForResponse(
      (res) =>
        /\/api\/studio\/designs\/[^/]+$/.test(new URL(res.url()).pathname) &&
        res.request().method() === 'PUT',
      { timeout: 20000 }
    );
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const saveResponse = await saveResponsePromise;
    assert.equal(saveResponse.status(), 200, 'Save should persist the design');
    const savedDesign = await saveResponse.json();
    await page.waitForFunction(() => {
      const button = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save');
      return Boolean(button && !button.disabled);
    });

    // Regression: /api/studio/designs metadata list returns saved design without canvas_json blobs.
    const listCheck = await page.evaluate(async (savedId) => {
      const res = await fetch('/api/studio/designs');
      const rows = await res.json();
      return {
        status: res.status,
        count: Array.isArray(rows) ? rows.length : -1,
        hasSaved: Array.isArray(rows) ? rows.some((r) => r.id === savedId) : false,
        anyCanvasBlob: Array.isArray(rows) ? rows.some((r) => Boolean(r.canvas_json)) : true,
      };
    }, savedDesign.id);
    assert.equal(listCheck.status, 200);
    assert.ok(listCheck.count >= 1, `expected at least 1 saved design in list, got ${listCheck.count}`);
    assert.equal(listCheck.hasSaved, true, 'saved design must appear immediately after cache invalidation');
    assert.equal(listCheck.anyCanvasBlob, false, 'GET /api/studio/designs must omit canvas_json blobs by default');

    await page.reload({ waitUntil: 'networkidle', timeout: 90000 });
    await page.waitForSelector('article', { timeout: 30000 });
    await page.getByRole('button', { name: 'Open Studio' }).click();
    await page.waitForSelector('canvas', { timeout: 30000 });
    await page.locator('button[title="Designs"]').click();
    const savedRow = page.locator(`[data-testid="design-row"][data-design-id="${savedDesign.id}"]`);
    await savedRow.waitFor({ state: 'visible', timeout: 20000 });
    await savedRow.click();
    await page.waitForFunction(
      (expected) => {
        const fc = document.querySelector('canvas')?.__fabricCanvas;
        if (!fc) return false;
        const objs = fc.getObjects();
        const bg = objs.find((o) => o.role === 'background');
        const inset = objs.find((o) => o.role === 'insetImage');
        const headline = objs.find((o) => o.role === 'headline');
        if (!bg || !inset || !headline) return false;
        const srcOf = (o) => (typeof o.getSrc === 'function' ? o.getSrc() : o._element?.src || o.src || '');
        const norm = (u) => {
          try {
            const url = new URL(u, location.href);
            return url.pathname + url.search;
          } catch {
            return u;
          }
        };
        const hlGreen = Object.values(headline.styles || {}).some((line) =>
          Object.values(line || {}).some((style) => String(style?.fill || '').toLowerCase() === '#00ff00')
        );
        return (
          norm(srcOf(bg)) === expected.bg &&
          norm(srcOf(inset)) === expected.inset &&
          headline.text?.includes('HIGHLIGHT VERT') &&
          headline.rawText === expected.markup &&
          headline.fontFamily === 'Bebas Neue' &&
          hlGreen
        );
      },
      {
        bg: expectedBg,
        inset: expectedInset,
        markup: newHeadlineMarkup,
      },
      { timeout: 30000 }
    );
    const reloadedBg = await fabricObject('background');
    assert.equal(normalizedUrl(reloadedBg.src), expectedBg, 'background edit persisted after reload');
    const reloadedInset = await fabricObject('insetImage');
    assert.equal(normalizedUrl(reloadedInset.src), expectedInset, 'inset edit persisted after reload');
    const reloadedHeadline = await fabricObject('headline');
    assert.equal(reloadedHeadline.fontFamily, 'Bebas Neue', 'font persisted after reload');
    assert.equal(reloadedHeadline.rawText, newHeadlineMarkup, 'highlight markup persisted after reload');
    const reloadedFade = await fabricObject('fade-baked');
    assert.equal(reloadedFade.selectable, false);
    assert.equal(reloadedFade.evented, false);
    await page.screenshot({ path: path.join(SHOT_DIR, 'e2e-editor-reloaded.png') });

    // h. Export PNG -> valid 1080x1350 PNG download.
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 20000 }),
      page.getByRole('button', { name: 'Export PNG' }).click(),
    ]);
    const exportPath = path.join(SHOT_DIR, 'e2e-editor-export.png');
    await download.saveAs(exportPath);
    const png = fs.readFileSync(exportPath);
    assert.ok(png.length > 20_000, `exported PNG too small: ${png.length} bytes`);
    assert.deepEqual(Array.from(png.subarray(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pngWidth = png.readUInt32BE(16);
    const pngHeight = png.readUInt32BE(20);
    assert.equal(pngWidth, 1080, `exported PNG width should be 1080, got ${pngWidth}`);
    assert.equal(pngHeight, 1350, `exported PNG height should be 1350, got ${pngHeight}`);

    checkErrors('full user journey');
    console.log(
      `E2E OK · gallery 24 cards diverse · studio Fit · layers replace/inset · text/highlight · non-blocking fade · save+reload persisted · PNG ${pngWidth}x${pngHeight}`
    );
    console.log(`Screenshots: ${SHOT_DIR}/e2e-editor-*.png`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exit(1);
});
