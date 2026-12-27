import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  getDesignsDir,
  getFontsDir,
  getStateDir,
  getTasteFile,
  getUploadsDir,
} from '@/lib/state-dir';
import {
  clearFontMemoryCache,
  getFontBuffer,
  listFontFamilies,
  FONT_CATALOG,
} from '@/core/layers/fonts';
import { toFabricCanvasJson, toStudioDesign } from '@/core/layers/to-studio-design';
import { templatesDimensions, TemplateId } from '@/components/templates';
import { listSandhaPresets } from '@/core/presets/sandha-ladbible-237';
import {
  buildBulkPrompts,
  generateBatch,
  lintCompliance,
  MAX_VARIANTS_PER_PLATE,
  MAX_VARIANTS_PER_TEMPLATE,
  toPromptsCsv,
  verifyAntiSameness,
} from '@/core/workbench/diversity';
import { appendTasteEvent, readTasteEvents } from '@/core/workbench/taste';
import { listAssets, saveUploadedAsset } from '@/core/assets';
import { readReviews, upsertReview } from '@/core/hub';

const ALL_TEMPLATE_IDS: TemplateId[] = [
  '1-a',
  '1-b',
  '2-a',
  '3-a',
  '3-b',
  '4-a',
  '5-a',
  'custom',
  'hd-red-circle',
  'hd-breaking-news',
  'hd-native-alert',
  'ladbible-237',
];

test('state-dir helper centralizes state paths and honors SUPERADS_STATE_DIR', () => {
  const previous = process.env.SUPERADS_STATE_DIR;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-state-'));
  try {
    delete process.env.SUPERADS_STATE_DIR;
    assert.equal(getStateDir(), path.join(process.cwd(), 'data'));
    process.env.SUPERADS_STATE_DIR = temp;
    assert.equal(getStateDir(), temp);
    assert.equal(getDesignsDir(), path.join(temp, 'designs'));
    assert.equal(getFontsDir(), path.join(temp, 'fonts'));
    assert.equal(getUploadsDir(), path.join(temp, 'uploads'));
    assert.equal(getTasteFile(), path.join(temp, 'taste.jsonl'));
  } finally {
    if (previous === undefined) delete process.env.SUPERADS_STATE_DIR;
    else process.env.SUPERADS_STATE_DIR = previous;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('lazy font cache falls back to bundled Anton/Inter offline without throwing', async () => {
  const previousState = process.env.SUPERADS_STATE_DIR;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-fonts-'));
  process.env.SUPERADS_STATE_DIR = temp;
  try {
    clearFontMemoryCache();
    assert.ok(listFontFamilies().includes('Bebas Neue'));
    assert.ok(listFontFamilies().includes('Oswald'));
    assert.ok(FONT_CATALOG.some((entry) => entry.family === 'Playfair Display'));

    const inter = await getFontBuffer('Inter', { weight: 400 });
    assert.equal(inter.source, 'bundled');
    assert.equal(inter.fallback, false);
    assert.ok(inter.buffer.length > 10_000);

    const offline = await getFontBuffer('Bebas Neue', {
      fetchImpl: (async () => {
        throw new Error('offline');
      }) as unknown as typeof fetch,
    });
    assert.equal(offline.fallback, true);
    assert.equal(offline.source, 'fallback');
    assert.equal(offline.family, 'Anton');
    assert.ok(offline.buffer.length > 10_000);

    // Lazy fetch success caches into getStateDir()/fonts, and subsequent offline reads use cache.
    const remote = await getFontBuffer('Oswald', {
      fetchImpl: (async () =>
        new Response(Buffer.alloc(2048, 65), { status: 200 })) as unknown as typeof fetch,
    });
    assert.equal(remote.source, 'remote');
    assert.equal(remote.fallback, false);
    const cachedPath = path.join(getFontsDir(), 'Oswald.ttf');
    assert.ok(fs.existsSync(cachedPath));

    clearFontMemoryCache();
    const cached = await getFontBuffer('Oswald', {
      weight: 700,
      fetchImpl: (async () => {
        throw new Error('offline');
      }) as unknown as typeof fetch,
    });
    assert.equal(cached.source, 'cache');
    assert.equal(cached.fallback, false);
  } finally {
    clearFontMemoryCache();
    if (previousState === undefined) delete process.env.SUPERADS_STATE_DIR;
    else process.env.SUPERADS_STATE_DIR = previousState;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('to-studio-design converts all 12 templates and all 24 Sandha presets to Layer JSON v2', () => {
  for (const templateId of ALL_TEMPLATE_IDS) {
    const doc = toStudioDesign(templateId, {});
    const dims = templatesDimensions[templateId];
    assert.equal(doc.width, dims.width, `${templateId} width`);
    assert.equal(doc.height, dims.height, `${templateId} height`);
    assert.ok(doc.layers.length > 0, `${templateId} should expose layers`);
    const parsed = JSON.parse(toFabricCanvasJson(doc));
    assert.ok(Array.isArray(parsed.objects) && parsed.objects.length > 0, `${templateId} fabric objects`);
  }

  const presets = listSandhaPresets();
  assert.equal(presets.length, 24);
  for (const preset of presets) {
    const doc = toStudioDesign('ladbible-237', preset.variables, {
      name: preset.label,
      presetId: preset.id,
    });
    assert.equal(doc.fadeBaked, true);
    assert.equal(doc.width, 1080);
    assert.equal(doc.height, 1350);
    const roles = new Set(doc.layers.map((layer) => layer.role));
    assert.ok(roles.has('background'), `${preset.id} background`);
    assert.ok(roles.has('fade-baked'), `${preset.id} bottom fade`);
    const shouldHaveInset = preset.variables.showInset === true && Boolean(String(preset.variables.insetImage || '').trim());
    assert.equal(roles.has('insetImage'), shouldHaveInset, `${preset.id} circle inset visibility`);
    assert.ok(roles.has('badgeText'), `${preset.id} badge`);
    assert.ok(roles.has('headline'), `${preset.id} headline`);
    assert.ok(roles.has('underline-bar'), `${preset.id} underline`);
    assert.ok(roles.has('footerTag'), `${preset.id} footer`);
    const headline = doc.layers.find((layer) => layer.role === 'headline');
    assert.equal(headline?.fontFamily, 'Anton');
    assert.ok((headline?.text || '').includes('['), 'headline keeps [highlight] syntax');
    const footer = doc.layers.find((layer) => layer.role === 'footerTag');
    assert.equal(footer?.fontStyle, 'italic');
    assert.equal(footer?.fontFamily, 'Inter');
        const inline = JSON.parse(toFabricCanvasJson(doc));
    const headlineObj = inline.objects.find((obj: { role?: string }) => obj.role === 'headline');
    assert.ok(headlineObj, 'headline object serialized for Studio');
    assert.equal(String(headlineObj.text).includes('['), false, 'Fabric text strips highlight brackets');
    assert.ok(Object.keys(headlineObj.styles || {}).length > 0, 'Fabric text gets highlight styles');
  }

  const noFade = toStudioDesign(
    'ladbible-237',
    { headline: 'TEST [HIGHLIGHT] COPY', backgroundImage: '/api/presets/plate/x.jpg' },
    { fadeBaked: false }
  );
  assert.equal(noFade.fadeBaked, false);
  assert.equal(noFade.layers.some((layer) => layer.role === 'fade-baked'), false);
  assert.equal(noFade.layers.some((layer) => layer.role === 'insetImage'), false);
});

test('diversity generator enforces the 4x4 matrix anti-sameness gate and bulk prompts', () => {
  const input = {
    brand: 'AZADI · Sandha Oil',
    conceptText: 'Un concept simple pour le couple au quotidien.',
    count: 6,
  };
  const batch = generateBatch(input);
  assert.equal(batch.variants.length, 6);
  assert.equal(batch.requested, 6);
  assert.deepEqual(verifyAntiSameness(batch.variants), []);

  const plateCounts = new Map<string, number>();
  const templateCounts = new Map<string, number>();
  for (const variant of batch.variants) {
    plateCounts.set(variant.plateId, (plateCounts.get(variant.plateId) || 0) + 1);
    templateCounts.set(variant.templateId, (templateCounts.get(variant.templateId) || 0) + 1);
    assert.equal(variant.status, 'Draft');
    assert.equal(variant.compliance.blocked, false);
    assert.ok(variant.diversityTag.includes(' · '));
    assert.ok(variant.persona && variant.scene && variant.angle);
  }
  for (const count of plateCounts.values()) {
    assert.ok(count <= MAX_VARIANTS_PER_PLATE);
  }
  for (const count of templateCounts.values()) {
    assert.ok(count <= MAX_VARIANTS_PER_TEMPLATE);
  }

  // Deterministic: same input produces the same variants.
  const again = generateBatch(input);
  assert.deepEqual(again.variants, batch.variants);

  assert.ok(batch.prompts.length >= 1 && batch.prompts.length <= batch.variants.length);
  const keys = batch.prompts.map((prompt) => `${prompt.angle}|${prompt.scene}`);
  assert.equal(new Set(keys).size, keys.length, 'one prompt per distinct angle/scene');
  assert.ok(batch.promptsCsv.startsWith('id,angle,scene,format,prompt'));
  assert.equal(batch.promptsCsv, toPromptsCsv(batch.prompts));
  assert.equal(buildBulkPrompts(batch.variants, { brand: batch.brand }).length, batch.prompts.length);
});

test('deterministic compliance linter blocks tracking codes & Q49 leaks while warning on Q39/Q48 claims (L339-A3)', () => {
  const warned = lintCompliance('Ce remede peut guerir 100% efficace — prix 25.000F', {
    brand: 'AZADI · Sandha Oil',
  });
  assert.equal(warned.blocked, false, 'Q39/Q48 claims, em-dash, unapproved price are non-blocking warnings');
  assert.equal(warned.ok, false);
  const warnedCodes = new Set(warned.warnings.map((issue) => issue.code));
  assert.ok(warnedCodes.has('medical-claim'));
  assert.ok(warnedCodes.has('em-dash'));
  assert.ok(warnedCodes.has('unapproved-price'));

  const hardBlocked = lintCompliance('Offre Safari code XC03T', {
    brand: 'AZADI · Sandha Oil',
  });
  assert.equal(hardBlocked.blocked, true);
  const blockCodes = new Set(hardBlocked.issues.filter((i) => i.severity === 'block').map((i) => i.code));
  assert.ok(blockCodes.has('cross-brand-leak'));
  assert.ok(blockCodes.has('tracking-code-leak'));

  const approved = lintCompliance('Protocole 50.000F, 50 000F ou 10.000F / 30 ml à Douala, livraison discrète.', {
    brand: 'AZADI',
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.blocked, false);

  for (const unapproved of ['25000 FCFA', '20000F', '5000F', '100000F']) {
    const res = lintCompliance(`Offre speciale ${unapproved} a Douala`, { brand: 'AZADI' });
    assert.ok(
      res.warnings.some((issue) => issue.code === 'unapproved-price'),
      `expected unapproved-price warning for ${unapproved}`
    );
  }

  const twelveBatch = generateBatch({
    brand: 'AZADI · Sandha Oil',
    conceptText: 'Un concept simple sans tiret long.',
    count: 12,
    platePool: Array.from({ length: 12 }, (_, index) => ({
      plateId: `test-plate-${index + 1}`,
      filename: `test-plate-${index + 1}.jpg`,
      url: `/api/presets/plate/test-plate-${index + 1}.jpg`,
      status: 'clean' as const,
    })),
  });
  const socialPost = twelveBatch.variants.find((v) => v.templateId === '3-b');
  assert.ok(socialPost, 'expected 3-b variant in 12-template batch');
  assert.equal(String(socialPost.variables.postContent || '').includes('\u2014'), false);
  assert.equal(socialPost.compliance.ok, true);

  const safariLeak = lintCompliance('Offre Sandha Oil 4X réservée Safari', { brand: 'Safari' });
  assert.equal(safariLeak.blocked, true);
  assert.ok(safariLeak.issues.some((issue) => issue.code === 'cross-brand-leak'));

  const warnedBatch = generateBatch({
    brand: 'AZADI · Sandha Oil',
    conceptText: 'Un remede miracle pour guerir — 25.000F',
    count: 3,
  });
  assert.ok(warnedBatch.variants.length >= 1);
  for (const variant of warnedBatch.variants) {
    assert.equal(variant.status, 'Draft', 'warning-only variants remain reviewable Drafts');
    assert.equal(variant.compliance.blocked, false);
    assert.ok(variant.compliance.warnings.some((w) => w.code === 'medical-claim'));
  }

  const blockedBatch = generateBatch({
    brand: 'AZADI · Sandha Oil',
    conceptText: 'Code XC03T pour Safari',
    count: 3,
  });
  assert.ok(blockedBatch.variants.length >= 1, 'unsafe variants remain visible');
  for (const variant of blockedBatch.variants) {
    assert.equal(variant.status, 'Blocked');
    assert.equal(variant.compliance.blocked, true);
  }
});

test('assets index + taste log respect brand isolation and state dir persistence', async () => {
  const previousState = process.env.SUPERADS_STATE_DIR;
  const previousPlates = process.env.SANDHA_PLATE_DIR;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-assets-'));
  process.env.SUPERADS_STATE_DIR = path.join(temp, 'state');
  process.env.SANDHA_PLATE_DIR = path.join(temp, 'plates');
  fs.mkdirSync(process.env.SANDHA_PLATE_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(process.env.SANDHA_PLATE_DIR, 'watermarked_img_2247493299664490518.jpg'),
    Buffer.from('fake-jpeg')
  );
  try {
    const azadiDefault = listAssets({ brand: 'AZADI' });
    assert.equal(azadiDefault.some((asset) => asset.status === 'blocked'), false, 'flagged plates hidden by default');
    const azadi = listAssets({ brand: 'AZADI', includeFlagged: true });
    const mounted = azadi.find(
      (asset) => asset.filename === 'watermarked_img_2247493299664490518.jpg'
    );
    assert.ok(mounted);
    assert.equal(mounted.available, true);
    assert.equal(mounted.url, '/api/presets/plate/watermarked_img_2247493299664490518.jpg');
    assert.ok(azadi.length >= 65, 'full 65 classified plates indexed');
    assert.ok(azadi.some((asset) => asset.status === 'blocked'));

    const upload = saveUploadedAsset({
      buffer: Buffer.from('fake-png'),
      originalName: 'concept.png',
      mimeType: 'image/png',
      brand: 'AZADI · Sandha Oil',
    });
    assert.equal(upload.source, 'upload');
    assert.equal(upload.url, `/api/assets?file=${encodeURIComponent(upload.filename)}`);
    assert.ok(fs.existsSync(path.join(getUploadsDir(), upload.filename)));
    assert.ok(listAssets({ brand: 'AZADI' }).some((asset) => asset.id === upload.id));

    const safari = listAssets({ brand: 'Safari' });
    assert.equal(safari.some((asset) => asset.filename.startsWith('watermarked_img_')), false);
    assert.equal(safari.some((asset) => asset.id === upload.id), false);

    const safariUpload = saveUploadedAsset({
      buffer: Buffer.from('fake-png'),
      originalName: 'safari.png',
      mimeType: 'image/png',
      brand: 'Safari',
    });
    assert.ok(listAssets({ brand: 'Safari' }).some((asset) => asset.id === safariUpload.id));
    const safariAfter = listAssets({ brand: 'Safari' });
    assert.ok(safariAfter.some((asset) => asset.id === safariUpload.id));
    assert.equal(safariAfter.some((asset) => asset.filename.startsWith('watermarked_img_')), false);

    appendTasteEvent({ brand: 'AZADI · Sandha Oil', action: 'keep', angle: 'secret', template: 'ladbible-237' });
    const events = readTasteEvents();
    assert.equal(events.length, 1);
    assert.equal(events[0].action, 'keep');
    assert.ok(fs.existsSync(getTasteFile()));
  } finally {
    if (previousState === undefined) delete process.env.SUPERADS_STATE_DIR;
    else process.env.SUPERADS_STATE_DIR = previousState;
    if (previousPlates === undefined) delete process.env.SANDHA_PLATE_DIR;
    else process.env.SANDHA_PLATE_DIR = previousPlates;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('reviews reader/writer refuse to overwrite corrupt reviews.json', () => {
  const previousState = process.env.SUPERADS_STATE_DIR;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-reviews-'));
  process.env.SUPERADS_STATE_DIR = temp;
  try {
    const hubDir = path.join(temp, 'hub');
    fs.mkdirSync(hubDir, { recursive: true });
    const reviewsPath = path.join(hubDir, 'reviews.json');
    fs.writeFileSync(reviewsPath, '{corrupt json', 'utf-8');

    assert.throws(() => readReviews());
    assert.throws(() => upsertReview({ id: 'AD_01', status: 'approved', note: 'test' }));
    assert.equal(fs.readFileSync(reviewsPath, 'utf-8'), '{corrupt json');
  } finally {
    if (previousState === undefined) delete process.env.SUPERADS_STATE_DIR;
    else process.env.SUPERADS_STATE_DIR = previousState;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('listAssets does not resurrect MD5-deduped manifest duplicates from disk scan', () => {
  const previousState = process.env.SUPERADS_STATE_DIR;
  const previousPlates = process.env.SANDHA_PLATE_DIR;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-md5-dedup-'));
  process.env.SUPERADS_STATE_DIR = path.join(temp, 'state');
  process.env.SANDHA_PLATE_DIR = path.join(temp, 'plates');
  try {
    const hubDir = path.join(process.env.SUPERADS_STATE_DIR, 'hub');
    const freshDir = path.join(process.env.SANDHA_PLATE_DIR, 'fresh_agy');
    fs.mkdirSync(hubDir, { recursive: true });
    fs.mkdirSync(freshDir, { recursive: true });
    fs.writeFileSync(path.join(freshDir, 'primary.jpg'), Buffer.from('same-bytes'));
    fs.writeFileSync(path.join(freshDir, 'dup_copy.jpg'), Buffer.from('same-bytes'));
    fs.writeFileSync(
      path.join(hubDir, 'manifest.json'),
      JSON.stringify({
        assets: [
          {
            id: 'a1',
            md5: 'deadbeef00001111',
            filename: 'primary.jpg',
            classification: 'policy-risk',
            hardBlock: true,
            dockerFile: 'fresh_agy/primary.jpg',
          },
          {
            id: 'a2',
            md5: 'deadbeef00001111',
            filename: 'dup_copy.jpg',
            classification: 'fresh-agy',
            hardBlock: false,
            dockerFile: 'fresh_agy/dup_copy.jpg',
          },
        ],
      })
    );

    const visible = listAssets({ brand: 'AZADI', includeFlagged: false });
    assert.equal(visible.some((a) => a.filename === 'primary.jpg'), false);
    assert.equal(visible.some((a) => a.filename === 'dup_copy.jpg'), false);

    const withFlagged = listAssets({ brand: 'AZADI', includeFlagged: true });
    assert.equal(withFlagged.some((a) => a.filename === 'primary.jpg'), true);
    assert.equal(withFlagged.some((a) => a.filename === 'dup_copy.jpg'), false);
  } finally {
    if (previousState === undefined) delete process.env.SUPERADS_STATE_DIR;
    else process.env.SUPERADS_STATE_DIR = previousState;
    if (previousPlates === undefined) delete process.env.SANDHA_PLATE_DIR;
    else process.env.SANDHA_PLATE_DIR = previousPlates;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('Safari generation is strictly isolated from Sandha copy, assets, pricing, and funnel labels (Q49)', () => {
  const safariBatch = generateBatch({
    brand: 'Safari',
    conceptText: 'Offre decouverte simple et rapide.',
    count: 12,
  });
  assert.equal(safariBatch.variants.length, 12);
  const leakPattern = /\b(azadi|sandha|bangala|w25|w68)\b|bitter\s+cola|huile\s+indienne|inset-amber-cork|30\s*ml|50\.000\s*F|10\.000\s*F/i;
  for (const variant of safariBatch.variants) {
    assert.equal(variant.status, 'Draft');
    assert.equal(variant.compliance.blocked, false);
    assert.equal(variant.compliance.ok, true);
    assert.equal(variant.funnelConfig.workflow, 'SAFARI');
    const serialized = JSON.stringify({
      name: variant.name,
      diversityTag: variant.diversityTag,
      funnelConfig: variant.funnelConfig,
      copy: variant.copy,
      variables: variant.variables,
    });
    assert.equal(leakPattern.test(serialized), false, `unexpected Sandha leak in Safari ${variant.templateId}: ${serialized}`);
  }
  assert.equal(leakPattern.test(JSON.stringify(safariBatch.prompts)), false);

  const termLeak = generateBatch({
    brand: 'Safari',
    conceptText: 'Offre speciale bangala',
    count: 2,
  });
  assert.ok(termLeak.variants.length >= 1);
  for (const variant of termLeak.variants) {
    assert.equal(variant.status, 'Blocked');
    assert.equal(variant.compliance.blocked, true);
    assert.ok(variant.compliance.issues.some((i) => i.code === 'cross-brand-leak' && i.severity === 'block'));
  }

  const assetLeak = generateBatch({
    brand: 'Safari',
    conceptText: 'Offre neutre',
    count: 2,
    platePool: [
      {
        plateId: 'injected-sandha',
        url: '/templates/assets/ladbible-237/inset-amber-cork.jpg',
        status: 'clean',
      },
    ],
  });
  assert.ok(assetLeak.variants.length >= 1);
  for (const variant of assetLeak.variants) {
    assert.equal(variant.status, 'Blocked');
    assert.equal(variant.compliance.blocked, true);
    assert.ok(variant.compliance.issues.some((i) => i.code === 'cross-brand-leak' && i.severity === 'block'));
  }

  for (const leaked of [
    'azadi__1766700000000__a1b2c3d4.png',
    'launched/SandhaoilXCF3 (1).png',
    'bitter%20cola.jpg',
    'bitter-cola-table.jpg',
    'huile%20indienne.jpg',
    'huile_indienne_01.png',
    'ad_XC03T_v2',
    'plate_XCF34CV.png',
    'tag_w25_test',
  ]) {
    const res = lintCompliance(leaked, { brand: 'Safari' });
    assert.equal(res.blocked, true, `expected Safari hard-block for ${leaked}`);
  }
  assert.equal(lintCompliance('safari__1766700000000__a1b2c3d4.png', { brand: 'AZADI' }).blocked, true);
  assert.equal(lintCompliance('https://cdn.example.com/100% efficace', { brand: 'Safari' }).blocked, false);
});
