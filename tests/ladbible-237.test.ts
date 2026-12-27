import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  templatesMap,
  templatesDimensions,
  getTemplateComponent,
  TemplateId,
} from '@/components/templates';
import { TEMPLATES_REGISTRY, getTemplateMetadata } from '@/components/templates/template-registry';
import { defaultTemplatesData } from '@/components/templates/template-defaults';
import { TEMPLATE_CONTRACTS, validateTemplatePayload } from '@/core/templates/contracts';
import { TEMPLATE_SCHEMAS } from '@/core/templates/schemas';
import {
  SANDHA_PRESET_PACK,
  SANDHA_FALLBACK_PLATE,
  getSandhaPresetById,
  getSandhaPresetPackMetadata,
  listSandhaPresets,
  resolvePlateReference,
} from '@/core/presets/sandha-ladbible-237';
import { renderAdToPng } from '@/core/renderer/engine';

const ED_KEYWORD_REGEX =
  /bangala|faible au lit|puissance|satisfaire madame|caler en 2 minutes|cales en 2 minutes|cale en 2 minutes|bangala mou|réveil matinal|reveil matinal/i;

test('all pre-existing templates remain registered alongside ladbible-237', () => {
  const expectedExisting: TemplateId[] = [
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
  ];

  for (const id of expectedExisting) {
    assert.ok(templatesMap[id], `templatesMap missing ${id}`);
    assert.ok(templatesDimensions[id], `templatesDimensions missing ${id}`);
    assert.ok(defaultTemplatesData[id], `defaultTemplatesData missing ${id}`);
    assert.ok(getTemplateMetadata(id), `registry missing ${id}`);
    assert.ok(TEMPLATE_CONTRACTS[id], `contract missing ${id}`);
  }

  assert.ok(templatesMap['ladbible-237'], 'ladbible-237 missing from templatesMap');
  assert.deepEqual(templatesDimensions['ladbible-237'], { width: 1080, height: 1350 });
  assert.ok(getTemplateComponent('ladbible-237'), 'getTemplateComponent must resolve ladbible-237');
  assert.equal(getTemplateComponent('ladbible-237'), templatesMap['ladbible-237']);

  const metadata = getTemplateMetadata('ladbible-237');
  assert.ok(metadata, 'ladbible-237 missing from registry metadata');
  assert.deepEqual(metadata.dimensions, { width: 1080, height: 1350 });
  assert.ok(metadata.thumbnailUrl.includes('ladbible-237'));
  assert.ok(TEMPLATES_REGISTRY.length >= 12);
  assert.equal(TEMPLATES_REGISTRY.filter((t) => t.id === 'ladbible-237').length, 1);

  assert.ok(TEMPLATE_CONTRACTS['ladbible-237'], 'ladbible-237 missing from contracts');
  assert.deepEqual(TEMPLATE_CONTRACTS['ladbible-237'].dimensions, { width: 1080, height: 1350 });
  assert.ok(TEMPLATE_SCHEMAS['ladbible-237'], 'ladbible-237 missing from schemas');

  const defaults = defaultTemplatesData['ladbible-237'];
  assert.equal(defaults.width, 1080);
  assert.equal(defaults.height, 1350);
  assert.ok(defaults.badgeText);
  assert.ok(defaults.headline.includes('['));
  assert.ok(defaults.footerTag);
  assert.equal(defaults.showInset, false);
  assert.equal(defaults.insetImage, '');
});

test('ladbible-237 payload validation enforces mandatory fields and applies defaults', () => {
  const empty = validateTemplatePayload('ladbible-237', {});
  assert.equal(empty.isValid, false);
  const missingKeys = empty.missingMandatory.join('\n');
  assert.match(missingKeys, /backgroundImage/);
  assert.match(missingKeys, /badgeText/);
  assert.match(missingKeys, /headline/);

  const valid = validateTemplatePayload('ladbible-237', {
    backgroundImage: '/templates/assets/subject_couple.png',
    badgeText: 'ACTU 237',
    insetImage: '/templates/assets/ladbible-237/inset-amber-cork.jpg',
    headline: 'ELLE CACHE SON TÉLÉPHONE ? [NE SOIS PLUS FAIBLE AU LIT] CE SOIR',
    footerTag: 'DOUALA · BONAMOUSSADI',
  });
  assert.equal(valid.isValid, true);
  assert.equal(valid.missingMandatory.length, 0);
  const contract = TEMPLATE_CONTRACTS['ladbible-237'];
  const underlineDef = contract.elements.find((e) => e.key === 'underlineColor');
  const accentDef = contract.elements.find((e) => e.key === 'accentColor');
  assert.equal(underlineDef?.defaultValue, '#E50914');
  assert.equal(accentDef?.defaultValue, '#E50914');

  const parsed = TEMPLATE_SCHEMAS['ladbible-237'].safeParse({
    backgroundImage: '/templates/assets/subject_couple.png',
    badgeText: 'CHOC 237',
    headline: 'TON BANGALA EST MOU ? [RÉVEILLE TA PUISSANCE]',
    showInset: false,
    underlineColor: '#E50914',
    accentColor: '#E50914',
    footerTag: 'YAOUNDÉ · BASTOS',
    width: 1080,
    height: 1350,
  });
  assert.equal(parsed.success, true);
});

test('sandha-ladbible-237 preset pack imports all news framing and 24 compliant ad configs', () => {
  const pack = SANDHA_PRESET_PACK;
  assert.equal(pack.templateId, 'ladbible-237');
  assert.deepEqual(pack.dimensions, { width: 1080, height: 1350 });
  assert.equal(pack.aspectRatio, '4:5');
  assert.equal(pack.ads.length >= 20, true, 'expected 20+ ads');
  assert.equal(pack.ads.length, 24);

  const ids = new Set<string>();
  for (const ad of pack.ads) {
    assert.equal(ids.has(ad.id), false, `duplicate preset id ${ad.id}`);
    ids.add(ad.id);
    assert.equal(ad.templateId, 'ladbible-237');
    assert.equal(ad.variables.width, 1080);
    assert.equal(ad.variables.height, 1350);
    assert.match(ad.variables.headline, /\[.+\]/, `${ad.id} headline needs [highlight]`);
    assert.match(ad.variables.headline, ED_KEYWORD_REGEX, `${ad.id} headline needs explicit ED keyword`);
    assert.match(ad.variables.footerTag || '', /\S/, `${ad.id} missing footerTag`);
    assert.equal(Boolean(ad.variables.showInset), ad.angle === '01_heritage_indian_secret', `${ad.id} showInset must only be true for heritage/oil reveal presets`);
    if (ad.variables.showInset) {
      assert.ok(ad.variables.insetImage, `${ad.id} missing insetImage`);
    }
    assert.equal(ad.copy.cta, 'Envoyer un message');
    assert.equal(ad.copy.destination, 'whatsapp_ctwa');
    assert.equal(ad.copy.metaCta, 'WHATSAPP_MESSAGE');

    const allCopy = [
      ad.variables.headline,
      ad.variables.footerTag || '',
      ad.variables.headlineCopy || '',
      ad.copy.primaryText,
      ad.copy.metaHeadline,
      ad.copy.metaDescription,
      ad.copy.cta,
    ].join('\n');

    assert.equal(allCopy.includes('\u2014'), false, `${ad.id} contains em-dash`);
    const forbiddenBrandTokens = ['QVpBREk=', 'U2FmYXJp'].map((b64) => Buffer.from(b64, 'base64').toString('utf-8'));
    for (const token of forbiddenBrandTokens) {
      assert.equal(allCopy.toLowerCase().includes(token.toLowerCase()), false, `${ad.id} mentions forbidden brand token`);
    }
    assert.doesNotMatch(allCopy, /garantie|rembours|refund|guarantee/i, `${ad.id} mentions refund/guarantee in Meta copy`);
    assert.match(ad.copy.primaryText, ED_KEYWORD_REGEX, `${ad.id} primary text needs ED keyword`);
    assert.ok(ad.copy.primaryText.length > 300, `${ad.id} primary text too short`);

    const diagnostic = validateTemplatePayload('ladbible-237', {
      ...ad.variables,
      backgroundImage: resolvePlateReference(String(ad.variables.backgroundImage)),
    });
    assert.equal(diagnostic.isValid, true, `${ad.id} failed validation: ${diagnostic.missingMandatory.join('; ')}`);
  }

  const newsFraming = pack.newsFraming as {
    badges: Array<{ badge: string; framing: string }>;
    angles: Array<{ id: string; label: string }>;
  };
  const badgeNames = newsFraming.badges.map((b) => b.badge);
  assert.equal(new Set(badgeNames).size, badgeNames.length, 'badges must be unique');
  assert.equal(badgeNames.length >= 18, true);
  for (const requiredBadge of [
    'ACTU 237',
    'CHOC 237',
    'VÉRITÉ 237',
    'SCANDALE 237',
    'SANTÉ 237',
    'DOSSIER 237',
    'INSOLITE 237',
    'CONFIANCE 237',
  ]) {
    assert.ok(badgeNames.includes(requiredBadge), `missing badge ${requiredBadge}`);
  }
  const usedBadges = new Set(pack.ads.map((ad) => ad.variables.badgeText));
  for (const badge of badgeNames) {
    assert.ok(usedBadges.has(badge), `badge not used by any ad config: ${badge}`);
  }
  assert.equal(newsFraming.angles.length >= 10, true);

  const metadata = getSandhaPresetPackMetadata();
  assert.equal(metadata.total, 24);
  assert.equal(metadata.templateId, 'ladbible-237');
});

test('sandha preset pack includes requested raw infidelity/uniform plates and excludes risky fixtures', () => {
  const plates = SANDHA_PRESET_PACK.ads.map((ad) => ad.variables.backgroundImage).join('\n');
  for (const requiredPlate of [
    'watermarked_img_2247493299664490518.jpg',
    'watermarked_img_4262758135307612952.jpg',
    'watermarked_img_15635563978219537811.jpg',
    'watermarked_img_10855104871080359194.jpg',
    'watermarked_img_14274607923351201085.jpg',
    'watermarked_img_5978739213735674980.jpg',
  ]) {
    assert.ok(plates.includes(requiredPlate), `missing raw plate reference ${requiredPlate}`);
  }
  assert.equal(plates.includes('10978164665835288053'), false, 'nudity-risk plate must not be included');
  assert.equal(plates.includes('watermarked_img_'), true);
  const uniquePlates = new Set(SANDHA_PRESET_PACK.ads.map((ad) => ad.variables.backgroundImage));
  assert.equal(uniquePlates.size, 6);
});

test('plate resolver uses env-configured directory when present and falls back cleanly otherwise', () => {
  const previous = process.env.SANDHA_PLATE_DIR;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sandha-plate-test-'));
  try {
    process.env.SANDHA_PLATE_DIR = tempDir;
    assert.equal(
      resolvePlateReference('{{SANDHA_PLATE_DIR}}/watermarked_img_14274607923351201085.jpg'),
      SANDHA_FALLBACK_PLATE
    );

    const fakePlate = path.join(tempDir, 'watermarked_img_14274607923351201085.jpg');
    fs.writeFileSync(fakePlate, Buffer.from('fake-jpeg'));
    assert.equal(
      resolvePlateReference('{{SANDHA_PLATE_DIR}}/watermarked_img_14274607923351201085.jpg'),
      '/api/presets/plate/watermarked_img_14274607923351201085.jpg'
    );

    const resolved = getSandhaPresetById('sandha-237-15');
    assert.ok(resolved);
    assert.equal(resolved.variables.backgroundImage, '/api/presets/plate/watermarked_img_14274607923351201085.jpg');
    assert.equal(resolved.variables.width, 1080);
    assert.equal(resolved.variables.height, 1350);

    // Path traversal attempts must be rejected
    assert.equal(resolvePlateReference('{{SANDHA_PLATE_DIR}}/../secret.jpg'), SANDHA_FALLBACK_PLATE);
    assert.equal(getSandhaPresetById('does-not-exist'), null);

    const all = listSandhaPresets();
    assert.equal(all.length, 24);
    assert.ok(all.every((ad) => ad.templateId === 'ladbible-237'));
  } finally {
    if (previous === undefined) {
      delete process.env.SANDHA_PLATE_DIR;
    } else {
      process.env.SANDHA_PLATE_DIR = previous;
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('ladbible-237 renders a crisp 1080x1350 PNG through the real Satori engine', async () => {
  const previous = process.env.SANDHA_PLATE_DIR;
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sandha-empty-plates-'));
  process.env.SANDHA_PLATE_DIR = emptyDir;

  try {
    const preset = getSandhaPresetById('sandha-237-01');
    assert.ok(preset, 'preset sandha-237-01 should exist');

    const result = await renderAdToPng('ladbible-237', preset.variables);
    assert.equal(result.width, 1080);
    assert.equal(result.height, 1350);
    assert.ok(result.pngBuffer.length > 20_000, `PNG too small: ${result.pngBuffer.length} bytes`);

    // PNG signature and IHDR dimensions
    assert.deepEqual(
      Array.from(result.pngBuffer.subarray(0, 8)),
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    );
    assert.equal(result.pngBuffer.readUInt32BE(16), 1080);
    assert.equal(result.pngBuffer.readUInt32BE(20), 1350);
    assert.match(result.svg, /^<svg width="1080" height="1350"/);
    assert.match(result.svg, /<path/);
    assert.match(result.svg, /<linearGradient/);
    assert.ok(result.svg.length > 50_000, `SVG too small: ${result.svg.length} bytes`);

    // Inset toggle still renders the same 4:5 dimensions
    const resultNoInset = await renderAdToPng('ladbible-237', {
      ...preset.variables,
      showInset: false,
    });
    assert.equal(resultNoInset.width, 1080);
    assert.equal(resultNoInset.height, 1350);
  } finally {
    if (previous === undefined) {
      delete process.env.SANDHA_PLATE_DIR;
    } else {
      process.env.SANDHA_PLATE_DIR = previous;
    }
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});

test('MCP server and CLI wire ladbible-237 and preset loading', () => {
  const mcp = fs.readFileSync(path.resolve('scripts/mcp-server.mjs'), 'utf-8');
  assert.match(mcp, /ladbible-237/);
  assert.match(mcp, /presetId/);
  assert.match(mcp, /batch_render_campaign/);

  const cli = fs.readFileSync(path.resolve('scripts/cli.mjs'), 'utf-8');
  assert.match(cli, /ladbible-237/);
  assert.match(cli, /--preset/);
  assert.match(cli, /case 'presets'/);

  const assemble = fs.readFileSync(path.resolve('src/app/api/assemble/route.ts'), 'utf-8');
  assert.match(assemble, /presetId/);
  assert.match(assemble, /getSandhaPresetById/);
});
