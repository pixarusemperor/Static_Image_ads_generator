import { SANDHA_PRESET_PACK } from '@/core/presets/sandha-ladbible-237';

export const MAX_VARIANTS_PER_PLATE = 1;
export const MAX_VARIANTS_PER_TEMPLATE = 2;
export const DEFAULT_VARIANT_COUNT = 6;
export const DEFAULT_APPROVED_PRICES = ['50.000F'];

export const DIVERSITY_FORMATS = [
  { id: 'news-card', label: 'News card', templateId: 'ladbible-237', tag: 'news', badge: 'ACTU 237' },
  { id: 'editorial', label: 'Editorial card', templateId: '2-a', tag: 'editorial', badge: 'INFO 237' },
  { id: 'breaking', label: 'Breaking news', templateId: 'hd-breaking-news', tag: 'breaking', badge: 'ALERTE 237' },
  { id: 'native-alert', label: 'Native alert', templateId: 'hd-native-alert', tag: 'native', badge: 'MESSAGE 237' },
] as const;

export const DIVERSITY_PERSONAS = ['elder', 'newlywed', 'skeptic', 'busy-pro'] as const;
export const DIVERSITY_SCENES = ['bedroom', 'boutique', 'village', 'whatsapp'] as const;
export const DIVERSITY_ANGLES = ['secret', 'warning', 'testimony', 'curiosity'] as const;

export interface PlateCandidate {
  plateId: string;
  filename?: string;
  url: string;
}

export interface GenerateInput {
  brand?: string;
  conceptText?: string;
  imageIds?: string[];
  count?: number;
  platePool?: PlateCandidate[];
  approvedPrices?: string[];
}

export interface ComplianceIssue {
  code: 'medical-claim' | 'cross-brand-leak' | 'em-dash' | 'unapproved-price';
  message: string;
  match?: string;
}

export interface ComplianceResult {
  ok: boolean;
  blocked: boolean;
  issues: ComplianceIssue[];
  reasons: string[];
}

export interface VariantCopy {
  headline: string;
  footerTag: string;
  primaryText: string;
  cta: string;
  badgeText?: string;
}

export interface DiversityVariant {
  id: string;
  batchId: string;
  brand: string;
  templateId: string;
  presetId?: string;
  name: string;
  label: string;
  angle: string;
  scene: string;
  persona: string;
  format: string;
  diversityTag: string;
  plateId: string;
  plateFilename?: string;
  plateUrl: string;
  fadeBaked: boolean;
  variables: Record<string, unknown>;
  copy: VariantCopy;
  compliance: ComplianceResult;
  status: 'Draft' | 'Blocked';
}

export interface BulkPrompt {
  id: string;
  angle: string;
  scene: string;
  format: string;
  prompt: string;
}

export interface GenerateBatchResult {
  batchId: string;
  brand: string;
  conceptText: string;
  requested: number;
  count: number;
  variants: DiversityVariant[];
  prompts: BulkPrompt[];
  promptsCsv: string;
  matrix: {
    formats: string[];
    personas: string[];
    scenes: string[];
    angles: string[];
    maxPerPlate: number;
    maxPerTemplate: number;
  };
}

const ANGLE_COPY: Record<
  (typeof DIVERSITY_ANGLES)[number],
  { hook: string; highlight: string; body: string; badge: string; visual: string }
> = {
  secret: {
    hook: 'LE SECRET DISCRET DES FOYERS',
    highlight: 'SANS EN PARLER',
    body: 'Un rituel de couple discret, explique simplement et sans promesse excessive.',
    badge: 'SECRET 237',
    visual: 'interior bedroom warm lamp light, couple silhouette from behind, no text',
  },
  warning: {
    hook: 'CE QUE BEAUCOUP IGNORENT ENCORE',
    highlight: 'LE SIGNAL D ALERTE',
    body: 'Un rappel pratique pour les hommes qui sentent que le rythme change au lit.',
    badge: 'ALERTE 237',
    visual: 'man checking phone at night in living room, concerned expression, no text',
  },
  testimony: {
    hook: 'APRES 30 JOURS IL RACONTE',
    highlight: 'CE QUI A CHANGE',
    body: 'Un temoignage terrain, sans exageration, centre sur le vecu quotidien du couple.',
    badge: 'TEMOIGNAGE 237',
    visual: 'candid interview portrait in African neighborhood courtyard, natural light, no text',
  },
  curiosity: {
    hook: 'POURQUOI TANT DE GENS PARLENT DE',
    highlight: 'CE RITUEL',
    body: 'Une histoire intrigue le quartier et provoque la conversation autour de la confiance.',
    badge: 'INSOLITE 237',
    visual: 'curious neighbors talking near a small shop in Douala, candid reportage photo, no text',
  },
};

const PERSONA_CONTEXT: Record<(typeof DIVERSITY_PERSONAS)[number], string> = {
  elder: 'a calm father in his 50s',
  newlywed: 'a young newlywed couple',
  skeptic: 'a skeptical friends group',
  'busy-pro': 'a tired city professional',
};

const SCENE_CONTEXT: Record<(typeof DIVERSITY_SCENES)[number], string> = {
  bedroom: 'a modest bedroom at night',
  boutique: 'a neighborhood boutique',
  village: 'a Cameroon village courtyard',
  whatsapp: 'a phone screen lit on a table, no readable text',
};

function simpleHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function normalizePrice(value: string): string {
  return value.replace(/\s+/g, '').replace(/,/g, '.').toLowerCase();
}

export function lintCompliance(
  text: string,
  options: { brand?: string; approvedPrices?: string[] } = {}
): ComplianceResult {
  const source = typeof text === 'string' ? text : '';
  const brand = options.brand || 'AZADI';
  const approvedPrices = new Set(
    (options.approvedPrices || DEFAULT_APPROVED_PRICES).map((price) => normalizePrice(price))
  );
  const issues: ComplianceIssue[] = [];
  const seen = new Set<string>();

  const pushIssue = (issue: ComplianceIssue) => {
    const key = `${issue.code}:${issue.match || issue.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push(issue);
  };

  const medicalPatterns: RegExp[] = [
    /\b(gu[ée]rir|gu[ée]rit|gu[ée]ri|gu[ée]rison|gu[ée]ris|cures?|cured|soigner|soigne|soignez|traitement|traitements|rem[èe]de\s+miracle|miracle\s+garanti)\b/gi,
    /\b100\s*%\s*(efficace|garanti|s[ûu]r|sure|effective|efficace)\b/gi,
    /\bsans\s+effet\s+secondaire\b/gi,
    /\b(cliniquement|scientifiquement)\s+prouv[ée]e?\b/gi,
  ];
  for (const pattern of medicalPatterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(source)) !== null) {
      const found = match[0];
      pushIssue({
        code: 'medical-claim',
        message: `Banned medical/cure claim: "${found}"`,
        match: found,
      });
    }
  }

  const forbiddenBrand = /safari/i.test(brand) ? /\b(azadi|sandha)\b/gi : /\bsafari\b/gi;
  let brandMatch: RegExpExecArray | null;
  while ((brandMatch = forbiddenBrand.exec(source)) !== null) {
    const found = brandMatch[0];
    pushIssue({
      code: 'cross-brand-leak',
      message: /safari/i.test(brand)
        ? `Cross-brand leak: "${found}" is not allowed in Safari workspace`
        : `Cross-brand leak: "${found}" is not allowed in AZADI workspace`,
      match: found,
    });
  }

  const emDashMatch = source.match(/\u2014|&mdash;/g);
  if (emDashMatch) {
    pushIssue({
      code: 'em-dash',
      message: 'Em-dashes are not allowed in ad copy',
      match: '\u2014',
    });
  }

  const pricePattern = /\b\d{1,3}(?:[.\s]\d{3})*(?:\s*(?:FCFA|XAF|F|€|\$))?\b/gi;
  let priceMatch: RegExpExecArray | null;
  while ((priceMatch = pricePattern.exec(source)) !== null) {
    const raw = priceMatch[0];
    if (!/(FCFA|XAF|F|€|\$)/i.test(raw)) continue;
    const normalized = normalizePrice(raw);
    if (!approvedPrices.has(normalized)) {
      pushIssue({
        code: 'unapproved-price',
        message: `Unapproved price: "${raw.trim()}"`,
        match: raw.trim(),
      });
    }
  }

  return {
    ok: issues.length === 0,
    blocked: issues.length > 0,
    issues,
    reasons: issues.map((issue) => issue.message),
  };
}

function defaultPlatePool(): PlateCandidate[] {
  const seen = new Set<string>();
  const pool: PlateCandidate[] = [];
  for (const ad of SANDHA_PRESET_PACK.ads) {
    const raw = String(ad.variables.backgroundImage || '');
    const filename = raw.split('/').pop() || '';
    if (!filename || seen.has(filename)) continue;
    seen.add(filename);
    pool.push({
      plateId: filename,
      filename,
      url: `/api/presets/plate/${encodeURIComponent(filename)}`,
    });
  }
  return pool;
}

function buildCopy(params: {
  brand: string;
  conceptText: string;
  format: (typeof DIVERSITY_FORMATS)[number];
  persona: (typeof DIVERSITY_PERSONAS)[number];
  scene: (typeof DIVERSITY_SCENES)[number];
  angle: (typeof DIVERSITY_ANGLES)[number];
}) {
  const isSafari = /safari/i.test(params.brand);
  const angleCopy = ANGLE_COPY[params.angle];
  const footerTag = isSafari ? 'DOUALA · SAFARI' : 'DOUALA · SANDHA OIL 4X';
  const concept = (params.conceptText || '').trim();
  const headline = `${angleCopy.hook} [${angleCopy.highlight}] ${isSafari ? 'AVEC SAFARI' : 'AVEC SANDHA OIL 4X'}`;
  const primaryText = concept
    ? `${concept}\n\n${angleCopy.body}`
    : angleCopy.body;
  const badgeText = params.format.templateId === 'ladbible-237' ? angleCopy.badge : params.format.badge;
  return {
    headline,
    footerTag,
    badgeText,
    primaryText,
    cta: 'Envoyer un message',
  };
}

function buildVariables(params: {
  templateId: string;
  plate: PlateCandidate;
  copy: VariantCopy;
  angle: (typeof DIVERSITY_ANGLES)[number];
  format: (typeof DIVERSITY_FORMATS)[number];
}): Record<string, unknown> {
  const { templateId, plate, copy, angle, format } = params;
  const headline = copy.headline;
  if (templateId === 'ladbible-237') {
    return {
      width: 1080,
      height: 1350,
      backgroundImage: plate.url,
      badgeText: copy.badgeText || format.badge,
      insetImage: '/templates/assets/ladbible-237/inset-amber-cork.jpg',
      showInset: true,
      headline,
      underlineColor: '#E50914',
      accentColor: '#E50914',
      footerTag: copy.footerTag,
      headlineCopy: headline.replace(/\[|\]/g, ''),
      fadeBaked: true,
    };
  }
  if (templateId === '2-a') {
    return {
      width: 1080,
      height: 1080,
      backgroundImage: plate.url,
      logoUrl: '',
      logoPosition: 'left',
      hasAvatar: true,
      avatarUrl: '/templates/assets/avatar_profile.jpg',
      headline,
      highlightColor: '#E50914',
      footerTag: copy.footerTag,
      fadeBaked: true,
    };
  }
  if (templateId === 'hd-breaking-news') {
    return {
      width: 1080,
      height: 1080,
      backgroundImage: plate.url,
      alertBadgeText: angle === 'warning' ? 'ALERTE 237' : 'BREAKING 237',
      headline,
      subtitle: copy.primaryText.split('\n')[0].slice(0, 140),
      sourceText: 'ENQUETE TERRAIN · 237',
      footerTag: copy.footerTag,
      fadeBaked: true,
    };
  }
  return {
    width: 1080,
    height: 1080,
    backgroundImage: plate.url,
    senderName: 'Tonton Emmanuel',
    timestamp: "Aujourd'hui 21:45",
    messageText: `${headline.replace(/\[|\]/g, '')}. ${copy.primaryText.split('\n')[0].slice(0, 120)}`,
    calloutBadge: 'MESSAGE VERIFIE',
    bottomNotice: `${copy.footerTag} · Confidentiel`,
    footerTag: copy.footerTag,
    fadeBaked: true,
  };
}

function buildPrompt(params: {
  brand: string;
  conceptText: string;
  angle: (typeof DIVERSITY_ANGLES)[number];
  scene: (typeof DIVERSITY_SCENES)[number];
  persona: (typeof DIVERSITY_PERSONAS)[number];
  format: (typeof DIVERSITY_FORMATS)[number];
}): string {
  const angleCopy = ANGLE_COPY[params.angle];
  const brandLabel = /safari/i.test(params.brand) ? 'Safari' : 'Sandha Oil 4X (AZADI)';
  const conceptLine = params.conceptText.trim()
    ? ` Concept: ${params.conceptText.trim().replace(/\s+/g, ' ').slice(0, 160)}.`
    : '';
  return (
    `Photographie publicitaire 4:5 ultra realiste pour ${brandLabel}, ${PERSONA_CONTEXT[params.persona]} dans ${SCENE_CONTEXT[params.scene]}, ` +
    `angle ${params.angle}: ${angleCopy.visual}.${conceptLine} ` +
    `Cadrage vertical 1080x1350, lumiere naturelle, ambiance Cameroun authentique, sans texte incruste, sans logo, sans filigrane, ` +
    `zone basse sombre et lisible pour titre ulterieur. Format ${params.format.id}.`
  );
}

export function buildBulkPrompts(
  variants: DiversityVariant[],
  context: { brand: string; conceptText?: string } = { brand: 'AZADI' }
): BulkPrompt[] {
  const seen = new Set<string>();
  const prompts: BulkPrompt[] = [];
  variants.forEach((variant, index) => {
    const key = `${variant.angle}|${variant.scene}`;
    if (seen.has(key)) return;
    seen.add(key);
    const angle = (DIVERSITY_ANGLES as readonly string[]).includes(variant.angle)
      ? (variant.angle as (typeof DIVERSITY_ANGLES)[number])
      : 'curiosity';
    const scene = (DIVERSITY_SCENES as readonly string[]).includes(variant.scene)
      ? (variant.scene as (typeof DIVERSITY_SCENES)[number])
      : 'bedroom';
    const persona = (DIVERSITY_PERSONAS as readonly string[]).includes(variant.persona)
      ? (variant.persona as (typeof DIVERSITY_PERSONAS)[number])
      : 'elder';
    const format =
      DIVERSITY_FORMATS.find((item) => item.templateId === variant.templateId) || DIVERSITY_FORMATS[0];
    prompts.push({
      id: `prompt-${index + 1}`,
      angle: variant.angle,
      scene: variant.scene,
      format: format.id,
      prompt: buildPrompt({
        brand: context.brand || variant.brand,
        conceptText: context.conceptText || variant.copy.primaryText,
        angle,
        scene,
        persona,
        format,
      }),
    });
  });
  return prompts;
}

export function toPromptsCsv(prompts: BulkPrompt[]): string {
  const escape = (value: string) => `"${String(value).replace(/"/g, '""')}"`;
  const lines = ['id,angle,scene,format,prompt'];
  for (const item of prompts) {
    lines.push(
      [item.id, item.angle, item.scene, item.format, item.prompt].map(escape).join(',')
    );
  }
  return lines.join('\n') + '\n';
}

/** Deterministic 0-token batch generator honoring the 4x4 diversity matrix + anti-sameness gate. */
export function generateBatch(input: GenerateInput): GenerateBatchResult {
  const brand = (input.brand || 'AZADI · Sandha Oil').trim() || 'AZADI · Sandha Oil';
  const conceptText = typeof input.conceptText === 'string' ? input.conceptText : '';
  const requestedRaw = Number(input.count);
  const requested = Number.isFinite(requestedRaw)
    ? Math.max(1, Math.min(12, Math.floor(requestedRaw)))
    : DEFAULT_VARIANT_COUNT;

  let platePool = (input.platePool && input.platePool.length > 0 ? input.platePool : defaultPlatePool()).filter(
    (plate) => plate && plate.plateId && plate.url
  );
  // Anti-sameness: at most one variant per background plate.
  const uniquePlates: PlateCandidate[] = [];
  const seenPlateIds = new Set<string>();
  for (const plate of platePool) {
    if (seenPlateIds.has(plate.plateId)) continue;
    seenPlateIds.add(plate.plateId);
    uniquePlates.push(plate);
  }
  platePool = uniquePlates;

  const seed = simpleHash(`${brand}|${conceptText}`) % 4;
  const batchId = `batch-${simpleHash(`${brand}|${conceptText}|${requested}`).toString(36)}`;
  const templateCounts = new Map<string, number>();
  const genomes = new Set<string>();
  const plateUsed = new Set<string>();
  const variants: DiversityVariant[] = [];

  const maxCandidates = Math.max(256, requested * 16);
  for (let i = 0; i < maxCandidates && variants.length < requested; i += 1) {
    const format = DIVERSITY_FORMATS[(i + seed) % DIVERSITY_FORMATS.length];
    const persona = DIVERSITY_PERSONAS[(i + Math.floor(i / 4) + seed) % DIVERSITY_PERSONAS.length];
    const scene = DIVERSITY_SCENES[(i + Math.floor(i / 8) + seed * 3) % DIVERSITY_SCENES.length];
    const angle = DIVERSITY_ANGLES[(i + Math.floor(i / 4) + Math.floor(i / 16) + seed) % DIVERSITY_ANGLES.length];

    if ((templateCounts.get(format.templateId) || 0) >= MAX_VARIANTS_PER_TEMPLATE) continue;

    // Pick the next unused plate so no two cards share a background plate.
    const plate = platePool[variants.length];
    if (!plate || plateUsed.has(plate.plateId)) continue;

    const genome = `${format.templateId}|${plate.plateId}|${persona}|${scene}|${angle}`;
    if (genomes.has(genome)) continue;

    genomes.add(genome);
    plateUsed.add(plate.plateId);
    templateCounts.set(format.templateId, (templateCounts.get(format.templateId) || 0) + 1);

    const copy = buildCopy({ brand, conceptText, format, persona, scene, angle });
    const variables = buildVariables({ templateId: format.templateId, plate, copy, angle, format });
    const textToLint = [
      copy.headline,
      copy.footerTag,
      copy.primaryText,
      copy.cta,
      copy.badgeText || '',
      format.templateId === 'hd-native-alert' ? String(variables.messageText || '') : '',
    ].join('\n');
    const compliance = lintCompliance(textToLint, {
      brand,
      approvedPrices: input.approvedPrices,
    });

    variants.push({
      id: `${batchId}-v${variants.length + 1}`,
      batchId,
      brand,
      templateId: format.templateId,
      name: `${format.label} · ${persona} · ${scene}`,
      label: `${format.label} (${angle})`,
      angle,
      scene,
      persona,
      format: format.id,
      diversityTag: `${format.tag} · ${persona}`,
      plateId: plate.plateId,
      plateFilename: plate.filename,
      plateUrl: plate.url,
      fadeBaked: true,
      variables,
      copy,
      compliance,
      status: compliance.blocked ? 'Blocked' : 'Draft',
    });
  }

  const prompts = buildBulkPrompts(variants, { brand, conceptText });
  return {
    batchId,
    brand,
    conceptText,
    requested,
    count: variants.length,
    variants,
    prompts,
    promptsCsv: toPromptsCsv(prompts),
    matrix: {
      formats: DIVERSITY_FORMATS.map((format) => format.templateId),
      personas: [...DIVERSITY_PERSONAS],
      scenes: [...DIVERSITY_SCENES],
      angles: [...DIVERSITY_ANGLES],
      maxPerPlate: MAX_VARIANTS_PER_PLATE,
      maxPerTemplate: MAX_VARIANTS_PER_TEMPLATE,
    },
  };
}

/** Deterministic assertion helper used by tests and the generator self-check. */
export function verifyAntiSameness(variants: DiversityVariant[]): string[] {
  const problems: string[] = [];
  const plateCounts = new Map<string, number>();
  const templateCounts = new Map<string, number>();
  const genomes = new Set<string>();
  for (const variant of variants) {
    plateCounts.set(variant.plateId, (plateCounts.get(variant.plateId) || 0) + 1);
    templateCounts.set(variant.templateId, (templateCounts.get(variant.templateId) || 0) + 1);
    const genome = `${variant.templateId}|${variant.plateId}|${variant.persona}|${variant.scene}|${variant.angle}`;
    if (genomes.has(genome)) problems.push(`Duplicate genome: ${genome}`);
    genomes.add(genome);
  }
  for (const [plateId, count] of plateCounts) {
    if (count > MAX_VARIANTS_PER_PLATE) {
      problems.push(`Plate ${plateId} used ${count} times (max ${MAX_VARIANTS_PER_PLATE})`);
    }
  }
  for (const [templateId, count] of templateCounts) {
    if (count > MAX_VARIANTS_PER_TEMPLATE) {
      problems.push(`Template ${templateId} used ${count} times (max ${MAX_VARIANTS_PER_TEMPLATE})`);
    }
  }
  return problems;
}
