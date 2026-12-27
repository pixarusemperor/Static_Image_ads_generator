import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

// Pure relative imports so Node 22 `--experimental-strip-types --test` runs directly
// without requiring node_modules/tsx, and `tsx --test` also runs cleanly in CI.
import {
  buildLaunchedTemplateVariables,
  BUILTIN_TEMPLATE_IDS,
  LAUNCHED_AD_FALLBACKS,
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_INSTRUCTIONS,
  MCP_TOOLS,
  TEMPLATE_CATALOG_META,
} from '../src/core/mcp/catalog.mjs';
import { diagnoseAd } from '../src/core/workbench/diagnostics-core.mjs';
import {
  appendImagePromptQueue,
  MAX_PLATE_UPLOAD_BYTES,
  readImagePromptQueue,
  validateAndSavePlate,
} from '../src/core/workbench/image-queue.ts';
import {
  isPublicPath,
  verifyBearerApiKey,
} from '../src/lib/auth.ts';

function withTempEnv(fn: (dir: string, plateDir: string) => void | Promise<void>) {
  const prevState = process.env.SUPERADS_STATE_DIR;
  const prevPlate = process.env.SANDHA_PLATE_DIR;
  const prevKey = process.env.SUPERADS_MCP_API_KEY;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-mcp-test-'));
  const plateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-plate-test-'));
  process.env.SUPERADS_STATE_DIR = dir;
  process.env.SANDHA_PLATE_DIR = plateDir;
  const finish = () => {
    if (prevState === undefined) delete process.env.SUPERADS_STATE_DIR;
    else process.env.SUPERADS_STATE_DIR = prevState;
    if (prevPlate === undefined) delete process.env.SANDHA_PLATE_DIR;
    else process.env.SANDHA_PLATE_DIR = prevPlate;
    if (prevKey === undefined) delete process.env.SUPERADS_MCP_API_KEY;
    else process.env.SUPERADS_MCP_API_KEY = prevKey;
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(plateDir, { recursive: true, force: true });
  };
  try {
    const out = fn(dir, plateDir);
    if (out && typeof (out as Promise<void>).then === 'function') {
      return (out as Promise<void>).finally(finish);
    }
    finish();
    return;
  } catch (err) {
    finish();
    throw err;
  }
}

test('MCP catalog exposes 26 tools, all 12 built-in templates + quote-card, and 7 launched ads across multiple templates', () => {
  assert.equal(MCP_TOOLS.length, 26);
  const toolNames = new Set(MCP_TOOLS.map((t) => t.name));
  for (const required of [
    'get_software_capabilities',
    'get_sandha_brain',
    'diagnose_ad',
    'upload_plate',
    'get_image_prompt_queue',
    'list_templates',
    'get_template_details',
    'generate_diverse_variants',
  ]) {
    assert.ok(toolNames.has(required), `Missing tool ${required}`);
  }

  for (const tplId of [...BUILTIN_TEMPLATE_IDS, 'quote-card']) {
    const meta = TEMPLATE_CATALOG_META[tplId];
    assert.ok(meta, `Missing metadata for template ${tplId}`);
    assert.ok(Array.isArray(meta.exactSlots) && meta.exactSlots.length > 0);
    assert.ok(meta.dimensions.width > 0 && meta.dimensions.height > 0);
    assert.ok(meta.idealFor.length > 10);
    assert.ok(meta.maxHeadlineWords > 0);
    assert.ok(meta.exampleAngle.length > 3);
    assert.ok(meta.group.length > 2);
  }

  assert.equal(LAUNCHED_AD_FALLBACKS.length, 7);
  const distinctTemplates = new Set(LAUNCHED_AD_FALLBACKS.map((a) => a.templateId));
  assert.ok(distinctTemplates.size >= 4, 'Launched ads must map across diverse templates, not only ladbible-237');
  assert.ok(MCP_SERVER_INSTRUCTIONS.includes('Q49'));
  assert.ok(MCP_SERVER_INSTRUCTIONS.includes('upload_plate'));
});

test('diagnoseAd enforces all 5 axes: cohesion, AI slop, visual legibility, asset hygiene, anti-sameness, Q39/Q48 warn, Q49/tracking hard-block', () => {
  // 1. Clean strong AZADI variant passes
  const clean = diagnoseAd({
    id: 'v1',
    brand: 'AZADI',
    templateId: 'ladbible-237',
    avatar: 'patriarche_cadre',
    angle: 'ANGLE_1',
    scene: 'maquis-guinness-cola',
    plateId: 'plate-001.jpg',
    fadeBaked: true,
    darkScrim: true,
    funnelConfig: { workflow: 'W25' },
    copy: {
      headline: 'LE BITTER COLA [NE SUFFIT PLUS] ?',
      footerTag: 'DOUALA · YAOUNDE',
      primaryText: 'Le bitter cola au maquis calme juste un soir.\n\nEcris en prive sur WhatsApp pour le protocole 50.000F.',
      tone: '2p-direct',
    },
  });
  assert.equal(clean.status, 'pass');
  assert.equal(clean.hardBlocks.length, 0);
  assert.ok(clean.overallScore >= 85);

  // 2. Slop rejection (both generic AI filler and brain-index banned slop phrases)
  const sloppy = diagnoseAd({
    brand: 'AZADI',
    templateId: '2-a',
    copy: {
      headline: 'BIEN-ETRE NATUREL',
      primaryText: 'Un rituel discret et une solution naturelle innovante pour une solution miracle sans promesse excessive.',
    },
  });
  assert.ok(sloppy.warnings.some((w) => w.code === 'ai-slop'));
  assert.ok(sloppy.axes.copywritingBrain.score < 60);

  // 3. Cohesion mismatch: meuble visual + hypertension headline & BP cuff + bitter cola
  const mismatchMeuble = diagnoseAd({
    brand: 'AZADI',
    templateId: 'hd-native-alert',
    scene: 'meuble-hotel-night',
    copy: { headline: 'HYPERTENSION ET DIABETE A 55 ANS' },
  });
  assert.ok(mismatchMeuble.warnings.some((w) => w.code === 'meuble-hypertension-mismatch'));
  const mismatchBp = diagnoseAd({
    brand: 'AZADI',
    templateId: 'hd-red-circle',
    scene: 'bp-cuff-clinic',
    copy: { headline: 'ARRETE LE BITTER COLA AU MAQUIS' },
  });
  assert.ok(mismatchBp.warnings.some((w) => w.code === 'bpcuff-bittercola-mismatch'));

  // 4. Visual legibility: >12 words, tofu glyph, em-dash, missing dark scrim on fade-baked plate
  const illegible = diagnoseAd({
    brand: 'AZADI',
    templateId: 'ladbible-237',
    fadeBaked: true,
    darkScrim: false,
    copy: {
      headline: 'UN DEUX TROIS QUATRE CINQ SIX SEPT HUIT NEUF DIX ONZE DOUZE TREIZE QUATORZE ✓',
      primaryText: 'Du concret — directement a Douala au maquis.',
    },
  });
  assert.ok(illegible.warnings.some((w) => w.code === 'headline-too-long'));
  assert.ok(illegible.warnings.some((w) => w.code === 'unsafe-glyph'));
  assert.ok(illegible.warnings.some((w) => w.code === 'em-dash'));
  assert.ok(illegible.warnings.some((w) => w.code === 'missing-dark-scrim'));

  // 5. Q39/Q48 medical claims stay NON-BLOCKING amber warnings
  const q39Warn = diagnoseAd({
    brand: 'AZADI',
    templateId: '3-a',
    copy: {
      headline: 'BANGALA FORT A DOUALA',
      primaryText: '100% garanti pour guerir vite au quartier.',
    },
  });
  assert.equal(q39Warn.status, 'warn');
  assert.equal(q39Warn.hardBlocks.length, 0);
  assert.ok(q39Warn.warnings.some((w) => w.code === 'q39-q48-claim'));

  // 6. Hard blocks ONLY for tracking codes & Q49 cross-brand leaks
  const trackLeak = diagnoseAd({
    brand: 'AZADI',
    templateId: '3-a',
    copy: { headline: 'OFFRE XC03T DOUALA', primaryText: 'Code XD45G dans le texte XCF34CV.' },
  });
  assert.equal(trackLeak.status, 'fail');
  assert.ok(trackLeak.hardBlocks.some((b) => b.code === 'tracking-code-leak'));

  const q49Leak = diagnoseAd({
    brand: 'Safari',
    templateId: '2-a',
    copy: { headline: 'DECOUVRE SANDHA OIL', primaryText: 'Disponible a Douala pour ton bangala.' },
  });
  assert.equal(q49Leak.status, 'fail');
  assert.ok(q49Leak.hardBlocks.some((b) => b.code === 'cross-brand-leak'));

  // 7. Anti-sameness & duplicate plate detection
  const vA = {
    id: 'a',
    brand: 'AZADI',
    templateId: 'ladbible-237',
    avatar: 'patriarche_cadre',
    angle: 'ANGLE_1',
    plateId: 'dup.jpg',
    funnelConfig: { workflow: 'W25' },
    copy: { headline: 'BITTER COLA DOUALA', tone: '2p-direct' },
  };
  const vB = { ...vA, id: 'b' };
  const dupDiag = diagnoseAd(vA, { batchVariants: [vA, vB] });
  assert.ok(dupDiag.warnings.some((w) => w.code === 'duplicate-plate-in-batch'));
  assert.ok(dupDiag.warnings.some((w) => w.code === 'duplicate-genome'));

  // 8. Rendered template variables & layers are inspected; fadeBaked defaults darkScrim to false
  const varBypass = diagnoseAd({
    brand: 'Safari',
    templateId: '3-b',
    variables: { postContent: 'Decouvre Sandha Oil XC03T' },
  });
  assert.equal(varBypass.status, 'fail');
  assert.ok(varBypass.hardBlocks.some((b) => b.code === 'cross-brand-leak'));
  assert.ok(varBypass.hardBlocks.some((b) => b.code === 'tracking-code-leak'));

  const layerBypass = diagnoseAd({
    brand: 'Safari',
    templateId: 'custom',
    variables: { layers: [{ type: 'text', text: 'Huile indienne XD45G' }] },
  });
  assert.equal(layerBypass.status, 'fail');
  assert.ok(layerBypass.hardBlocks.some((b) => b.code === 'cross-brand-leak'));
  assert.ok(layerBypass.hardBlocks.some((b) => b.code === 'tracking-code-leak'));

  const implicitScrim = diagnoseAd({
    brand: 'AZADI',
    templateId: 'ladbible-237',
    fadeBaked: true,
    copy: { headline: 'BITTER COLA DOUALA' },
  });
  assert.ok(implicitScrim.warnings.some((w) => w.code === 'missing-dark-scrim'));

  const disconnectedInset = diagnoseAd({
    brand: 'AZADI',
    templateId: 'ladbible-237',
    angle: 'warning',
    variables: { showInset: true, insetImage: '/templates/assets/ladbible-237/inset-amber-cork.jpg' },
    copy: { headline: 'LE BITTER COLA [NE SUFFIT PLUS]' },
  });
  assert.ok(disconnectedInset.warnings.some((w) => w.code === 'disconnected-bottle-inset'));
  assert.equal(disconnectedInset.hardBlocks.length, 0);

  const revealInset = diagnoseAd({
    brand: 'AZADI',
    templateId: 'ladbible-237',
    angle: 'secret',
    variables: { showInset: true, insetImage: '/templates/assets/ladbible-237/inset-amber-cork.jpg' },
    copy: { headline: 'LE SECRET DU [FLACON] A DOUALA' },
  });
  assert.equal(revealInset.warnings.some((w) => w.code === 'disconnected-bottle-inset'), false);

  const imageFieldLeak = diagnoseAd({
    brand: 'Safari',
    templateId: '2-a',
    variables: { avatarUrl: '/assets/sandha_avatar.png', logoUrl: '/assets/XD45G.png' },
    copy: { headline: 'NOUVEAUTE DOUALA' },
  });
  assert.equal(imageFieldLeak.status, 'fail');
  assert.ok(imageFieldLeak.hardBlocks.some((b) => b.code === 'cross-brand-leak'));
  assert.ok(imageFieldLeak.hardBlocks.some((b) => b.code === 'tracking-code-leak'));

  const post06Vars = buildLaunchedTemplateVariables({
    adId: 'post_06_direct_10k',
    templateId: '3-a',
    visualUrl: '/test.jpg',
    headline: 'HUILE 30 ML',
    priceXaf: 10000,
    volumeMl: 30,
  });
  assert.equal(post06Vars.badgeText, '10.000F · 30 ML');
  assert.equal(post06Vars.productImage, '/templates/assets/ladbible-237/inset-amber-cork.jpg');

  const bundleScrim = diagnoseAd({
    brand: 'AZADI',
    bundle: {
      visual: { templateId: 'ladbible-237', fadeBaked: true, darkScrim: true },
      onImage: { headline: 'BITTER COLA DOUALA' },
    },
  });
  assert.equal(bundleScrim.warnings.some((w) => w.code === 'missing-dark-scrim'), false);

  const metaLeak = diagnoseAd({
    brand: 'Safari',
    templateId: 'ladbible-237',
    plateId: 'launched/Sandhaoil_XC03T.png',
    copy: { headline: 'NOUVEAUTE DOUALA' },
  });
  assert.equal(metaLeak.status, 'fail');
  assert.ok(metaLeak.hardBlocks.some((b) => b.code === 'cross-brand-leak'));
  assert.ok(metaLeak.hardBlocks.some((b) => b.code === 'tracking-code-leak'));

  // Independent checks for scene, angle, avatar, plateTags, and percent-encoded metadata
  for (const fieldCase of [
    { brand: 'Safari', scene: 'bitter-cola-table', copy: { headline: 'NOUVEAUTE DOUALA' } },
    { brand: 'Safari', angle: 'sandha-hook', copy: { headline: 'NOUVEAUTE DOUALA' } },
    { brand: 'Safari', avatar: 'patriarche_cadre', copy: { headline: 'NOUVEAUTE DOUALA' } },
    { brand: 'Safari', plateTags: ['sandha'], copy: { headline: 'NOUVEAUTE DOUALA' } },
    { brand: 'Safari', plateId: 'launched/huile%20indienne.png', copy: { headline: 'NOUVEAUTE DOUALA' } },
  ]) {
    const res = diagnoseAd(fieldCase);
    assert.equal(res.status, 'fail', `Expected fail for ${JSON.stringify(fieldCase)}`);
    assert.ok(res.hardBlocks.some((b) => b.code === 'cross-brand-leak'));
  }

  for (const trackCase of [
    { brand: 'AZADI', plateTags: ['XC03T'], copy: { headline: 'BANGALA DOUALA' } },
    { brand: 'AZADI', scene: 'promo%20XD45G', copy: { headline: 'BANGALA DOUALA' } },
    { brand: 'AZADI', angle: 'angle_XCF34CV', copy: { headline: 'BANGALA DOUALA' } },
    { brand: 'AZADI', avatar: 'avatar_XC03T', copy: { headline: 'BANGALA DOUALA' } },
  ]) {
    const res = diagnoseAd(trackCase);
    assert.equal(res.status, 'fail', `Expected tracking block for ${JSON.stringify(trackCase)}`);
    assert.ok(res.hardBlocks.some((b) => b.code === 'tracking-code-leak'));
  }

  // Bundle-only shape for hard blocks + batch checks (duplicate plate, template overuse, duplicate genome)
  const bundleA = {
    id: 'b1',
    brand: 'Safari',
    bundle: {
      visual: { templateId: 'ladbible-237', plateId: 'launched/Sandhaoil_XC03T.png', fadeBaked: true, darkScrim: true },
      onImage: { headline: 'NOUVEAUTE DOUALA' },
      fbCopy: { tone: '2p-direct' },
      hiddenFunnel: { workflow: 'SAFARI' },
      genome: { avatar: 'patriarche_cadre', angle: 'sandha-hook', plateId: 'launched/Sandhaoil_XC03T.png', templateId: 'ladbible-237' },
    },
  };
  const bundleDiag = diagnoseAd(bundleA, {
    batchVariants: [
      bundleA,
      { id: 'b2', brand: 'Safari', bundle: bundleA.bundle },
      { id: 'b3', brand: 'Safari', bundle: { ...bundleA.bundle, visual: { ...bundleA.bundle.visual, plateId: 'other.png' }, genome: { ...bundleA.bundle.genome, plateId: 'other.png' } } },
    ],
  });
  assert.equal(bundleDiag.status, 'fail');
  assert.ok(bundleDiag.hardBlocks.some((b) => b.code === 'cross-brand-leak'));
  assert.ok(bundleDiag.hardBlocks.some((b) => b.code === 'tracking-code-leak'));
  assert.ok(bundleDiag.warnings.some((w) => w.code === 'duplicate-plate-in-batch'));
  assert.ok(bundleDiag.warnings.some((w) => w.code === 'duplicate-genome'));
  assert.ok(bundleDiag.warnings.some((w) => w.code === 'template-overused'));

  // Percent-encoded asset/cohesion metadata is decoded before flagging
  const encodedMeta = diagnoseAd({
    brand: 'AZADI',
    templateId: 'hd-red-circle',
    plateId: 'launched/branded%20bottle.png',
    scene: 'bp%20cuff',
    copy: { headline: 'ARRETE LE BITTER COLA AU MAQUIS' },
  });
  assert.ok(encodedMeta.warnings.some((w) => w.code === 'flagged-plate'));
  assert.ok(encodedMeta.warnings.some((w) => w.code === 'bpcuff-bittercola-mismatch'));

  // Empty-string top-level fields must not shadow bundle values
  const shadowed = diagnoseAd(
    {
      id: 's1',
      brand: 'Safari',
      plateId: '',
      scene: '',
      avatar: '',
      angle: '',
      templateId: '',
      bundle: bundleA.bundle,
    },
    { batchVariants: [bundleA] }
  );
  assert.equal(shadowed.status, 'fail');
  assert.ok(shadowed.hardBlocks.some((b) => b.code === 'cross-brand-leak'));
  assert.ok(shadowed.hardBlocks.some((b) => b.code === 'tracking-code-leak'));
  assert.ok(shadowed.warnings.some((w) => w.code === 'duplicate-plate-in-batch'));
  assert.ok(shadowed.warnings.some((w) => w.code === 'duplicate-genome'));

  // Empty bundle copy fields, plateStatus, and empty plateTags[] must not shadow populated fallbacks
  const emptyBundleShadow = diagnoseAd({
    brand: 'Safari',
    copy: { headline: 'BANGALA', primaryText: 'Decouvre Sandha Oil XC03T' },
    bundle: { onImage: { headline: '' }, fbCopy: { primaryText: '' } },
  });
  assert.equal(emptyBundleShadow.status, 'fail');
  assert.ok(emptyBundleShadow.hardBlocks.some((b) => b.code === 'cross-brand-leak'));
  assert.ok(emptyBundleShadow.hardBlocks.some((b) => b.code === 'tracking-code-leak'));

  const hdCircleFallback = diagnoseAd({
    brand: 'AZADI',
    templateId: 'hd-red-circle',
    copy: { headline: '' },
    variables: { headlineWhite: 'DATA LEAK:', headlineYellow: 'STOP BITTER COLA' },
  });
  assert.equal(hdCircleFallback.warnings.some((w) => w.code === 'missing-headline'), false);

  const emptyStatusTags = diagnoseAd({
    brand: 'Safari',
    plateStatus: '',
    plateTags: [],
    bundle: {
      visual: {
        plateStatus: 'blocked',
        plateTags: ['sandha', 'XC03T'],
      },
      onImage: { headline: 'NOUVEAUTE DOUALA' },
    },
  });
  assert.equal(emptyStatusTags.status, 'fail');
  assert.ok(emptyStatusTags.hardBlocks.some((b) => b.code === 'cross-brand-leak'));
  assert.ok(emptyStatusTags.hardBlocks.some((b) => b.code === 'tracking-code-leak'));
  assert.ok(emptyStatusTags.warnings.some((w) => w.code === 'flagged-plate'));
});

test('image-queue and upload_plate validate MIME, size cap, Q49, merge manifest atomically, and fulfill queue item', () => {
  withTempEnv((stateDir, plateDir) => {
    // Seed existing manifest entry to verify merge preserves it
    const hubDir = path.join(stateDir, 'hub');
    fs.mkdirSync(hubDir, { recursive: true });
    fs.writeFileSync(
      path.join(hubDir, 'manifest.json'),
      JSON.stringify({ schemaVersion: '1.0', assets: [{ id: 'existing_1', filename: 'keep.jpg', classification: 'clean-plate' }] }),
      'utf-8'
    );

    const added = appendImagePromptQueue([
      {
        brand: 'AZADI',
        variantId: 'batch-1-v1',
        avatar: 'actif_urbain_meubles',
        angle: 'ANGLE_1',
        scene: 'maquis-guinness-cola',
        prompt: 'Raw 4:5 Android photo of wooden maquis table, zero text',
      },
    ]);
    assert.equal(added.length, 1);
    assert.equal(readImagePromptQueue({ status: 'pending', brand: 'AZADI' }).length, 1);
    assert.equal(readImagePromptQueue({ status: 'pending', brand: 'Safari' }).length, 0);

    // Reject bad MIME, traversal, Q49 cross-brand, oversized upload
    const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64').toString('base64');
    assert.throws(() => validateAndSavePlate({ filename: 'x.svg', base64: tinyPng, mimeType: 'image/svg+xml' }), /Unsupported mimeType/);
    assert.throws(() => validateAndSavePlate({ filename: '../evil.png', base64: tinyPng, mimeType: 'image/png' }), /Invalid filename/);
    assert.throws(() => validateAndSavePlate({ filename: 'sandha_leak.png', base64: tinyPng, mimeType: 'image/png', brand: 'Safari' }), /Q49/);
    assert.throws(
      () => validateAndSavePlate({ filename: 'huge.png', base64: Buffer.alloc(MAX_PLATE_UPLOAD_BYTES + 10, 1).toString('base64'), mimeType: 'image/png' }),
      /6 MB/
    );

    const saved = validateAndSavePlate({
      filename: 'fresh_maquis_01.png',
      base64: tinyPng,
      mimeType: 'image/png',
      brand: 'AZADI',
      tags: ['maquis'],
      angle: 'ANGLE_1',
      scene: 'maquis-guinness-cola',
      avatar: 'actif_urbain_meubles',
      fulfillQueueId: added[0].id,
    });
    assert.equal(saved.storage, 'fresh_agy');
    assert.equal(saved.manifestUpdated, true);
    assert.equal(saved.queueFulfilled, true);
    assert.ok(fs.existsSync(path.join(plateDir, 'fresh_agy', 'fresh_maquis_01.png')));

    const manifest = JSON.parse(fs.readFileSync(path.join(hubDir, 'manifest.json'), 'utf-8'));
    assert.ok(manifest.assets.some((a: { id: string }) => a.id === 'existing_1'));
    assert.ok(manifest.assets.some((a: { filename: string }) => a.filename === 'fresh_maquis_01.png'));

    assert.equal(readImagePromptQueue({ status: 'pending', brand: 'AZADI' }).length, 0);
    assert.equal(readImagePromptQueue({ status: 'fulfilled', brand: 'AZADI' }).length, 1);

    // Collision in fresh_agy appends short hash suffix instead of overwriting
    const tinyPng2 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64').toString('base64');
    const collided = validateAndSavePlate({
      filename: 'fresh_maquis_01.png',
      base64: tinyPng2,
      mimeType: 'image/png',
      brand: 'AZADI',
    });
    assert.notEqual(collided.filename, saved.filename);
    assert.ok(fs.existsSync(path.join(plateDir, 'fresh_agy', saved.filename)));
    assert.ok(fs.existsSync(path.join(plateDir, 'fresh_agy', collided.filename)));

    // Q49 avatar check + full AZADI regex + queue brand mismatch check
    assert.throws(
      () => validateAndSavePlate({ filename: 'clean.png', base64: tinyPng, mimeType: 'image/png', brand: 'Safari', avatar: 'patriarche_cadre' }),
      /Q49/
    );
    assert.throws(
      () => validateAndSavePlate({ filename: 'huile-indienne.png', base64: tinyPng, mimeType: 'image/png', brand: 'Safari' }),
      /Q49/
    );
    assert.throws(
      () => validateAndSavePlate({ filename: 'inset-amber-cork.png', base64: tinyPng, mimeType: 'image/png', brand: 'Safari' }),
      /Q49/
    );
    assert.throws(
      () => validateAndSavePlate({ filename: 'huile%20indienne.png', base64: tinyPng, mimeType: 'image/png', brand: 'Safari' }),
      /Q49/
    );
    const azadiQueue = appendImagePromptQueue([{ brand: 'AZADI', prompt: 'AZADI scene' }]);
    assert.throws(
      () => validateAndSavePlate({ filename: 'neutral.png', base64: tinyPng, mimeType: 'image/png', brand: 'Safari', fulfillQueueId: azadiQueue[0].id }),
      /Q49/
    );

    // Uploads fallback must NOT write a dockerFile: null ghost entry into hub/manifest.json
    const prevPlateDir = process.env.SANDHA_PLATE_DIR;
    delete process.env.SANDHA_PLATE_DIR;
    try {
      const beforeCount = JSON.parse(fs.readFileSync(path.join(hubDir, 'manifest.json'), 'utf-8')).assets.length;
      const fallbackSaved = validateAndSavePlate({
        filename: 'fallback_only.png',
        base64: tinyPng,
        mimeType: 'image/png',
        brand: 'AZADI',
      });
      assert.equal(fallbackSaved.storage, 'uploads');
      assert.equal(fallbackSaved.manifestUpdated, false);
      const afterManifest = JSON.parse(fs.readFileSync(path.join(hubDir, 'manifest.json'), 'utf-8'));
      assert.equal(afterManifest.assets.length, beforeCount);
    } finally {
      if (prevPlateDir !== undefined) process.env.SANDHA_PLATE_DIR = prevPlateDir;
    }

    // Corrupt queue & manifest JSON must throw rather than wipe existing files
    fs.writeFileSync(path.join(stateDir, 'designs', 'image-prompt-queue.json'), '{not-json', 'utf-8');
    assert.throws(() => readImagePromptQueue({ status: 'all' }));
    assert.throws(() => appendImagePromptQueue([{ brand: 'AZADI', prompt: 'must not overwrite' }]));
    assert.equal(fs.readFileSync(path.join(stateDir, 'designs', 'image-prompt-queue.json'), 'utf-8'), '{not-json');

    // Same basename in another folder (launched/shared.png) must NOT be clobbered by fresh_agy/shared.png
    fs.writeFileSync(
      path.join(hubDir, 'manifest.json'),
      JSON.stringify({
        schemaVersion: '1.0',
        assets: [{ id: 'launched_1', filename: 'shared.png', dockerFile: 'launched/shared.png', classification: 'launched-ad' }],
      }),
      'utf-8'
    );
    const sameBase = validateAndSavePlate({ filename: 'shared.png', base64: tinyPng, mimeType: 'image/png', brand: 'AZADI' });
    assert.equal(sameBase.storage, 'fresh_agy');
    const mergedManifest = JSON.parse(fs.readFileSync(path.join(hubDir, 'manifest.json'), 'utf-8'));
    assert.equal(mergedManifest.assets.length, 2);
    assert.ok(mergedManifest.assets.some((a: { id: string; dockerFile: string }) => a.id === 'launched_1' && a.dockerFile === 'launched/shared.png'));
    assert.ok(mergedManifest.assets.some((a: { dockerFile: string }) => a.dockerFile === 'fresh_agy/shared.png'));

    // Identical bytes (same MD5) uploaded under two distinct filenames keep both manifest entries
    const sameBytesA = validateAndSavePlate({ filename: 'scene_a.png', base64: tinyPng, mimeType: 'image/png', brand: 'AZADI' });
    const sameBytesB = validateAndSavePlate({ filename: 'scene_b.png', base64: tinyPng, mimeType: 'image/png', brand: 'AZADI' });
    assert.notEqual(sameBytesA.id, sameBytesB.id);
    const sameBytesManifest = JSON.parse(fs.readFileSync(path.join(hubDir, 'manifest.json'), 'utf-8'));
    assert.ok(sameBytesManifest.assets.some((a: { dockerFile: string }) => a.dockerFile === 'fresh_agy/scene_a.png'));
    assert.ok(sameBytesManifest.assets.some((a: { dockerFile: string }) => a.dockerFile === 'fresh_agy/scene_b.png'));

    // Corrupt manifest throws BEFORE writing savedPath (zero orphan files)
    fs.writeFileSync(path.join(hubDir, 'manifest.json'), '{bad-manifest', 'utf-8');
    assert.throws(() =>
      validateAndSavePlate({ filename: 'after_corrupt.png', base64: tinyPng, mimeType: 'image/png', brand: 'AZADI' })
    );
    assert.equal(fs.existsSync(path.join(plateDir, 'fresh_agy', 'after_corrupt.png')), false);
    assert.equal(fs.readFileSync(path.join(hubDir, 'manifest.json'), 'utf-8'), '{bad-manifest');
  });
});

test('stdio MCP record_review & read tools do not fall back or touch context_hub on HTTP 401', async () => {
  await withTempEnv(async (stateDir) => {
    const fakeHubDir = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-hub-ro-'));
    const hubManifestPath = path.join(fakeHubDir, 'manifest.json');
    const hubReviewsPath = path.join(fakeHubDir, 'reviews.json');
    const origManifest = JSON.stringify({ schemaVersion: '1.0', assets: [{ id: 'orig', filename: 'orig.jpg' }] });
    const origReviews = JSON.stringify({ existing: { status: 'approved', brand: 'AZADI' } });
    fs.writeFileSync(hubManifestPath, origManifest, 'utf-8');
    fs.writeFileSync(hubReviewsPath, origReviews, 'utf-8');

    const server = http.createServer((req, res) => {
      if (req.url === '/api/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;

    const serverPath = path.resolve(process.cwd(), 'scripts', 'mcp-server.mjs');
    const child = spawn(process.execPath, [serverPath], {
      env: {
        ...process.env,
        SUPERADS_STATE_DIR: stateDir,
        SANDHA_CONTEXT_HUB_DIR: fakeHubDir,
        ADS_API_URL: `http://127.0.0.1:${port}`,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses: Array<Record<string, unknown>> = [];
    let buffer = '';
    const waiters: Array<() => void> = [];
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf-8');
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (line.trim()) responses.push(JSON.parse(line));
      }
      while (waiters.length > 0) waiters.shift()?.();
    });

    try {
      const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64').toString('base64');
      const calls = [
        { name: 'upload_plate', arguments: { filename: 'blocked_401.png', base64: tinyPng, mimeType: 'image/png', brand: 'AZADI' } },
        { name: 'record_review', arguments: { id: 'r1', status: 'approved', brand: 'AZADI' } },
        { name: 'get_image_prompt_queue', arguments: { status: 'pending' } },
        { name: 'list_launched_ads', arguments: { brand: 'AZADI' } },
        { name: 'list_raw_plates', arguments: { brand: 'AZADI' } },
        { name: 'export_approved_batch', arguments: { brand: 'AZADI' } },
      ];
      calls.forEach((params, idx) => {
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: idx + 1, method: 'tools/call', params }) + '\n');
      });

      const deadline = Date.now() + 5000;
      while (responses.length < calls.length && Date.now() < deadline) {
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
          setTimeout(resolve, 100);
        });
      }
      assert.equal(responses.length, calls.length);
      for (const r of responses) {
        const resObj = r.result as { isError?: boolean; content: Array<{ text: string }> };
        assert.equal(resObj?.isError, true, `Expected isError on call id=${r.id}`);
        assert.match(resObj.content[0].text, /Unauthorized|401/);
      }
      assert.equal(fs.readFileSync(hubManifestPath, 'utf-8'), origManifest);
      assert.equal(fs.readFileSync(hubReviewsPath, 'utf-8'), origReviews);
    } finally {
      child.stdin.end();
      child.kill();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(fakeHubDir, { recursive: true, force: true });
    }
  });
});

test('stdio MCP offline record_review writes to STATE_DIR only and validate_ad_copy respects brand', async () => {
  await withTempEnv(async (stateDir) => {
    const fakeHubDir = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-hub-ro2-'));
    const hubReviewsPath = path.join(fakeHubDir, 'reviews.json');
    const origReviews = JSON.stringify({ hub_only: { status: 'pending', brand: 'AZADI' } });
    fs.writeFileSync(hubReviewsPath, origReviews, 'utf-8');

    const serverPath = path.resolve(process.cwd(), 'scripts', 'mcp-server.mjs');
    const child = spawn(process.execPath, [serverPath], {
      env: {
        ...process.env,
        SUPERADS_STATE_DIR: stateDir,
        SANDHA_CONTEXT_HUB_DIR: fakeHubDir,
        ADS_API_URL: 'http://127.0.0.1:1',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses: Array<Record<string, unknown>> = [];
    let buffer = '';
    const waiters: Array<() => void> = [];
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf-8');
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (line.trim()) responses.push(JSON.parse(line));
      }
      while (waiters.length > 0) waiters.shift()?.();
    });

    try {
      const stateManifestPath = path.join(stateDir, 'hub', 'manifest.json');
      fs.mkdirSync(path.dirname(stateManifestPath), { recursive: true });
      fs.writeFileSync(
        stateManifestPath,
        JSON.stringify({ schemaVersion: '1.0', assets: [{ id: 'fresh_1', filename: 'offline_fresh.png', dockerFile: 'fresh_agy/offline_fresh.png', classification: 'fresh-agy' }] }),
        'utf-8'
      );
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'record_review', arguments: { id: 'local_1', status: 'approved', brand: 'AZADI' } } }) + '\n');
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'validate_ad_copy', arguments: { brand: 'Safari', headline: 'DECOUVRE SANDHA OIL', body: 'Bitter cola.' } } }) + '\n');
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_raw_plates', arguments: { brand: 'AZADI' } } }) + '\n');
      const deadline = Date.now() + 5000;
      while (responses.length < 3 && Date.now() < deadline) {
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
          setTimeout(resolve, 100);
        });
      }
      const reviewRes = JSON.parse(((responses.find((r) => r.id === 1)?.result as { content: Array<{ text: string }> }).content[0]).text);
      assert.equal(reviewRes.source, 'host-state-dir');
      assert.ok(fs.existsSync(path.join(stateDir, 'hub', 'reviews.json')));
      assert.equal(fs.readFileSync(hubReviewsPath, 'utf-8'), origReviews);

      const copyRes = JSON.parse(((responses.find((r) => r.id === 2)?.result as { content: Array<{ text: string }> }).content[0]).text);
      assert.equal(copyRes.status, 'fail');
      assert.ok(copyRes.hardBlocks.some((b: { code: string }) => b.code === 'cross-brand-leak'));

      const platesRes = JSON.parse(((responses.find((r) => r.id === 3)?.result as { content: Array<{ text: string }> }).content[0]).text);
      assert.ok(platesRes.assets.some((a: { id: string }) => a.id === 'fresh_1'));
    } finally {
      child.stdin.end();
      child.kill();
      fs.rmSync(fakeHubDir, { recursive: true, force: true });
    }
  });
});

test('/api/mcp auth helper is exempt from cookie redirect and fails closed when SUPERADS_MCP_API_KEY unset or wrong', () => {
  assert.equal(isPublicPath('/api/mcp'), true);
  const prev = process.env.SUPERADS_MCP_API_KEY;
  try {
    delete process.env.SUPERADS_MCP_API_KEY;
    assert.equal(verifyBearerApiKey('Bearer anything'), false);
    process.env.SUPERADS_MCP_API_KEY = 'secret-mcp-key-2026';
    assert.equal(verifyBearerApiKey(null), false);
    assert.equal(verifyBearerApiKey('Bearer wrong'), false);
    assert.equal(verifyBearerApiKey('Bearer secret-mcp-key-2026'), true);
  } finally {
    if (prev === undefined) delete process.env.SUPERADS_MCP_API_KEY;
    else process.env.SUPERADS_MCP_API_KEY = prev;
  }
});

test('scripts/mcp-server.mjs speaks zero-dep JSON-RPC 2.0 over stdio cleanly', async () => {
  await withTempEnv(async (stateDir) => {
    const serverPath = path.resolve(process.cwd(), 'scripts', 'mcp-server.mjs');
    const child = spawn(process.execPath, [serverPath], {
      env: {
        ...process.env,
        SUPERADS_STATE_DIR: stateDir,
        ADS_API_URL: 'http://127.0.0.1:1', // unreachable port to force offline host fallback
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses: Array<Record<string, unknown>> = [];
    let buffer = '';
    const waiters: Array<() => void> = [];
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf-8');
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        responses.push(JSON.parse(line));
      }
      while (waiters.length > 0) waiters.shift()?.();
    });

    const send = (obj: Record<string, unknown>) => {
      child.stdin.write(JSON.stringify(obj) + '\n');
    };
    const waitForCount = async (target: number) => {
      const deadline = Date.now() + 5000;
      while (responses.length < target && Date.now() < deadline) {
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
          setTimeout(resolve, 100);
        });
      }
      assert.ok(responses.length >= target, `Expected >=${target} JSON-RPC responses, got ${responses.length}`);
    };

    try {
      send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: MCP_PROTOCOL_VERSION } });
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_software_capabilities', arguments: { brand: 'AZADI' } } });
      send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'diagnose_ad', arguments: { variant: { brand: 'AZADI', templateId: 'ladbible-237', copy: { headline: 'RITUEL DISCRET XC03T' } } } } });
      send({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_sandha_brain', arguments: { brand: 'Safari' } } });

      await waitForCount(5);
      const initRes = responses.find((r) => r.id === 1)?.result as Record<string, unknown>;
      assert.equal(initRes.protocolVersion, MCP_PROTOCOL_VERSION);
      assert.ok(String(initRes.instructions || '').includes('SuperAds Creative Engine'));

      const listRes = responses.find((r) => r.id === 2)?.result as { tools: Array<{ name: string }> };
      assert.equal(listRes.tools.length, 26);

      const capText = ((responses.find((r) => r.id === 3)?.result as { content: Array<{ text: string }> }).content[0]).text;
      const cap = JSON.parse(capText);
      assert.equal(cap.toolCount, 26);
      assert.equal(cap.launchedAdPresets.length, 7);

      const diagText = ((responses.find((r) => r.id === 4)?.result as { content: Array<{ text: string }> }).content[0]).text;
      const diag = JSON.parse(diagText);
      assert.equal(diag.status, 'fail');
      assert.ok(diag.hardBlocks.some((b: { code: string }) => b.code === 'tracking-code-leak'));

      const safariBrainText = ((responses.find((r) => r.id === 5)?.result as { content: Array<{ text: string }> }).content[0]).text;
      const safariBrain = JSON.parse(safariBrainText);
      assert.equal(safariBrain.source, 'isolated-q49');
      assert.equal(safariBrain.launchedAds.length, 0);
    } finally {
      child.stdin.end();
      child.kill();
    }
  });
});
