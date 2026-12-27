import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { toFabricCanvasJson, toStudioDesign } from '@/core/layers/to-studio-design';
import { fabricTextToMarkup, parseHighlightForFabric } from '@/core/layers/text';
import {
  applyImageFitToObject,
  bindLegacyHelperParents,
  getAttachedHelpers,
  getObjectCenter,
  isHelperLayer,
  normalizeStudioObjects,
  readTransformSnapshot,
  syncParentTransform,
} from '@/core/layers/fabric-fit';
import { getSandhaPresetById, listSandhaPresets } from '@/core/presets/sandha-ladbible-237';

test('ladbible preset editor JSON has smooth non-blocking fade, centered badge and editable highlight markup', () => {
  const preset = getSandhaPresetById('sandha-237-01');
  assert.ok(preset);
  const doc = toStudioDesign('ladbible-237', preset.variables, { name: preset.label });
  const canvas = JSON.parse(toFabricCanvasJson(doc));
  const objects = canvas.objects as Array<Record<string, any>>;

  const background = objects.find((obj) => obj.role === 'background');
  assert.equal(background?.name, 'Background Image');
  assert.ok(background?.src);

  const fade = objects.find((obj) => obj.role === 'fade-baked');
  assert.ok(fade, 'fade layer exists');
  assert.equal(fade.name, 'Dark Fade Overlay');
  assert.equal(fade.selectable, false);
  assert.equal(fade.evented, false);
  assert.equal(fade.locked, true);
  assert.equal(fade.fill.type, 'linear');
  assert.equal(fade.fill.gradientUnits, 'pixels');
  assert.deepEqual(fade.fill.coords, { x1: 0, y1: fade.height, x2: 0, y2: 0 });
  assert.equal(fade.fill.colorStops[0].offset, 0);
  assert.equal(fade.fill.colorStops[0].opacity, 0.98);
  assert.equal(fade.fill.colorStops[fade.fill.colorStops.length - 1].offset, 1);
  assert.equal(fade.fill.colorStops[fade.fill.colorStops.length - 1].opacity, 0);

  const badgeBg = objects.find((obj) => obj.role === 'badgeText-bg');
  assert.equal(badgeBg?.selectable, false);
  assert.equal(badgeBg?.evented, false);
  const badgeText = objects.find((obj) => obj.role === 'badgeText');
  assert.equal(badgeText?.name, 'News Badge');
  assert.ok(badgeText?.layerId, 'parent badge has layerId');
  assert.equal(badgeBg?.helperParentId, badgeText?.layerId, 'badge background points to its parent layerId');
  assert.equal(badgeText?.originY, 'center');
  assert.equal(badgeText?.top, (badgeBg?.top || 0) + (badgeBg?.height || 0) / 2);

  const headline = objects.find((obj) => obj.role === 'headline');
  assert.equal(headline?.name, 'Headline Text');
  assert.ok(String(headline?.rawText).includes('['), 'raw bracket text is preserved for editing');
  assert.equal(headline?.highlightColor, '#E50914');
  assert.equal(String(headline?.text).includes('['), false);
  assert.ok(Object.keys(headline?.styles || {}).length > 0);

  assert.equal(objects.some((obj) => obj.name === 'Circle Inset'), false, 'Circle Inset is hidden when showInset is false');
  for (const expectedName of ['Underline Bar', 'Footer Tag']) {
    assert.ok(objects.some((obj) => obj.name === expectedName), `missing layer ${expectedName}`);
  }

  const revealPreset = getSandhaPresetById('sandha-237-04');
  assert.ok(revealPreset);
  const revealDoc = toStudioDesign('ladbible-237', revealPreset.variables, { name: revealPreset.label });
  const revealCanvas = JSON.parse(toFabricCanvasJson(revealDoc));
  const revealObjects = revealCanvas.objects as Array<Record<string, any>>;
  assert.ok(revealObjects.some((obj) => obj.name === 'Circle Inset'), 'Circle Inset is rendered for product-reveal preset with showInset true');
});

test('fabricTextToMarkup reconstructs [highlight] spans from Fabric per-character styles', () => {
  const parsed = parseHighlightForFabric('TON BANGALA EST [MOLLE CE SOIR] VITE', '#00AA00');
  const restored = fabricTextToMarkup(parsed.text, parsed.styles, '#E50914');
  assert.equal(restored.rawText, 'TON BANGALA EST [MOLLE CE SOIR] VITE');
  assert.equal(restored.highlightColor, '#00AA00');
  assert.equal(fabricTextToMarkup('PLAIN TEXT', {}, '#E50914').rawText, 'PLAIN TEXT');
});

test('normalizeStudioObjects repairs legacy fade gradients and keeps overlays non-interactive', () => {
  const props: Record<string, any> = {
    role: 'fade-baked',
    height: 800,
    selectable: true,
    evented: true,
    fill: {
      type: 'linear',
      coords: { x1: 0, y1: 400, x2: 0, y2: -400 },
    },
  };
  const fade: Record<string, any> = {
    ...props,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const helper: Record<string, any> = {
    role: 'badgeText-bg',
    selectable: true,
    evented: true,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const badgeParent: Record<string, any> = {
    role: 'badgeText',
    selectable: true,
    evented: true,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const locked: Record<string, any> = {
    role: 'headline',
    locked: true,
    selectable: true,
    evented: true,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  normalizeStudioObjects({ getObjects: () => [fade, helper, badgeParent, locked] });
  assert.equal(fade.selectable, false);
  assert.equal(fade.evented, false);
  assert.deepEqual(fade.fill.coords, { x1: 0, y1: 800, x2: 0, y2: 0 });
  assert.equal(helper.selectable, false);
  assert.equal(helper.evented, false);
  assert.equal(helper.helperParentId, badgeParent.layerId);
  assert.equal(locked.selectable, false);
  assert.equal(locked.evented, false);
});

test('standalone template bg roles stay selectable and are not classified as helpers', () => {
  const footerBg: Record<string, any> = {
    role: 'footer-bg',
    selectable: true,
    evented: true,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const newsBadgeBg: Record<string, any> = {
    role: 'news-badge-bg',
    selectable: true,
    evented: true,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const newsBadgeText: Record<string, any> = {
    role: 'news-badge',
    selectable: true,
    evented: true,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const objects = [footerBg, newsBadgeBg, newsBadgeText];
  assert.equal(isHelperLayer(footerBg, objects), false);
  assert.equal(isHelperLayer(newsBadgeBg, objects), false);
  normalizeStudioObjects({ getObjects: () => objects });
  assert.equal(footerBg.selectable, true);
  assert.equal(footerBg.evented, true);
  assert.equal(newsBadgeBg.selectable, true);
  assert.equal(newsBadgeBg.evented, true);
  assert.equal(newsBadgeBg.helperParentId, undefined);
});

test('attached helpers remain isolated across duplicate parents sharing the same role', () => {
  const origBg: Record<string, any> = { role: 'badgeText-bg', helperParentId: 'p1' };
  const origParent: Record<string, any> = { role: 'badgeText', layerId: 'p1' };
  const dupBg: Record<string, any> = { role: 'badgeText-bg', helperParentId: 'p2' };
  const dupParent: Record<string, any> = { role: 'badgeText', layerId: 'p2' };
  const all = [origBg, origParent, dupBg, dupParent];

  bindLegacyHelperParents(all);
  assert.deepEqual(getAttachedHelpers(origParent, all), [origBg]);
  assert.deepEqual(getAttachedHelpers(dupParent, all), [dupBg]);
});

test('applyImageFitToObject keeps circular clip truly circular in fill mode for non-square images', () => {
  const clip: Record<string, any> = {
    left: 0,
    top: 0,
    radius: 130,
    scaleX: 1,
    scaleY: 1,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const img: Record<string, any> = {
    clipPath: clip,
    getElement: () => ({ naturalWidth: 800, naturalHeight: 400 }),
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };

  applyImageFitToObject(img, { left: 10, top: 20, width: 260, height: 260 }, 'fill');
  assert.equal(clip.radius * clip.scaleX * img.scaleX, 130);
  assert.equal(clip.radius * clip.scaleY * img.scaleY, 130);

  applyImageFitToObject(img, { left: 10, top: 20, width: 260, height: 260 }, 'cover');
  assert.equal(clip.scaleX, 1);
  assert.equal(clip.scaleY, 1);
  assert.equal(clip.radius * img.scaleX, 130);
  assert.equal(clip.radius * img.scaleY, 130);
});

test('syncParentTransform keeps non-square cover fitBox and border concentric on scale', () => {
  const clip: Record<string, any> = {
    type: 'circle',
    left: 0,
    top: 0,
    radius: 200,
    scaleX: 1,
    scaleY: 1,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const border: Record<string, any> = {
    role: 'insetImage-border',
    left: 56,
    top: 56,
    width: 260,
    height: 260,
    radius: 130,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const img: Record<string, any> = {
    role: 'insetImage',
    left: -74,
    top: 56,
    width: 800,
    height: 400,
    scaleX: 0.65,
    scaleY: 0.65,
    angle: 0,
    clipPath: clip,
    fitBox: { left: 56, top: 56, width: 260, height: 260 },
    getElement: () => ({ naturalWidth: 800, naturalHeight: 400 }),
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };

  const prev = readTransformSnapshot(img);
  img.scaleX = 1.3;
  img.scaleY = 1.3;
  syncParentTransform(img, prev, [border]);

  assert.deepEqual(img.fitBox, { left: 186, top: 56, width: 520, height: 520 });
  const imgCenter = getObjectCenter(img);
  const borderCenter = getObjectCenter(border);
  assert.equal(borderCenter.x, imgCenter.x);
  assert.equal(borderCenter.y, imgCenter.y);
  assert.equal(border.scaleX, 2);
  assert.equal(border.scaleY, 2);
  assert.equal(clip.radius * clip.scaleX * img.scaleX, 260);
  assert.equal(clip.radius * clip.scaleY * img.scaleY, 260);

  applyImageFitToObject(img, img.fitBox, 'cover');
  assert.equal(img.left, -74);
  assert.equal(img.top, 56);
});

test('syncParentTransform keeps fill-mode circular clip and border truly circular on non-uniform scale', () => {
  const clip: Record<string, any> = {
    type: 'circle',
    left: 0,
    top: 0,
    radius: 130,
    scaleX: 1 / 0.325,
    scaleY: 1 / 0.65,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const border: Record<string, any> = {
    role: 'insetImage-border',
    left: 56,
    top: 56,
    width: 260,
    height: 260,
    radius: 130,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const img: Record<string, any> = {
    role: 'insetImage',
    left: 56,
    top: 56,
    width: 800,
    height: 400,
    scaleX: 0.325,
    scaleY: 0.65,
    angle: 0,
    clipPath: clip,
    fitBox: { left: 56, top: 56, width: 260, height: 260 },
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };

  const prev = readTransformSnapshot(img);
  img.scaleX = 0.65;
  syncParentTransform(img, prev, [border]);

  assert.equal(border.scaleX, 1);
  assert.equal(border.scaleY, 1);
  assert.deepEqual(getObjectCenter(border), getObjectCenter(img));
  assert.equal(clip.radius * clip.scaleX * img.scaleX, 130);
  assert.equal(clip.radius * clip.scaleY * img.scaleY, 130);
});

test('syncParentTransform keeps badgeText-bg aligned when badgeText with originY center scales or rotates', () => {
  const bg: Record<string, any> = {
    role: 'badgeText-bg',
    left: 60,
    top: 80,
    width: 200,
    height: 50,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
    originX: 'left',
    originY: 'top',
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  const text: Record<string, any> = {
    role: 'badgeText',
    left: 60,
    top: 105,
    width: 200,
    height: 30,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
    originX: 'left',
    originY: 'center',
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };

  const prevScale = readTransformSnapshot(text);
  text.scaleY = 2;
  const afterScale = syncParentTransform(text, prevScale, [bg]);
  assert.equal(bg.scaleY, 2);
  assert.equal(bg.top, 55);
  assert.ok(Math.abs(getObjectCenter(bg).y - getObjectCenter(text).y) < 1e-6);

  text.angle = 45;
  text.left = 60;
  text.top = 105;
  syncParentTransform(text, afterScale, [bg]);
  assert.equal(bg.angle, 45);
  assert.ok(Math.abs(getObjectCenter(bg).x - getObjectCenter(text).x) < 1e-6);
  assert.ok(Math.abs(getObjectCenter(bg).y - getObjectCenter(text).y) < 1e-6);
});

test('preset fallbacks are visually diverse when the Sandha plate volume is absent', () => {
  const previous = process.env.SANDHA_PLATE_DIR;
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'sandha-empty-'));
  process.env.SANDHA_PLATE_DIR = empty;
  try {
    const presets = listSandhaPresets();
    const firstFour = presets.slice(0, 4).map((preset) => preset.variables.backgroundImage);
    assert.equal(new Set(firstFour).size, 4, `expected 4 distinct fallback images, got ${firstFour.join(', ')}`);
    for (const url of firstFour) {
      const publicPath = path.join(process.cwd(), 'public', url.replace(/^\//, ''));
      assert.ok(fs.existsSync(publicPath), `fallback image missing: ${url}`);
    }
  } finally {
    if (previous === undefined) delete process.env.SANDHA_PLATE_DIR;
    else process.env.SANDHA_PLATE_DIR = previous;
    fs.rmSync(empty, { recursive: true, force: true });
  }
});
