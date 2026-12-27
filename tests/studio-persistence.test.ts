import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  addStudioPage,
  clearStudioMemoryCache,
  createStudioDesign,
  deleteStudioDesign,
  getStudioDesign,
  listStudioDesigns,
  sanitizeDesignId,
  updateStudioDesign,
} from '@/core/database/studio';
import { buildLaunchedAdPresets } from '@/core/presets/launched-presets';
import {
  AZADI_SUB_AVATARS,
  buildBulkPrompts,
  generateBatch,
  verifyAntiSameness,
} from '@/core/workbench/diversity';
import { appendImagePromptQueue } from '@/core/workbench/image-queue';

function withTempState(fn: (dir: string) => void | Promise<void>) {
  const prevState = process.env.SUPERADS_STATE_DIR;
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-studio-disk-'));
  process.env.SUPERADS_STATE_DIR = dir;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const cleanup = () => {
    clearStudioMemoryCache();
    if (prevState === undefined) delete process.env.SUPERADS_STATE_DIR;
    else process.env.SUPERADS_STATE_DIR = prevState;
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
    fs.rmSync(dir, { recursive: true, force: true });
  };
  try {
    const out = fn(dir);
    if (out && typeof (out as Promise<void>).then === 'function') {
      return (out as Promise<void>).finally(cleanup);
    }
    cleanup();
    return;
  } catch (err) {
    cleanup();
    throw err;
  }
}

test('studio designs persist durably to designs/<id>.json, survive cache clear, ignore image queue, and reject path traversal', async () => {
  await withTempState(async (dir) => {
    clearStudioMemoryCache();
    assert.equal(sanitizeDesignId('../etc/passwd'), null);
    assert.equal(sanitizeDesignId('foo/bar'), null);
    assert.equal(sanitizeDesignId('image-prompt-queue'), null);
    assert.equal(await getStudioDesign('../etc/passwd'), null);
    assert.equal(await getStudioDesign('image-prompt-queue'), null);

    // Queue file lives in designs/ too and must never pollute design list
    appendImagePromptQueue([{ brand: 'AZADI', prompt: 'Raw 4:5 scene' }]);

    const created = await createStudioDesign({
      id: 'ad-bundle-001',
      name: 'Post 01 Remix',
      width: 1080,
      height: 1350,
      canvas_json: '{"objects":[]}',
      bundle: {
        visual: { templateId: 'ladbible-237' },
        onImage: { headline: 'BITTER COLA' },
        fbCopy: { primaryText: 'Ecris sur WhatsApp' },
        hiddenFunnel: { workflow: 'W25' },
        diagnostics: { overallScore: 92, status: 'pass' },
        genome: { avatar: 'patriarche_cadre', angle: 'secret' },
      },
    });
    assert.ok(fs.existsSync(path.join(dir, 'designs', 'ad-bundle-001.json')));

    await assert.rejects(
      () => createStudioDesign({ id: 'ad-bundle-001', name: 'Duplicate' }),
      /already exists/
    );
    await assert.rejects(
      () => addStudioPage('../evil', { title: 'Nope' }),
      /Invalid design id/
    );
    await assert.rejects(
      () => addStudioPage('missing-design', { title: 'Nope' }),
      /Design not found/
    );

    // Simulate process restart by wiping warm memory
    clearStudioMemoryCache();
    const listMeta = await listStudioDesigns({ includeCanvas: false });
    assert.equal(listMeta.length, 1);
    assert.equal(listMeta[0].id, created.id);
    assert.equal(listMeta[0].canvas_json, '');

    const reloaded = await getStudioDesign('ad-bundle-001');
    assert.ok(reloaded);
    assert.equal(reloaded.canvas_json, '{"objects":[]}');
    assert.equal(reloaded.bundle?.hiddenFunnel?.workflow, 'W25');

    await updateStudioDesign('ad-bundle-001', { name: 'Post 01 Updated' });
    clearStudioMemoryCache();
    assert.equal((await getStudioDesign('ad-bundle-001'))?.name, 'Post 01 Updated');

    await deleteStudioDesign('ad-bundle-001');
    clearStudioMemoryCache();
    assert.equal(await getStudioDesign('ad-bundle-001'), null);
  });
});

test('all 7 launched ads convert into editable Layer-JSON presets across diverse templates and isolate Safari (Q49)', () => {
  const azadi = buildLaunchedAdPresets('AZADI');
  assert.equal(azadi.length, 7);
  const templates = new Set(azadi.map((p) => p.templateId));
  assert.ok(templates.size >= 4);
  for (const preset of azadi) {
    assert.ok(preset.layers.length > 0, `Preset ${preset.id} must have editable layers`);
  }
  assert.deepEqual(buildLaunchedAdPresets('Safari'), []);
});

test('generateBatch spreads AZADI across 3 real sub-avatars, <=2/template, <=1/plate, and attaches diagnostics/genome/bundle', () => {
  const batch = generateBatch({
    brand: 'AZADI · Sandha Oil',
    conceptText: 'Le bitter cola au maquis ne regle rien.',
    count: 10,
    platePool: Array.from({ length: 10 }, (_, index) => ({
      plateId: `azadi-test-plate-${index + 1}`,
      filename: `azadi-test-plate-${index + 1}.jpg`,
      url: `/api/presets/plate/azadi-test-plate-${index + 1}.jpg`,
      status: 'fade-baked' as const,
    })),
  });
  assert.equal(batch.variants.length, 10);
  assert.deepEqual(verifyAntiSameness(batch.variants), []);
  const avatars = new Set(batch.variants.map((v) => v.avatar));
  for (const expectedAvatar of AZADI_SUB_AVATARS) {
    assert.ok(avatars.has(expectedAvatar), `Expected sub-avatar ${expectedAvatar}`);
  }
  const scrimTemplates = new Set([
    'ladbible-237',
    '2-a',
    'hd-breaking-news',
    'hd-native-alert',
    '3-a',
    '3-b',
    'hd-red-circle',
  ]);
  for (const v of batch.variants) {
    assert.ok(v.diagnostics && typeof v.diagnostics.overallScore === 'number');
    assert.ok(v.genome && v.genome.avatar && v.genome.templateId);
    assert.ok(v.bundle && v.bundle.visual && v.bundle.fbCopy && v.bundle.hiddenFunnel);
    if (scrimTemplates.has(v.templateId)) {
      assert.equal(v.darkScrim, true);
      assert.equal(
        v.diagnostics.warnings.some((w) => w.code === 'missing-dark-scrim'),
        false,
        `Variant ${v.id} (${v.templateId}) emitted bogus missing-dark-scrim warning`
      );
    }
  }

  // Deduplicated buildBulkPrompts preserves exact variantId & avatar mapping
  const dupedVariants = [
    { ...batch.variants[0], id: 'v-0', angle: 'secret', scene: 'maquis-guinness-cola', avatar: 'patriarche_cadre', persona: 'patriarche_cadre' },
    { ...batch.variants[1], id: 'v-1', angle: 'secret', scene: 'maquis-guinness-cola', avatar: 'veteran_hypertendu_diabetique', persona: 'veteran_hypertendu_diabetique' },
    { ...batch.variants[2], id: 'v-2', angle: 'warning', scene: 'bedroom', avatar: 'actif_urbain_meubles', persona: 'actif_urbain_meubles' },
  ];
  const prompts = buildBulkPrompts(dupedVariants, { brand: 'AZADI' });
  assert.equal(prompts.length, 2);
  assert.equal(prompts[0].variantId, 'v-0');
  assert.equal(prompts[0].avatar, 'patriarche_cadre');
  assert.equal(prompts[1].variantId, 'v-2');
  assert.equal(prompts[1].avatar, 'actif_urbain_meubles');
});
