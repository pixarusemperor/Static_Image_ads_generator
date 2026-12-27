import { SANDHA_PRESET_PACK } from '@/core/presets/sandha-ladbible-237';
import { diagnoseAd, type AdDiagnosticsResult } from '@/core/workbench/diagnostics';

export const MAX_VARIANTS_PER_PLATE = 1;
export const MAX_VARIANTS_PER_TEMPLATE = 2;
export const DEFAULT_VARIANT_COUNT = 6;
export const MAX_VARIANT_COUNT = 20;
export const DEFAULT_APPROVED_PRICES = ['50.000F', '10.000F', '10 000F', '30 ml'];
export const TRACKING_CODE_PATTERN = /(?<![A-Za-z0-9])(XC03T|XD45G|XCF34CV)(?![A-Za-z0-9])/gi;

export type DiversityGroupId =
  | 'news-tabloid'
  | 'native-social'
  | 'product-offer'
  | 'high-dopamine'
  | 'flyer-custom';

export interface DiversityFormatDef {
  id: string;
  label: string;
  templateId: string;
  tag: string;
  badge: string;
  group: DiversityGroupId;
}

/** All 12 built-in SuperAds templates organized across 5 creative format groups. */
export const DIVERSITY_FORMATS: readonly DiversityFormatDef[] = [
  { id: 'news-card', label: 'LADbible 237', templateId: 'ladbible-237', tag: 'news', badge: 'ACTU 237', group: 'news-tabloid' },
  { id: 'editorial', label: 'Editorial card', templateId: '2-a', tag: 'editorial', badge: 'INFO 237', group: 'news-tabloid' },
  { id: 'breaking', label: 'Breaking news', templateId: 'hd-breaking-news', tag: 'breaking', badge: 'ALERTE 237', group: 'news-tabloid' },
  { id: 'native-promo', label: 'Social promo', templateId: '3-a', tag: 'promo', badge: 'OFFRE 237', group: 'native-social' },
  { id: 'native-post', label: 'Social post', templateId: '3-b', tag: 'post', badge: 'AVIS 237', group: 'native-social' },
  { id: 'native-alert', label: 'Native SMS', templateId: 'hd-native-alert', tag: 'native', badge: 'MESSAGE 237', group: 'native-social' },
  { id: 'product-dual', label: 'Product banner', templateId: '1-a', tag: 'offer', badge: 'OFFRE', group: 'product-offer' },
  { id: 'product-split', label: 'Product split', templateId: '1-b', tag: 'split', badge: 'DIRECT', group: 'product-offer' },
  { id: 'red-circle', label: 'Red circle', templateId: 'hd-red-circle', tag: 'interrupt', badge: 'ENQUETE 237', group: 'high-dopamine' },
  { id: 'typo-flyer', label: 'Text flyer', templateId: '5-a', tag: 'typo', badge: 'DIRECT', group: 'high-dopamine' },
  { id: 'poster-card', label: 'Poster banner', templateId: '4-a', tag: 'poster', badge: 'NOTE 237', group: 'flyer-custom' },
  { id: 'custom-canvas', label: 'Custom canvas', templateId: 'custom', tag: 'custom', badge: '237', group: 'flyer-custom' },
] as const;

/** The 3 real AZADI sub-avatars aligned with brain-index.json (Q49: never used for Safari). */
export const AZADI_SUB_AVATARS = [
  'patriarche_cadre',
  'veteran_hypertendu_diabetique',
  'actif_urbain_meubles',
] as const;

export const DIVERSITY_PERSONAS = AZADI_SUB_AVATARS;
export const SAFARI_PERSONAS = ['general', 'pragmatic', 'curious'] as const;

export const DIVERSITY_SCENES = [
  'maquis-guinness-cola',
  'ecorces-pet-bottles',
  'bitter-cola-table',
  'bedroom',
  'boutique',
  'village',
  'whatsapp',
] as const;

/** 6 Purple Ocean angles for Meta Andromeda diversity. */
export const DIVERSITY_ANGLES = [
  'secret',
  'warning',
  'testimony',
  'curiosity',
  'decorrelation',
  'direct-offer',
] as const;

const WINNER_REMIX_SCENES = new Set<string>([
  'maquis-guinness-cola',
  'ecorces-pet-bottles',
  'bitter-cola-table',
]);

export interface PlateCandidate {
  plateId: string;
  filename?: string;
  url: string;
  thumbUrl?: string;
  status?: 'clean' | 'fade-baked' | 'blocked';
  classification?: string;
  flagged?: boolean;
  flagReason?: string;
  scene?: string;
}

export interface TasteBiasInput {
  topKeptAngles?: string[];
  topKeptTemplates?: string[];
  topKilledAngles?: string[];
  topKilledTemplates?: string[];
}

export interface GenerateInput {
  brand?: string;
  conceptText?: string;
  imageIds?: string[];
  count?: number;
  platePool?: PlateCandidate[];
  approvedPrices?: string[];
  templateIds?: string[];
  groups?: DiversityGroupId[];
  priceTier?: '50.000F' | '10.000F' | 'mixed';
  toneMode?: 'hybrid' | 'direct-2p' | 'safe-3p';
  sceneMix?: 'mixed' | 'winner-remix' | 'new-scene';
  tasteSteering?: TasteBiasInput;
  vocHighlights?: string[];
  allowCustomTemplates?: Array<{ id: string; name: string }>;
  winnerPresetId?: string;
}

export type ComplianceCode =
  | 'tracking-code-leak'
  | 'cross-brand-leak'
  | 'flagged-plate'
  | 'medical-claim'
  | 'em-dash'
  | 'unapproved-price';

export interface ComplianceIssue {
  code: ComplianceCode;
  severity: 'block' | 'warning';
  message: string;
  match?: string;
}

export interface ComplianceResult {
  ok: boolean;
  blocked: boolean;
  issues: ComplianceIssue[];
  warnings: ComplianceIssue[];
  reasons: string[];
}

export interface VariantCopy {
  headline: string;
  footerTag: string;
  primaryText: string;
  cta: string;
  badgeText?: string;
  tone: '2p-direct' | '3p-safe';
}

export interface FunnelConfigMeta {
  workflow: 'W25' | 'W68' | 'SAFARI';
  priceLabel: '50.000F' | '10.000F / 30 ml' | 'Voir offre';
}

export interface VariantGenome {
  avatar: string;
  angle: string;
  templateId: string;
  plateId: string;
  tone: '2p-direct' | '3p-safe';
  funnel: string;
}

export interface CohesiveVariantBundle {
  visual: {
    templateId: string;
    plateId: string;
    plateUrl: string;
    fadeBaked: boolean;
    dimensions: { width: number; height: number };
  };
  onImage: {
    headline: string;
    badgeText?: string;
    footerTag: string;
    subtitle?: string;
  };
  fbCopy: {
    primaryText: string;
    headline: string;
    description: string;
    cta: string;
    tone: '2p-direct' | '3p-safe';
  };
  hiddenFunnel: {
    workflow: string;
    priceLabel: string;
  };
  diagnostics: AdDiagnosticsResult;
  genome: VariantGenome;
}

export interface DiversityVariant {
  id: string;
  batchId: string;
  brand: string;
  templateId: string;
  presetId?: string;
  name: string;
  label: string;
  avatar: string;
  angle: string;
  scene: string;
  persona: string;
  format: string;
  group: DiversityGroupId;
  diversityTag: string;
  plateId: string;
  plateFilename?: string;
  plateUrl: string;
  thumbUrl?: string;
  fadeBaked: boolean;
  needsFreshImage?: boolean;
  funnelConfig: FunnelConfigMeta;
  variables: Record<string, unknown>;
  copy: VariantCopy;
  compliance: ComplianceResult;
  genome: VariantGenome;
  diagnostics: AdDiagnosticsResult;
  bundle: CohesiveVariantBundle;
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

/**
 * Grounded Cameroonian Sandha Oil creative voice (from Posts 1-6 & wastat VoC).
 * L310: short direct ED-filtered on-image headline (~6-12 words, zero clutter).
 * L100-A3: hybrid direct 2nd-person + safer 3rd-person hooks.
 */
const ANGLE_COPY: Record<
  (typeof DIVERSITY_ANGLES)[number],
  {
    hook2p: string;
    hook3p: string;
    highlight: string;
    body2p: string;
    body3p: string;
    badge: string;
    visual: string;
  }
> = {
  secret: {
    hook2p: 'TON BANGALA NE [TRAVAILLE PLUS] ?',
    hook3p: "L'HOMME QUI [PERD SA FORCE] AU LIT",
    highlight: 'ON TE DIT VRAI',
    body2p:
      "Le bitter cola et les écorces au maquis calment juste un soir. Quand ton bangala refuse de rester debout, ce n'est pas le sport qui change le fond. On te montre une approche discrète déjà demandée à Douala et Yaoundé.",
    body3p:
      "Beaucoup d'hommes de 35 à 60 ans passent du bitter cola aux bouteilles d'écorces sans résultat durable. Cette huile indienne traditionnelle s'applique simplement en quelques gouttes avant de parler prix.",
    badge: 'SECRET 237',
    visual: 'unmarked dark glass dropper bottle on rustic Cameroon table, warm lamp light, no text',
  },
  warning: {
    hook2p: 'LE BITTER COLA [NE SUFFIT PLUS] ?',
    hook3p: 'QUAND [ELLE SE TAIT] EN SILENCE',
    highlight: 'ARRETE CA',
    body2p:
      "Tu prends encore le bitter cola avant de rentrer à la maison ? On t'a vendu une habitude qui ne règle pas le vrai blocage. Découvre ce que les clients de Douala regardent avant d'acheter.",
    body3p:
      "Lorsqu'un homme sent que le rythme baisse à la maison, il cherche vite des mélanges improvisés au quartier. Mieux vaut comprendre comment agit le flacon de 30 ml et qui est vraiment concerné.",
    badge: 'ALERTE 237',
    visual: 'candid Cameroonian man in dark living room staring thoughtfully at his phone at night, no text',
  },
  testimony: {
    hook2p: 'TU AS DEJA [TOUT ESSAYE] EN VAIN ?',
    hook3p: 'DE RETOUR [COMME UN LION]',
    highlight: 'RETOUR TERRAIN',
    body2p:
      "Sport, tisanes, nettoyages... tu as dépensé pour rien pendant des mois. Écoute comment les commandes se passent en toute discrétion à Yaoundé et Douala avec livraison main à main.",
    body3p:
      "Cette huile ne vise pas celui qui a toujours eu la faiblesse de naissance, mais l'homme qui était fort autrefois et veut retrouver sa confiance. Commande discrète, paiement à la livraison.",
    badge: 'AVIS 237',
    visual: 'authentic candid scene in Douala courtyard, warm afternoon sunlight, high ISO phone photo, no text',
  },
  curiosity: {
    hook2p: 'POURQUOI TU [PERDS LE RYTHME] ?',
    hook3p: 'CE QUE [LES HOMMES CACHENT] A DOUALA',
    highlight: 'LA VERITE',
    body2p:
      "On vous a menti sur ce qui bloque la vigueur après 35 ans. Pas besoin de crier ça au quartier : clique sur WhatsApp pour poser tes questions en privé.",
    body3p:
      "Un flacon simple, sans étiquette tapageuse, déclenche beaucoup de messages privés à Yaoundé et Douala. Certains prennent le protocole complet, d'autres testent d'abord le format 30 ml.",
    badge: 'ACTU 237',
    visual: 'two friends quietly talking near a neighborhood maquis table in Douala with glass bottles, no text',
  },
  decorrelation: {
    hook2p: 'TENSION OU DIABETE : [PAS FOUTU]',
    hook3p: 'MÊME APRÈS 50 ANS, [PAS NORMAL]',
    highlight: 'VRAI DIAGNOSTIC',
    body2p:
      "On t'a dit que la baisse au lit est juste l'âge ou la tension. Les anciens qui reprennent la main à Douala comprennent d'abord d'où vient le vrai blocage avant d'acheter n'importe quoi.",
    body3p:
      "Hypertension, diabète ou fatigue du bureau ne condamnent pas forcément un homme de 45 à 65 ans. Ce flacon discret s'applique en externe, sans comprimé avalé.",
    badge: 'SANTE 237',
    visual: 'calm Cameroonian man in his 50s seated beside a modest wooden table at dusk in Douala, respectful portrait, no text',
  },
  'direct-offer': {
    hook2p: 'FORMAT 30 ML : [TESTE CE SOIR]',
    hook3p: 'FLACON 30 ML [LIVRÉ EN PRIVÉ]',
    highlight: 'OFFRE DIRECTE',
    body2p:
      "Pas envie de long discours ? Commande simplement le flacon de 30 ml et paie uniquement quand le livreur est devant toi à Douala ou Yaoundé.",
    body3p:
      "Disponible en format test 30 ml à 10.000F ou en protocole complet à 50.000F. Emballage neutre, remise main à main en toute discrétion.",
    badge: 'OFFRE 237',
    visual: 'unmarked dark amber glass dropper bottle resting cleanly on a warm wooden nightstand, soft lamp light, no text',
  },
};

const SAFARI_ANGLE_COPY: Record<
  (typeof DIVERSITY_ANGLES)[number],
  {
    hook2p: string;
    hook3p: string;
    highlight: string;
    body2p: string;
    body3p: string;
    badge: string;
    visual: string;
  }
> = {
  secret: {
    hook2p: 'CE QUE TU [MANQUES PEUT-ETRE]',
    hook3p: 'UNE DECOUVERTE [QUI FAIT PARLER]',
    highlight: 'A DECOUVRIR',
    body2p:
      'Découvre une offre simple pensée pour ton quotidien à Douala et Yaoundé. Clique sur WhatsApp pour poser tes questions.',
    body3p:
      'De plus en plus de clients comparent les options disponibles avant de commander. Voici l’essentiel présenté clairement.',
    badge: 'FOCUS 237',
    visual: 'clean modern lifestyle scene in Douala under soft natural daylight, neutral props, no text',
  },
  warning: {
    hook2p: 'NE PASSE PAS [A COTE DE CA]',
    hook3p: 'CE QUE [BEAUCOUP IGNORENT]',
    highlight: 'A SAVOIR',
    body2p:
      'Avant de choisir, vérifie les détails qui comptent vraiment. Écris-nous pour recevoir les informations complètes.',
    body3p:
      'Prendre deux minutes pour comparer évite bien des erreurs. Tous les détails sont disponibles sur demande.',
    badge: 'INFO 237',
    visual: 'attentive person checking smartphone in bright modern living room, natural light, no text',
  },
  testimony: {
    hook2p: 'PRET A [VOIR LA DIFFERENCE] ?',
    hook3p: 'ILS PARTAGENT [LEUR EXPERIENCE]',
    highlight: 'AVIS CLIENT',
    body2p:
      'Des retours simples et concrets recueillis sur le terrain. Commande facile et accompagnement réactif sur WhatsApp.',
    body3p:
      'Les premiers clients apprécient la simplicité du service et la rapidité de réponse au quotidien.',
    badge: 'AVIS 237',
    visual: 'smiling customer in bright African neighborhood courtyard, candid daylight photo, no text',
  },
  curiosity: {
    hook2p: 'POURQUOI ON EN [PARLE AUTANT] ?',
    hook3p: 'CE QUI [ATTIRE L’ATTENTION]',
    highlight: 'NOUVEAUTE',
    body2p:
      'Un détail change tout quand l’offre est claire. Écris sur WhatsApp pour en savoir plus dès maintenant.',
    body3p:
      'Une nouveauté suscite la curiosité dans le quartier grâce à sa simplicité et son approche transparente.',
    badge: 'ACTU 237',
    visual: 'two friends chatting near a bright neighborhood shop in Douala, candid daylight photo, no text',
  },
  decorrelation: {
    hook2p: 'CE QUE TU [CROYAIS VRAI] CHANGE',
    hook3p: 'LA NOUVELLE [FACON DE CHOISIR]',
    highlight: 'CLARTE',
    body2p:
      'Les habitudes d’hier ne donnent pas toujours les résultats attendus aujourd’hui. Compare tranquillement les options disponibles.',
    body3p:
      'Comprendre l’essentiel avant de commander permet de décider sereinement sans perdre de temps.',
    badge: 'FOCUS 237',
    visual: 'clean modern desk scene in Douala under bright natural daylight, neutral notebook and phone, no text',
  },
  'direct-offer': {
    hook2p: 'OFFRE CLAIRE : [VOIR LES DETAILS]',
    hook3p: 'DISPONIBLE [DES AUJOURD’HUI]',
    highlight: 'DIRECT',
    body2p:
      'Écris sur WhatsApp pour recevoir les modalités de commande et de livraison dans ta ville.',
    body3p:
      'Service simple et réponse rapide pour toute demande d’information sur les options disponibles.',
    badge: 'OFFRE',
    visual: 'minimal neutral product showcase on warm light wood table, daylight, no text, no brand label',
  },
};

const PERSONA_CONTEXT: Record<string, string> = {
  patriarche_cadre: 'a distinguished Cameroonian executive/patriarch in his 40s-50s',
  veteran_hypertendu_diabetique: 'a calm Cameroonian man in his late 50s at home in quiet dignity',
  actif_urbain_meubles: 'a stylish Cameroonian man in his 30s in a warm furnished apartment at dusk',
  'patriarche-cadre': 'a distinguished Cameroonian executive/patriarch in his 40s-50s',
  'veteran-hypertendu': 'a calm Cameroonian man in his late 50s at home in quiet dignity',
  'actif-meubles': 'a stylish Cameroonian man in his 30s in a warm furnished apartment at dusk',
  general: 'a friendly Cameroonian customer in natural daylight',
  pragmatic: 'a pragmatic Douala professional checking details calmly',
  curious: 'two curious friends comparing notes at a bright cafe',
};

const SCENE_CONTEXT: Record<(typeof DIVERSITY_SCENES)[number], string> = {
  'maquis-guinness-cola': 'a wooden maquis table with dark glass stout bottle and bitter cola',
  'ecorces-pet-bottles': 'a market stall shelf holding plastic bottles of local tree bark infusions',
  'bitter-cola-table': 'a scratched kitchen table with fresh bitter cola nuts sliced beside a glass',
  bedroom: 'a modest Douala bedroom at night under warm dim light',
  boutique: 'a quiet neighborhood boutique counter in Yaoundé',
  village: 'a Cameroonian courtyard with rustic wooden chairs',
  whatsapp: 'an unbranded smartphone resting on a wooden bedside table, screen blurred with no readable text',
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
  return value
    .replace(/\s+/g, '')
    .replace(/[.,](?=\d{3}(?!\d))/g, '')
    .replace(/,/g, '.')
    .toLowerCase();
}

/**
 * L339-A3 Compliance Linter:
 * - Hard BLOCKS (`blocked: true`): tracking-code leaks (XC03T, XD45G, XCF34CV),
 *   Q49 cross-brand leaks (AZADI <-> Safari), and unreviewed watermark/policy-risk plates.
 * - Non-blocking WARNINGS (`severity: 'warning'`, `blocked: false`):
 *   Q39/Q48 medical claims, unapproved prices, em-dashes (founder review gate decides).
 */
function safeDecodeUrlText(value: string): string {
  return value.replace(/(?:%[0-9A-Fa-f]{2})+/g, (seq) => {
    try {
      return decodeURIComponent(seq);
    } catch {
      return seq;
    }
  });
}

export function lintCompliance(
  text: string,
  options: {
    brand?: string;
    approvedPrices?: string[];
    plateFlagged?: boolean;
    plateReason?: string;
  } = {}
): ComplianceResult {
  const source = typeof text === 'string' ? safeDecodeUrlText(text) : '';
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

  // HARD BLOCK 1: Tracking code leaks in ad copy / headline / description / image
  const trackingRegex = new RegExp(TRACKING_CODE_PATTERN.source, 'gi');
  let trackMatch: RegExpExecArray | null;
  while ((trackMatch = trackingRegex.exec(source)) !== null) {
    const found = trackMatch[0];
    pushIssue({
      code: 'tracking-code-leak',
      severity: 'block',
      message: `Hard block: tracking code "${found}" must stay in hidden funnel config only`,
      match: found,
    });
  }

  // HARD BLOCK 2: Q49 cross-brand isolation (AZADI/Sandha <-> Safari)
  const forbiddenBrand = /safari/i.test(brand)
    ? /azadi|sandha|bangala|bitter[\s_-]+cola|huile[\s_-]+indienne|inset-amber-cork|(?<![A-Za-z0-9])(w25|w68)(?![A-Za-z0-9])/gi
    : /safari/gi;
  let brandMatch: RegExpExecArray | null;
  while ((brandMatch = forbiddenBrand.exec(source)) !== null) {
    const found = brandMatch[0];
    pushIssue({
      code: 'cross-brand-leak',
      severity: 'block',
      message: /safari/i.test(brand)
        ? `Cross-brand leak (Q49): "${found}" is not allowed in Safari workspace`
        : `Cross-brand leak (Q49): "${found}" is not allowed in AZADI workspace`,
      match: found,
    });
  }

  // HARD BLOCK 3: Unreviewed watermark / policy-risk / nudity plate
  if (options.plateFlagged) {
    pushIssue({
      code: 'flagged-plate',
      severity: 'block',
      message: options.plateReason
        ? `Hard block: flagged plate (${options.plateReason})`
        : 'Hard block: unreviewed watermark or policy-risk plate',
      match: 'flagged-plate',
    });
  }

  // NON-BLOCKING WARNING (L339-A3): Q39/Q48 medical/cure claims
  const medicalPatterns: RegExp[] = [
    /\b(gu[ée]rir|gu[ée]rit|gu[ée]ri|gu[ée]rison|gu[ée]ris|cures?|cured|soigner|soigne|soignez|traitement|traitements|rem[èe]de\s+miracle|miracle\s+garanti)\b/gi,
    /\b100\s*%\s*(efficace|garanti|s[ûu]r|sure|effective)\b/gi,
    /\bsans\s+effet\s+secondaire\b/gi,
    /\b(cliniquement|scientifiquement)\s+prouv[ée]e?\b/gi,
  ];
  for (const pattern of medicalPatterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(source)) !== null) {
      const found = match[0];
      pushIssue({
        code: 'medical-claim',
        severity: 'warning',
        message: `Recommendation (Q39/Q48): review claim "${found}" before launch`,
        match: found,
      });
    }
  }

  // NON-BLOCKING WARNING: Em-dashes
  const emDashMatch = source.match(/\u2014|&mdash;/g);
  if (emDashMatch) {
    pushIssue({
      code: 'em-dash',
      severity: 'warning',
      message: 'Recommendation: replace em-dash with simple punctuation for natural voice',
      match: '\u2014',
    });
  }

  // NON-BLOCKING WARNING: Unapproved prices outside L100-A2 defaults
  const pricePattern = /\b(?:\d{1,3}(?:[.,\s]\d{3})+|\d+(?:[.,]\d{1,2})?)(?:\s*(?:FCFA|XAF|F|€|\$))(?=\b|\s|$|[.,;:!?)\]/])/gi;
  let priceMatch: RegExpExecArray | null;
  while ((priceMatch = pricePattern.exec(source)) !== null) {
    const raw = priceMatch[0];
    const normalized = normalizePrice(raw);
    if (!approvedPrices.has(normalized)) {
      pushIssue({
        code: 'unapproved-price',
        severity: 'warning',
        message: `Recommendation (L100-A2): verify price "${raw.trim()}" (approved: 50.000F / 10.000F / 30 ml)`,
        match: raw.trim(),
      });
    }
  }

  const warnings = issues.filter((issue) => issue.severity === 'warning');
  const blocked = issues.some((issue) => issue.severity === 'block');

  return {
    ok: issues.length === 0,
    blocked,
    issues,
    warnings,
    reasons: issues.map((issue) => issue.message),
  };
}

export function neutralSafariPlates(): PlateCandidate[] {
  const palettes = [
    ['#1e1b4b', '#4c1d95'],
    ['#172554', '#0f766e'],
    ['#3b0764', '#831843'],
    ['#1f2937', '#4338ca'],
    ['#0f172a', '#1d4ed8'],
    ['#14532d', '#0f766e'],
    ['#312e81', '#0e7490'],
    ['#1e293b', '#334155'],
    ['#064e3b', '#115e59'],
    ['#4a044e', '#701a75'],
    ['#172554', '#3730a3'],
    ['#0c4a6e', '#1e3a8a'],
  ];
  return palettes.map(([from, to], index) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="1080" height="1350" fill="url(#g)"/></svg>`;
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    return {
      plateId: `safari-neutral-${index + 1}`,
      filename: `safari-neutral-${index + 1}.svg`,
      url: dataUrl,
      thumbUrl: dataUrl,
      status: 'clean',
    };
  });
}

function defaultPlatePool(isSafari = false): PlateCandidate[] {
  if (isSafari) return neutralSafariPlates();
  const seen = new Set<string>();
  const pool: PlateCandidate[] = [];
  for (const ad of SANDHA_PRESET_PACK.ads) {
    const raw = String(ad.variables.backgroundImage || '');
    const filename = raw.split('/').pop()?.split('?')[0] || '';
    if (!filename || seen.has(filename)) continue;
    seen.add(filename);
    pool.push({
      plateId: filename,
      filename,
      url: `/api/presets/plate/${encodeURIComponent(filename)}`,
      thumbUrl: `/api/presets/plate/${encodeURIComponent(filename)}?thumb=1`,
      status: 'fade-baked',
    });
  }
  return pool;
}

function buildCopy(params: {
  brand: string;
  conceptText: string;
  format: DiversityFormatDef;
  angle: (typeof DIVERSITY_ANGLES)[number];
  tone: '2p-direct' | '3p-safe';
  funnelConfig: FunnelConfigMeta;
  vocSnippet?: string;
}): VariantCopy {
  const isSafari = /safari/i.test(params.brand);
  const angleCopy = isSafari ? SAFARI_ANGLE_COPY[params.angle] : ANGLE_COPY[params.angle];
  const footerTag = isSafari ? 'DOUALA · SAFARI' : 'DOUALA · YAOUNDE';
  const concept = (params.conceptText || '').trim();
  const baseHook = params.tone === '2p-direct' ? angleCopy.hook2p : angleCopy.hook3p;
  const headline = isSafari
    ? `${baseHook}`
    : (params.vocSnippet && params.vocSnippet.length <= 68 && params.angle === 'curiosity')
      ? params.vocSnippet.toUpperCase()
      : baseHook;

  const baseBody = params.tone === '2p-direct' ? angleCopy.body2p : angleCopy.body3p;
  const priceLine = isSafari
    ? 'Demande les détails sur WhatsApp.'
    : params.funnelConfig.workflow === 'W68'
      ? 'Format 30 ml disponible à 10.000F.'
      : 'Protocole complet : 50.000F (quantité limitée).';

  const primaryText = concept
    ? isSafari
      ? `${concept}\n\n${baseBody}\n\n${priceLine}`
      : `${concept}\n\n${baseBody}\n\n${priceLine}\nÉcris sur WhatsApp en privé.`
    : isSafari
      ? `${baseBody}\n\n${priceLine}`
      : `${baseBody}\n\n${priceLine}\nÉcris sur WhatsApp en privé.`;

  const badgeText = params.format.templateId === 'ladbible-237' ? angleCopy.badge : params.format.badge;
  return {
    headline,
    footerTag,
    badgeText,
    primaryText,
    cta: 'Envoyer un message WhatsApp',
    tone: params.tone,
  };
}

function splitHeadlineForRedCircle(headline: string): { white: string; yellow: string } {
  const clean = headline.replace(/\[|\]/g, '').trim();
  const words = clean.split(/\s+/);
  const cut = Math.max(1, Math.min(3, Math.floor(words.length / 2)));
  return {
    white: words.slice(0, cut).join(' '),
    yellow: words.slice(cut).join(' ') || clean,
  };
}

function buildVariables(params: {
  templateId: string;
  plate: PlateCandidate;
  copy: VariantCopy;
  angle: (typeof DIVERSITY_ANGLES)[number];
  format: DiversityFormatDef;
  fadeBaked: boolean;
  funnelConfig: FunnelConfigMeta;
  isSafari: boolean;
}): Record<string, unknown> {
  const { templateId, plate, copy, angle, format, fadeBaked, funnelConfig, isSafari } = params;
  const headline = copy.headline;
  const plainHeadline = headline.replace(/\[|\]/g, '');
  const shortLine = copy.primaryText.split('\n')[0].slice(0, 120);
  const secondaryImage = isSafari ? plate.url : '/templates/assets/ladbible-237/inset-amber-cork.jpg';

  if (templateId === 'ladbible-237') {
    return {
      width: 1080,
      height: 1350,
      backgroundImage: plate.url,
      badgeText: copy.badgeText || format.badge,
      insetImage: isSafari ? '' : secondaryImage,
      showInset: !isSafari,
      headline,
      underlineColor: '#E50914',
      accentColor: '#E50914',
      footerTag: copy.footerTag,
      headlineCopy: plainHeadline,
      fadeBaked,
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
      fadeBaked,
    };
  }
  if (templateId === 'hd-breaking-news') {
    return {
      width: 1080,
      height: 1080,
      backgroundImage: plate.url,
      alertBadgeText: angle === 'warning' ? 'ALERTE 237' : 'ENQUETE 237',
      headline,
      subtitle: shortLine,
      sourceText: 'DOUALA · YAOUNDE',
      footerTag: copy.footerTag,
      fadeBaked,
    };
  }
  if (templateId === 'hd-red-circle') {
    const split = splitHeadlineForRedCircle(headline);
    return {
      width: 1080,
      height: 1080,
      subjectImage: plate.url,
      mysteryImage: secondaryImage,
      headlineWhite: split.white,
      headlineYellow: split.yellow,
      footerReassurance: isSafari ? 'LIVRAISON DISCRETE' : `${funnelConfig.priceLabel} · LIVRAISON DISCRETE`,
      fadeBaked,
    };
  }
  if (templateId === 'hd-native-alert') {
    return {
      width: 1080,
      height: 1080,
      backgroundImage: plate.url,
      senderName: 'Client Douala',
      timestamp: "Aujourd'hui 21:45",
      messageText: `${plainHeadline}. ${shortLine}`,
      calloutBadge: 'MESSAGE PRIVE',
      bottomNotice: `${copy.footerTag} · Discret`,
      footerTag: copy.footerTag,
      fadeBaked,
    };
  }
  if (templateId === '1-a') {
    const words = plainHeadline.split(/\s+/);
    return {
      width: 1080,
      height: 1080,
      headerLine1: words.slice(0, 3).join(' ') || plainHeadline,
      headerLine2: words.slice(3).join(' ') || 'DISCRET ET RAPIDE',
      subjectImage: plate.url,
      productImage: secondaryImage,
      priceBadgeText: isSafari ? funnelConfig.priceLabel.toUpperCase() : `PRIX ${funnelConfig.priceLabel}`,
      footerLine1: 'COMMANDE EN PRIVE SUR WHATSAPP',
      footerLine2: 'PAIEMENT A LA LIVRAISON',
      fadeBaked,
    };
  }
  if (templateId === '1-b') {
    const words = plainHeadline.split(/\s+/);
    return {
      width: 1080,
      height: 1080,
      topBackgroundImage: plate.url,
      productImage: secondaryImage,
      priceBadgeText: isSafari ? funnelConfig.priceLabel.toUpperCase() : `PRIX ${funnelConfig.priceLabel}`,
      title: words.slice(0, 3).join(' ') || plainHeadline,
      subtitle: words.slice(3).join(' ') || 'VOUS ME DIREZ MERCI',
      bodyParagraph: shortLine,
      footerText: 'DOUALA · YAOUNDE · DISCRET',
      fadeBaked,
    };
  }
  if (templateId === '3-a') {
    return {
      width: 1080,
      height: 1080,
      backgroundImage: plate.url,
      productImage: secondaryImage,
      headline: plainHeadline,
      badgeText: isSafari
        ? 'VOIR OFFRE'
        : funnelConfig.workflow === 'W68'
          ? '10.000F · 30 ML'
          : 'OFFRE 50.000F',
      fadeBaked,
    };
  }
  if (templateId === '3-b') {
    return {
      width: 1080,
      height: 1080,
      backgroundImage: plate.url,
      postAuthor: isSafari ? 'Safari Actu' : 'Quartier 237',
      postHandle: isSafari ? '@safari237' : '@cameroun237',
      postAvatar: '/templates/assets/avatar_profile.jpg',
      postContent: `${plainHeadline} - ${shortLine}`,
      postStats: '1.4k J’aime • 312 Commentaires',
      fadeBaked,
    };
  }
  if (templateId === '4-a') {
    return {
      width: 1080,
      height: 1080,
      headerTitle: plainHeadline.slice(0, 40),
      bodyImage: plate.url,
      flagBadgeUrl: '',
      footerSalary: isSafari ? 'INFOS : WHATSAPP' : `PRIX : ${funnelConfig.priceLabel}`,
      footerCommissions: 'LIVRAISON DISCRETE DOUALA / YAOUNDE',
      fadeBaked,
    };
  }
  if (templateId === '5-a') {
    return {
      width: 1080,
      height: 1080,
      backgroundColor: '#14532d',
      title: plainHeadline,
      subtitle: isSafari
        ? `(${funnelConfig.priceLabel} · WhatsApp)`
        : `(${funnelConfig.priceLabel} · WhatsApp privé)`,
      emoji: '👇',
      fadeBaked: false,
    };
  }
  // custom / dynamic templates
  return {
    width: 1080,
    height: 1080,
    canvasBgColor: '#0f172a',
    backgroundImage: plate.url,
    fadeBaked,
    layers: [
      {
        id: 'layer-bg',
        type: 'image',
        name: 'Background Plate',
        left: 0,
        top: 0,
        width: 1080,
        height: 1080,
        zIndex: 1,
        imageUrl: plate.url,
      },
      {
        id: 'layer-headline',
        type: 'text',
        name: 'Headline',
        left: 72,
        top: 760,
        width: 936,
        height: 180,
        zIndex: 10,
        text: plainHeadline,
        color: '#FFFFFF',
        textBackgroundColor: 'rgba(0,0,0,0.68)',
        fontSize: 54,
        fontWeight: 'bold',
        textAlign: 'center',
      },
      {
        id: 'layer-badge',
        type: 'text',
        name: 'Offer',
        left: 300,
        top: 960,
        width: 480,
        height: 64,
        zIndex: 12,
        text: `${funnelConfig.priceLabel.toUpperCase()} · WHATSAPP`,
        color: '#0f172a',
        textBackgroundColor: '#FFE500',
        fontSize: 24,
        fontWeight: 'bold',
        textAlign: 'center',
        borderRadius: 32,
      },
    ],
  };
}

function buildPrompt(params: {
  brand: string;
  conceptText: string;
  angle: (typeof DIVERSITY_ANGLES)[number];
  scene: (typeof DIVERSITY_SCENES)[number];
  persona: string;
  format: DiversityFormatDef;
}): string {
  const isSafari = /safari/i.test(params.brand);
  const angleCopy = isSafari ? SAFARI_ANGLE_COPY[params.angle] : ANGLE_COPY[params.angle];
  const brandLabel = isSafari ? 'Safari' : 'Sandha Oil 4X';
  const personaText = PERSONA_CONTEXT[params.persona] || PERSONA_CONTEXT.general;
  const conceptLine = params.conceptText.trim()
    ? ` Concept: ${params.conceptText.trim().replace(/\s+/g, ' ').slice(0, 140)}.`
    : '';
  return (
    `Photographie 4:5 non retouchée, style téléphone Android à Douala pour ${brandLabel}, ${personaText} dans ${SCENE_CONTEXT[params.scene]}, ` +
    `angle ${params.angle}: ${angleCopy.visual}.${conceptLine} ` +
    `Vertical 1080x1350, lumière naturelle, ZÉRO texte incrusté, ZÉRO logo, ZÉRO bouteille de marque, ZÉRO filigrane, ` +
    `zone basse libre pour titre. Format ${params.format.id}.`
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
    const persona = (isSafari ? (SAFARI_PERSONAS as readonly string[]) : (DIVERSITY_PERSONAS as readonly string[])).includes(variant.persona)
      ? variant.persona
      : isSafari
        ? 'general'
        : 'patriarche-cadre';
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

function orderByTaste<T>(
  items: readonly T[],
  keyFn: (item: T) => string,
  topKept: string[] = [],
  topKilled: string[] = []
): T[] {
  const keptRank = new Map(topKept.map((k, idx) => [k, idx]));
  const killedSet = new Set(topKilled);
  return [...items].sort((a, b) => {
    const ka = keyFn(a);
    const kb = keyFn(b);
    const sa = killedSet.has(ka) ? 2 : keptRank.has(ka) ? -10 + (keptRank.get(ka) || 0) : 0;
    const sb = killedSet.has(kb) ? 2 : keptRank.has(kb) ? -10 + (keptRank.get(kb) || 0) : 0;
    return sa - sb;
  });
}

function resolveEligibleFormats(input: GenerateInput): DiversityFormatDef[] {
  const dynamicCustom: DiversityFormatDef[] = (input.allowCustomTemplates || []).map((t) => ({
    id: `custom-${t.id}`,
    label: t.name || t.id,
    templateId: t.id,
    tag: 'custom',
    badge: 'CUSTOM',
    group: 'flyer-custom',
  }));
  const allFormats: DiversityFormatDef[] = [...DIVERSITY_FORMATS, ...dynamicCustom];

  let selected = allFormats;
  if (input.templateIds && input.templateIds.length > 0) {
    const wanted = new Set(input.templateIds);
    const filtered = allFormats.filter((f) => wanted.has(f.templateId));
    if (filtered.length > 0) selected = filtered;
  } else if (input.groups && input.groups.length > 0) {
    const wantedGroups = new Set(input.groups);
    const filtered = allFormats.filter((f) => wantedGroups.has(f.group));
    if (filtered.length > 0) selected = filtered;
  }

  return orderByTaste(
    selected,
    (f) => f.templateId,
    input.tasteSteering?.topKeptTemplates,
    input.tasteSteering?.topKilledTemplates
  );
}

/** Deterministic 0-token multi-template diversity batch generator with anti-sameness gate. */
export function generateBatch(input: GenerateInput): GenerateBatchResult {
  const brand = (input.brand || 'AZADI · Sandha Oil').trim() || 'AZADI · Sandha Oil';
  const isSafari = /safari/i.test(brand);
  const conceptText = typeof input.conceptText === 'string' ? input.conceptText : '';
  const requestedRaw = Number(input.count);
  const requested = Number.isFinite(requestedRaw)
    ? Math.max(1, Math.min(MAX_VARIANT_COUNT, Math.floor(requestedRaw)))
    : DEFAULT_VARIANT_COUNT;

  const eligibleFormats = resolveEligibleFormats(input);
  const orderedAngles = orderByTaste(
    DIVERSITY_ANGLES,
    (a) => a,
    input.tasteSteering?.topKeptAngles,
    input.tasteSteering?.topKilledAngles
  );

  const sceneMix = input.sceneMix || 'mixed';
  const eligibleScenes = isSafari
    ? DIVERSITY_SCENES.filter((s) => !WINNER_REMIX_SCENES.has(s))
    : sceneMix === 'winner-remix'
      ? DIVERSITY_SCENES.filter((s) => WINNER_REMIX_SCENES.has(s))
      : sceneMix === 'new-scene'
        ? DIVERSITY_SCENES.filter((s) => !WINNER_REMIX_SCENES.has(s))
        : [...DIVERSITY_SCENES];

  let platePool = (input.platePool && input.platePool.length > 0 ? input.platePool : defaultPlatePool(isSafari)).filter(
    (plate) => plate && plate.plateId && plate.url
  );
  const uniquePlates: PlateCandidate[] = [];
  const seenPlateIds = new Set<string>();
  for (const plate of platePool) {
    if (seenPlateIds.has(plate.plateId)) continue;
    seenPlateIds.add(plate.plateId);
    uniquePlates.push(plate);
  }
  platePool = uniquePlates;

  const maxPerTemplate =
    eligibleFormats.length > 0
      ? Math.max(MAX_VARIANTS_PER_TEMPLATE, Math.ceil(requested / eligibleFormats.length))
      : MAX_VARIANTS_PER_TEMPLATE;

  const seed = simpleHash(`${brand}|${conceptText}|${input.winnerPresetId || ''}`) % Math.max(1, eligibleFormats.length);
  const batchId = `batch-${simpleHash(`${brand}|${conceptText}|${requested}|${eligibleFormats.map((f) => f.templateId).join(',')}`).toString(36)}`;
  const templateCounts = new Map<string, number>();
  const genomes = new Set<string>();
  const plateUsed = new Set<string>();
  const variants: DiversityVariant[] = [];

  const priceTier = input.priceTier || 'mixed';
  const toneMode = input.toneMode || 'hybrid';
  const vocPool = isSafari ? [] : (input.vocHighlights || []).filter(Boolean);

  const maxCandidates = Math.max(256, requested * 24);
  const activePersonas = isSafari ? SAFARI_PERSONAS : AZADI_SUB_AVATARS;
  for (let i = 0; i < maxCandidates && variants.length < requested; i += 1) {
    const format = eligibleFormats[(i + seed) % eligibleFormats.length];
    const persona = activePersonas[(i + Math.floor(i / activePersonas.length) + seed) % activePersonas.length];
    const scene = eligibleScenes[(i + Math.floor(i / 6) + seed * 3) % eligibleScenes.length];
    const angle = orderedAngles[(i + Math.floor(i / eligibleFormats.length)) % orderedAngles.length];

    if ((templateCounts.get(format.templateId) || 0) >= maxPerTemplate) continue;

    // Pick next unused plate (or recycle cleanly only if fewer unique plates than requested)
    let plate = platePool[variants.length];
    if (!plate || plateUsed.has(plate.plateId)) {
      plate = platePool.find((p) => !plateUsed.has(p.plateId)) as PlateCandidate;
    }
    if (!plate) break;

    const genome = `${format.templateId}|${plate.plateId}|${persona}|${scene}|${angle}`;
    if (genomes.has(genome)) continue;

    genomes.add(genome);
    plateUsed.add(plate.plateId);
    templateCounts.set(format.templateId, (templateCounts.get(format.templateId) || 0) + 1);

    const tone: '2p-direct' | '3p-safe' =
      toneMode === 'direct-2p'
        ? '2p-direct'
        : toneMode === 'safe-3p'
          ? '3p-safe'
          : (variants.length % 2 === 0 ? '2p-direct' : '3p-safe');

    const funnelConfig: FunnelConfigMeta = isSafari
      ? { workflow: 'SAFARI', priceLabel: 'Voir offre' }
      : priceTier === '50.000F'
        ? { workflow: 'W25', priceLabel: '50.000F' }
        : priceTier === '10.000F'
          ? { workflow: 'W68', priceLabel: '10.000F / 30 ml' }
          : (variants.length % 2 === 0
              ? { workflow: 'W25', priceLabel: '50.000F' }
              : { workflow: 'W68', priceLabel: '10.000F / 30 ml' });

    const vocSnippet = vocPool.length > 0 ? vocPool[variants.length % vocPool.length] : undefined;
    const copy = buildCopy({ brand, conceptText, format, angle, tone, funnelConfig, vocSnippet });

    // Apply fadeBaked ONLY when plate is genuinely fade-baked (never darkening clean raw plates!)
    const fadeBaked = plate.status === 'fade-baked';

    const variables = buildVariables({
      templateId: format.templateId,
      plate,
      copy,
      angle,
      format,
      fadeBaked,
      funnelConfig,
      isSafari,
    });

    const renderedTextFields = [
      'headline',
      'headlineCopy',
      'headlineWhite',
      'headlineYellow',
      'title',
      'subtitle',
      'headerTitle',
      'headerLine1',
      'headerLine2',
      'bodyParagraph',
      'badgeText',
      'alertBadgeText',
      'priceBadgeText',
      'calloutBadge',
      'messageText',
      'senderName',
      'timestamp',
      'sourceText',
      'bottomNotice',
      'footerTag',
      'footerText',
      'footerLine1',
      'footerLine2',
      'footerReassurance',
      'footerSalary',
      'footerCommissions',
      'postAuthor',
      'postHandle',
      'postContent',
      'postStats',
      'backgroundImage',
      'subjectImage',
      'topBackgroundImage',
      'bodyImage',
      'insetImage',
      'productImage',
      'mysteryImage',
    ];
    const layerStrings = Array.isArray(variables.layers)
      ? variables.layers.flatMap((layer) => {
          if (!layer || typeof layer !== 'object') return [];
          const rec = layer as { text?: unknown; imageUrl?: unknown };
          return [
            typeof rec.text === 'string' ? rec.text : '',
            typeof rec.imageUrl === 'string' ? rec.imageUrl : '',
          ].filter(Boolean);
        })
      : [];
    const textToLint = [
      copy.headline,
      copy.footerTag,
      copy.primaryText,
      copy.cta,
      copy.badgeText || '',
      plate.url,
      plate.filename || '',
      ...renderedTextFields.map((field) => (typeof variables[field] === 'string' ? String(variables[field]) : '')),
      ...layerStrings,
    ].join('\n');

    const compliance = lintCompliance(textToLint, {
      brand,
      approvedPrices: input.approvedPrices,
      plateFlagged: Boolean(plate.flagged || plate.status === 'blocked'),
      plateReason: plate.flagReason,
    });

    const genome: VariantGenome = {
      avatar: persona,
      angle,
      templateId: format.templateId,
      plateId: plate.plateId,
      tone,
      funnel: funnelConfig.workflow,
    };

    const candidateForDiag = {
      id: `${batchId}-v${variants.length + 1}`,
      brand,
      templateId: format.templateId,
      avatar: persona,
      persona,
      angle,
      scene,
      plateId: plate.plateId,
      plateFilename: plate.filename,
      plateUrl: plate.url,
      fadeBaked,
      plateStatus: plate.status,
      plateFlagged: Boolean(plate.flagged || plate.status === 'blocked'),
      funnelConfig,
      variables,
      copy,
      genome,
      compliance,
    };

    const diagnostics = diagnoseAd(candidateForDiag as unknown as Record<string, unknown>, {
      brand,
      batchVariants: variants as unknown as Array<Record<string, unknown>>,
    });

    const dims = {
      width: Number(variables.width) || 1080,
      height: Number(variables.height) || (format.templateId === 'ladbible-237' ? 1350 : 1080),
    };

    const bundle: CohesiveVariantBundle = {
      visual: {
        templateId: format.templateId,
        plateId: plate.plateId,
        plateUrl: plate.url,
        fadeBaked,
        dimensions: dims,
      },
      onImage: {
        headline: copy.headline,
        badgeText: copy.badgeText,
        footerTag: copy.footerTag,
      },
      fbCopy: {
        primaryText: copy.primaryText,
        headline: copy.headline.replace(/\[|\]/g, ''),
        description: isSafari ? 'Informations sur WhatsApp.' : `${funnelConfig.priceLabel} · Livraison discrète`,
        cta: copy.cta,
        tone,
      },
      hiddenFunnel: {
        workflow: funnelConfig.workflow,
        priceLabel: funnelConfig.priceLabel,
      },
      diagnostics,
      genome,
    };

    const needsFreshImage = plate.status === 'fade-baked' || !plate.url || plate.plateId.startsWith('fallback');

    variants.push({
      id: `${batchId}-v${variants.length + 1}`,
      batchId,
      brand,
      templateId: format.templateId,
      presetId: input.winnerPresetId,
      name: isSafari
        ? `${format.label} · ${angle}`
        : `${format.label} · ${angle} · ${funnelConfig.workflow}`,
      label: `${format.label} (${angle})`,
      avatar: persona,
      angle,
      scene,
      persona,
      format: format.id,
      group: format.group,
      diversityTag: isSafari
        ? `${format.tag} · ${tone === '2p-direct' ? '2p' : '3p'}`
        : `${format.tag} · ${tone === '2p-direct' ? '2p' : '3p'} · ${funnelConfig.workflow}`,
      plateId: plate.plateId,
      plateFilename: plate.filename,
      plateUrl: plate.url,
      thumbUrl: plate.thumbUrl,
      fadeBaked,
      needsFreshImage,
      funnelConfig,
      variables,
      copy,
      compliance,
      genome,
      diagnostics,
      bundle,
      status: compliance.blocked || diagnostics.status === 'fail' ? 'Blocked' : 'Draft',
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
      formats: eligibleFormats.map((format) => format.templateId),
      personas: [...activePersonas],
      scenes: [...eligibleScenes],
      angles: [...orderedAngles],
      maxPerPlate: MAX_VARIANTS_PER_PLATE,
      maxPerTemplate,
    },
  };
}

/** Deterministic assertion helper used by tests and the generator self-check. */
export function verifyAntiSameness(
  variants: DiversityVariant[],
  options: { maxPerTemplate?: number } = {}
): string[] {
  const maxPerTemplate = options.maxPerTemplate ?? MAX_VARIANTS_PER_TEMPLATE;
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
    if (count > maxPerTemplate) {
      problems.push(`Template ${templateId} used ${count} times (max ${maxPerTemplate})`);
    }
  }
  return problems;
}
