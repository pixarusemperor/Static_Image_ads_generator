import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { toFabricCanvasJson, toStudioDesign } from '@/core/layers/to-studio-design';
import { fabricTextToMarkup, parseHighlightForFabric } from '@/core/layers/text';
import { normalizeStudioObjects } from '@/core/layers/fabric-fit';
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
  assert.equal(badgeText?.originY, 'center');
  assert.equal(badgeText?.top, (badgeBg?.top || 0) + (badgeBg?.height || 0) / 2);

  const headline = objects.find((obj) => obj.role === 'headline');
  assert.equal(headline?.name, 'Headline Text');
  assert.ok(String(headline?.rawText).includes('['), 'raw bracket text is preserved for editing');
  assert.equal(headline?.highlightColor, '#E50914');
  assert.equal(String(headline?.text).includes('['), false);
  assert.ok(Object.keys(headline?.styles || {}).length > 0);

  for (const expectedName of ['Circle Inset', 'Underline Bar', 'Footer Tag']) {
    assert.ok(objects.some((obj) => obj.name === expectedName), `missing layer ${expectedName}`);
  }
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
  const locked: Record<string, any> = {
    role: 'headline',
    locked: true,
    selectable: true,
    evented: true,
    set(update: Record<string, any>) {
      Object.assign(this, update);
    },
  };
  normalizeStudioObjects({ getObjects: () => [fade, helper, locked] });
  assert.equal(fade.selectable, false);
  assert.equal(fade.evented, false);
  assert.deepEqual(fade.fill.coords, { x1: 0, y1: 800, x2: 0, y2: 0 });
  assert.equal(helper.selectable, false);
  assert.equal(helper.evented, false);
  assert.equal(locked.selectable, false);
  assert.equal(locked.evented, false);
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
