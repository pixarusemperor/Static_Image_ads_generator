/**
 * Shared zero-dependency MCP catalog, server instructions, enriched template metadata,
 * launched-ad fallback metadata, and JSON-RPC 2.0 helpers.
 *
 * Single source of truth consumed by BOTH:
 *   - scripts/mcp-server.mjs (pure Node 22 stdio JSON-RPC server)
 *   - src/app/api/mcp/route.ts (authenticated HTTP JSON-RPC endpoint)
 *   - src/core/presets/launched-presets.ts & src/app/api/templates/route.ts
 *
 * Founder ruling A6: ALL agent instructions live here inside MCP `instructions`,
 * rich tool descriptions, and `get_software_capabilities` (no separate SKILL.md).
 */

export const MCP_PROTOCOL_VERSION = '2024-11-05';

export const MCP_SERVER_INFO = {
  name: 'superads-creative-engine',
  version: '4.0.0',
};

export const TRACKING_CODES = ['XC03T', 'XD45G', 'XCF34CV'];
export const TRACKING_CODE_REGEX = /(?<![A-Za-z0-9])(XC03T|XD45G|XCF34CV)(?![A-Za-z0-9])/gi;

/**
 * Generic AI-slop phrases rejected by the copywritingBrain diagnostic axis.
 */
export const SLOP_PHRASES = [
  'rituel discret',
  'bien-être',
  'bien-etre',
  'solution naturelle innovante',
  'sans promesse excessive',
  'découvrez une approche',
  'decouvrez une approche',
  'équilibre naturel',
  'equilibre naturel',
  'au cœur de votre quotidien',
  'au coeur de votre quotidien',
  'formule unique',
  'approche holistique',
  'sublimer votre quotidien',
  'révélez votre potentiel',
  'revelez votre potentiel',
  'harmonie intérieure',
  'harmonie interieure',
  'prenez soin de vous naturellement',
  'une nouvelle ère',
  'une nouvelle ere',
  // From brain-index.json copywritingRubric.bannedSlopPhrases
  'solution miracle',
  'secret choque les medecins',
  'puissance volcanique',
  'bande pendant 5 heures',
  'decouvrez notre produit incroyable',
  'offre exceptionnelle a ne pas manquer',
  "boostez votre virilite des aujourd'hui",
  'transformez votre vie des ce soir',
  '100% magique',
  'formule revolutionnaire',
];

/**
 * Rich structured metadata for ALL 12 built-in SuperAds templates + Studio starter templates.
 */
export const TEMPLATE_CATALOG_META = {
  'ladbible-237': {
    id: 'ladbible-237',
    name: 'LADbible 237: Tabloid News Card (4:5)',
    category: 'publisher',
    group: 'news-tabloid',
    dimensions: { width: 1080, height: 1350 },
    aspectRatio: '4:5',
    exactSlots: ['backgroundImage', 'badgeText', 'insetImage', 'showInset', 'headline', 'underlineColor', 'accentColor', 'footerTag'],
    idealFor: 'Cameroon newsfeed pattern-interrupt, myth-busting local stories, high-CTR scroll stops with circle inset proof/mystery prop.',
    maxHeadlineWords: 12,
    exampleAngle: 'myth-bust-bitter-cola',
  },
  '2-a': {
    id: '2-a',
    name: '2-A: Publisher Content Card',
    category: 'publisher',
    group: 'news-tabloid',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['backgroundImage', 'logoUrl', 'logoPosition', 'hasAvatar', 'avatarUrl', 'headline', 'highlightColor', 'footerTag'],
    idealFor: 'Editorial exposé, calm authority news card, veteran/patriarch storytelling with subtle dark bottom gradient.',
    maxHeadlineWords: 12,
    exampleAngle: 'decorrelation-age-hypertension',
  },
  'hd-breaking-news': {
    id: 'hd-breaking-news',
    name: 'HD-2: Tabloid Breaking News Card',
    category: 'publisher',
    group: 'news-tabloid',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['backgroundImage', 'alertBadgeText', 'headline', 'subtitle', 'sourceText', 'footerTag'],
    idealFor: 'Urgent warning/stop-doing-this myth-busting hooks (Guinness, bitter cola, écorces) with lower-third news ticker.',
    maxHeadlineWords: 10,
    exampleAngle: 'double-stop-bitter-cola-warning',
  },
  '3-a': {
    id: '3-a',
    name: '3-A: Native Social Ad (Promo)',
    category: 'social',
    group: 'native-social',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['backgroundImage', 'productImage', 'headline', 'badgeText'],
    idealFor: 'Direct offer cards (e.g. W68 10.000F / 30 ml trial bottle) with clear price capsule and circular product accent.',
    maxHeadlineWords: 10,
    exampleAngle: 'direct-offer-10k-30ml',
  },
  '3-b': {
    id: '3-b',
    name: '3-B: Native Social (Post Card)',
    category: 'social',
    group: 'native-social',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['backgroundImage', 'postAuthor', 'postHandle', 'postAvatar', 'postContent', 'postStats'],
    idealFor: 'Authentic testimonial / neighborhood voice / social-proof quote cards blending natively into Facebook feeds.',
    maxHeadlineWords: 12,
    exampleAngle: 'peer-testimony-douala',
  },
  'hd-native-alert': {
    id: 'hd-native-alert',
    name: 'HD-3: Native SMS / Notification Overlay',
    category: 'social',
    group: 'native-social',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['backgroundImage', 'senderName', 'timestamp', 'messageText', 'calloutBadge', 'bottomNotice', 'footerTag'],
    idealFor: 'WhatsApp/SMS private message realism, discreet inquiry framing, hotel/meublé late-night curiosity hooks.',
    maxHeadlineWords: 12,
    exampleAngle: 'private-whatsapp-confession',
  },
  '1-a': {
    id: '1-a',
    name: '1-A: Niche Product (Default)',
    category: 'direct-response',
    group: 'product-offer',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['headerLine1', 'headerLine2', 'subjectImage', 'productImage', 'priceBadgeText', 'footerLine1', 'footerLine2'],
    idealFor: 'Classic direct-response COD offer with dual header banners, subject empathy portrait, product mockup, and price pill.',
    maxHeadlineWords: 10,
    exampleAngle: 'cod-offer-protocol-50k',
  },
  '1-b': {
    id: '1-b',
    name: '1-B: Niche Product (Split)',
    category: 'direct-response',
    group: 'product-offer',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['topBackgroundImage', 'productImage', 'priceBadgeText', 'title', 'subtitle', 'bodyParagraph', 'footerText'],
    idealFor: 'Split hero photo + short direct explanation + clear W25 50.000F or W68 10.000F offer anchor.',
    maxHeadlineWords: 8,
    exampleAngle: 'root-cause-mechanism-split',
  },
  'hd-red-circle': {
    id: 'hd-red-circle',
    name: 'HD-1: Red Circle & Jitter Arrow',
    category: 'direct-response',
    group: 'high-dopamine',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['subjectImage', 'mysteryImage', 'headlineWhite', 'headlineYellow', 'footerReassurance'],
    idealFor: 'High-dopamine pattern interrupt highlighting a mystery object/detail (unmarked amber vial, bitter cola, BP cuff).',
    maxHeadlineWords: 9,
    exampleAngle: 'mystery-object-interrupt',
  },
  '5-a': {
    id: '5-a',
    name: '5-A: Typographic Flyer',
    category: 'typographic',
    group: 'high-dopamine',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['backgroundColor', 'title', 'subtitle', 'emoji'],
    idealFor: 'Ultra-fast text-only callouts when fresh photos are queued; bold contrast for price/city/delivery notices.',
    maxHeadlineWords: 10,
    exampleAngle: 'plain-truth-callout',
  },
  '4-a': {
    id: '4-a',
    name: '4-A: Recruitment Flyer',
    category: 'recruitment',
    group: 'flyer-custom',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['headerTitle', 'bodyImage', 'flagBadgeUrl', 'footerSalary', 'footerCommissions'],
    idealFor: 'Poster-style black header + full photo + bottom offer/reassurance bars repurposed for stark Cameroonian callouts.',
    maxHeadlineWords: 8,
    exampleAngle: 'poster-warning-notice',
  },
  custom: {
    id: 'custom',
    name: 'Blank Visual Canvas',
    category: 'custom',
    group: 'flyer-custom',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['canvasBgColor', 'backgroundImage', 'layers'],
    idealFor: 'Freeform multi-layer compositions imported from Studio designs or custom JSON layer stacks.',
    maxHeadlineWords: 12,
    exampleAngle: 'custom-composition',
  },
  'quote-card': {
    id: 'quote-card',
    name: 'Studio Quote Card',
    category: 'social',
    group: 'studio',
    dimensions: { width: 1080, height: 1080 },
    aspectRatio: '1:1',
    exactSlots: ['quote', 'author', 'backgroundColor'],
    idealFor: 'Minimalist founder/customer quote card inside Studio starter templates (neutral, brand-agnostic).',
    maxHeadlineWords: 16,
    exampleAngle: 'social-proof-quote',
  },
};

export const BUILTIN_TEMPLATE_IDS = [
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

/**
 * Fallback-safe definitions for ALL 7 launched Sandha Oil ads mapped across
 * diverse SuperAds templates (NOT just ladbible-237).
 * Strictly isolated to AZADI (Q49: never returned for Safari).
 */
export const LAUNCHED_AD_FALLBACKS = [
  {
    id: 'post_01_original',
    postNumber: 1,
    templateId: 'hd-red-circle',
    label: 'Post 01 — Original (Bitter Cola myth)',
    hookAngle: 'myth-bust-bitter-cola-original',
    avatar: 'patriarche_cadre',
    priceXaf: 50000,
    volumeMl: null,
    funnelType: 'consultative',
    headline: 'ARRETE LE [BITTER COLA]',
    subtitle: 'Ce mélange calme un soir, jamais le vrai blocage.',
    dockerImage: 'launched/huile-sandha-oil.png_105__64ca22b4.jpg',
    fallbackVisual: '/templates/assets/subject_couple.png',
    copy: "Tu prends encore le bitter cola avant de rentrer à la maison ? On t'a vendu une habitude qui ne règle pas le fond du problème.\n\nDécouvre l'huile indienne traditionnelle à Douala et Yaoundé. Paiement à la livraison en toute discrétion.",
    winner: false,
  },
  {
    id: 'post_02_variant_2',
    postNumber: 2,
    templateId: 'ladbible-237',
    label: 'Post 02 — Variant 2 (Baseline Winner Volume)',
    hookAngle: 'myth-bust-bitter-cola-baseline',
    avatar: 'veteran_hypertendu_diabetique',
    priceXaf: 50000,
    volumeMl: null,
    funnelType: 'consultative',
    headline: 'TON BANGALA [NE TRAVAILLE PLUS] ?',
    subtitle: 'Bitter cola et écorces ne suffisent plus après 40 ans.',
    dockerImage: 'launched/An_2awbh-zZ0yY_C-ng50aJA0OzIcW97b-U8mMQth2y46giIH9Lve4OavZ1u__c36dfeb6.jpg',
    fallbackVisual: '/templates/assets/708926461_1395192449309305_8374726598657871924_n.jpg',
    copy: "Le bitter cola et les écorces calment juste un soir. Quand ton bangala refuse de rester debout, ce n'est pas le sport qui change le fond.\n\nProtocole complet 50.000F · Livraison discrète Douala & Yaoundé.",
    winner: true,
  },
  {
    id: 'post_03_guinness_4_ai_copy',
    postNumber: 3,
    templateId: 'hd-breaking-news',
    label: 'Post 03 — Petite Guinness + Bitter Cola',
    hookAngle: 'myth-bust-guinness-bitter-cola',
    avatar: 'actif_urbain_meubles',
    priceXaf: 50000,
    volumeMl: null,
    funnelType: 'consultative',
    headline: 'GUINNESS + BITTER COLA : [PIÈGE]',
    subtitle: 'Pourquoi ce rituel du maquis te lâche au mauvais moment.',
    dockerImage: 'launched/The-dur-roi-lion-6-.png_105__604cc274.jpg',
    fallbackVisual: '/templates/assets/683603373_1370815381747012_6689720620668515890_n.jpg',
    copy: "Petite Guinness + bitter cola au maquis avant de partir ? Ça fatigue le cœur sans régler la vraie panne.\n\nÉcris en privé sur WhatsApp pour comprendre le protocole complet à 50.000F.",
    winner: true,
  },
  {
    id: 'post_04_4_ai',
    postNumber: 4,
    templateId: '2-a',
    label: 'Post 04 — 4 AI (Ecorces / 5 Millions)',
    hookAngle: 'myth-bust-ecorces-5m',
    avatar: 'patriarche_cadre',
    priceXaf: 50000,
    volumeMl: null,
    funnelType: 'consultative',
    headline: 'CES [ÉCORCES] NE CHANGENT RIEN',
    subtitle: 'Des millions dépensés en mélanges sans résultat durable.',
    dockerImage: 'launched/The-dur-roi-lion-4-.png_105__3967dde5.jpg',
    fallbackVisual: '/templates/assets/690932544_2044657062928419_3510044298782481584_n.jpg',
    copy: "Des bouteilles d'écorces partout au quartier et toujours le même silence à la maison. Mieux vaut comprendre comment s'applique ce flacon discret.\n\nProtocole complet 50.000F · Douala / Yaoundé.",
    winner: false,
  },
  {
    id: 'post_05_4_ai_copy_2',
    postNumber: 5,
    templateId: 'hd-breaking-news',
    label: 'Post 05 — 4 AI Copy 2 (ARRETEZ Bitter Cola)',
    hookAngle: 'double-stop-bitter-cola-winner',
    avatar: 'veteran_hypertendu_diabetique',
    priceXaf: 50000,
    volumeMl: null,
    funnelType: 'consultative',
    headline: 'ARRÊTEZ LE [BITTER COLA] CE SOIR',
    subtitle: 'Le double stop qui a converti le plus à Douala.',
    dockerImage: 'launched/The-dur-roi-lion-7-.png_105__7105295d.jpg',
    fallbackVisual: '/templates/assets/454764568_519708763960530_6790632999777670255_n.jpg',
    copy: "Arrêtez de mâcher le bitter cola en espérant un miracle. Ceux qui commandent aujourd'hui veulent du concret, discret et payé à la livraison.\n\nÉcris sur WhatsApp pour vérifier si tu es concerné.",
    winner: true,
  },
  {
    id: 'post_06_direct_10k',
    postNumber: 6,
    templateId: '3-a',
    label: 'Post 06 — Direct 10.000F / 30 ml (Dechirer le pantalon)',
    hookAngle: 'direct-offer-dechirer-pantalon-10k',
    avatar: 'actif_urbain_meubles',
    priceXaf: 10000,
    volumeMl: 30,
    funnelType: 'direct',
    headline: 'HUILE DE PUISSANCE · 30 ML',
    subtitle: 'Format test direct à 10.000F · livraison discrète.',
    dockerImage: 'launched/SandhaoilXCF3 (1).png',
    fallbackVisual: '/templates/assets/557628331_1455951115685173_1991965658951438256_n.jpg',
    copy: "Format 30 ml disponible immédiatement à 10.000F pour tester sans te ruiner.\n\nLivraison main à main à Douala et Yaoundé. Paiement à la livraison.",
    winner: true,
  },
  {
    id: 'campaign_variant_3',
    postNumber: null,
    templateId: 'ladbible-237',
    label: 'Campaign Variant 3 (Low-spend test)',
    hookAngle: 'myth-bust-bitter-cola-variant-3',
    avatar: 'patriarche_cadre',
    priceXaf: 50000,
    volumeMl: null,
    funnelType: 'consultative',
    headline: 'BITTER COLA : [COUP DE MOU] GARANTI ?',
    subtitle: 'Test basse dépense · angle myth-bust direct.',
    dockerImage: 'launched/1.jpeg_105__6589e886.jpg',
    fallbackVisual: '/templates/assets/subject_couple.png',
    copy: "Encore une soirée où le bitter cola n'a pas tenu ses promesses ? Passe en privé sur WhatsApp pour poser tes questions sans tabou.\n\nProtocole complet 50.000F.",
    winner: false,
  },
];

/**
 * Self-documenting MCP Server Instructions (Founder ruling A6: NO separate SKILL.md!).
 */
export const MCP_SERVER_INSTRUCTIONS = `
# SuperAds Creative Engine MCP (v4.0) — Operator Guide

You are connected to the SuperAds Creative Engine for AZADI (Sandha Oil 4X, Cameroon/CEMAC) and Safari (strictly isolated).

## Non-Negotiable Compliance Rules
1. **Q49 Strict Brand Isolation**: AZADI (Sandha Oil, bangala, bitter cola, huile indienne, W25/W68) and Safari are STRICTLY separate entities. NEVER mix copy, assets, launched ads, VoC, avatars, or plates between them.
2. **Zero Tracking Codes in Creatives**: NEVER place tracking codes (\`XC03T\`, \`XD45G\`, \`XCF34CV\`) inside ad copy, headlines, descriptions, or images. They belong ONLY in \`hiddenFunnel\` metadata.
3. **Q39/Q48 Founder Gate**: Medical/cure claims, aggressive claims, unapproved prices, and em-dashes are surfaced as **non-blocking amber warnings** for founder review. Only Q49 cross-brand leaks and tracking-code leaks hard-block.
4. **Founder Taste First**: Reject generic AI filler ("rituel discret", "bien-être", "solution naturelle innovante", "sans promesse excessive"). Write punchy, short Cameroonian French paragraphs anchored in real VoC pain.

## Workflow Order (Always Follow)
1. Call \`get_software_capabilities\` first to inspect all 12 built-in templates + Studio templates, exact slots, dimensions, launched ads, and rules.
2. Call \`get_sandha_brain\` (for AZADI only!) to load Tier 1/2/3 truth priority: \`brain-index.json\`, \`voc-digest.json\`, \`launched-ads.json\` (Posts 1–6 + campaign_variant_3), and \`taste.jsonl\` (top-5 kept / top-5 killed).
3. Respect the **4-Axis Meta Andromeda Diversity Genome** per batch:
   - **3 Sub-Avatars**: \`patriarche_cadre\` (Patriarche / Cadre), \`veteran_hypertendu_diabetique\` (Vétéran Hypertendu / Diabétique), \`actif_urbain_meubles\` (Actif des Meublés).
   - **6 Purple Ocean Angles** (\`secret\`, \`warning\`, \`testimony\`, \`curiosity\`, \`decorrelation\`, \`direct-offer\`; mapped to \`ANGLE_1\`..\`ANGLE_6\` in \`brain-index.json\`) × hybrid 2nd-person direct & 3rd-person safe tones × W25 \`50.000F\` & W68 \`10.000F / 30 ml\`.
   - **All 12 Built-in Templates**: cap \`<=2\` variants per template per 10-ad batch.
   - **Unique Plates**: cap \`<=1\` variant per plate per 10-ad batch.
4. Build every ad as a **Cohesive Bundle**: \`{ visual, onImage, fbCopy, hiddenFunnel, diagnostics, genome }\`.
5. Run \`diagnose_ad\` on every candidate before delivery. Fix every \`fail\` (hardBlock) and address \`warn\` items across all 5 axes:
   - \`cohesion\`: photo/scene + avatar + headline tell one story (never pair a meublé photo with a hypertension headline, or BP cuff with bitter cola).
   - \`copywritingBrain\`: ED-filter specificity, grounded Tier 1 cue/quote/angle, short punchy rhythm, zero AI slop.
   - \`visualLegibility\`: <=12 words on image, French glyph safety (no emoji/tofu like ✓), dark scrim on \`fade-baked\` plates, zero em-dash (—).
   - \`assetHygiene\`: clean/fresh vs baked-text fade, no watermark/branded-bottle/nudity/other-brand, no duplicate plate in batch.
   - \`antiSameness\`: unique \`(avatar, angle, templateId, plateId, tone, funnel)\` genome against Posts 1–6 & rest of batch.
6. **Two-Path AGY Image Generation Loop**:
   - Call \`get_image_prompt_queue\` to fetch pending raw 4:5 scene prompts returned by \`generate_diverse_variants\`.
   - Generate clean raw photos via AGY \`image-generator\` (ZERO embedded text, ZERO branded bottles, Android phone realism, Douala/Yaoundé setting).
   - Call \`upload_plate\` with \`{ filename, base64, mimeType, brand, tags, angle, scene, avatar, fulfillQueueId }\` to save into \`fresh_agy/\`, update \`hub/manifest.json\`, and mark the queue item \`fulfilled\`.
7. Call \`record_review\` for founder triage (\`approved\` / \`revise\` / \`rejected\` / \`pending\`) and \`export_approved_batch\` for handoff.

## Templates Overview (12 Built-in + Studio)
- **News / Tabloid**: \`ladbible-237\` (4:5 1080x1350), \`2-a\` (1:1), \`hd-breaking-news\` (1:1)
- **Native Social**: \`3-a\` (1:1 promo), \`3-b\` (1:1 post card), \`hd-native-alert\` (1:1 SMS bubble)
- **Product / Offer**: \`1-a\` (1:1 dual banner), \`1-b\` (1:1 split copy)
- **High-Dopamine**: \`hd-red-circle\` (1:1 red circle interrupt), \`5-a\` (1:1 typographic flyer)
- **Flyer / Custom**: \`4-a\` (1:1 poster), \`custom\` (1:1 freeform layers)
- **Studio Starter**: \`quote-card\` (1:1 neutral quote card)

## 7 Launched Ads (AZADI Only, Editable Presets)
1. \`post_01_original\` → \`hd-red-circle\` (Bitter Cola myth)
2. \`post_02_variant_2\` → \`ladbible-237\` (Baseline Winner Volume)
3. \`post_03_guinness_4_ai_copy\` → \`hd-breaking-news\` (Petite Guinness + Bitter Cola)
4. \`post_04_4_ai\` → \`2-a\` (Ecorces / 5 Millions)
5. \`post_05_4_ai_copy_2\` → \`hd-breaking-news\` (ARRÊTEZ Bitter Cola)
6. \`post_06_direct_10k\` → \`3-a\` (Direct 10.000F / 30 ml)
7. \`campaign_variant_3\` → \`ladbible-237\` (Low-spend myth-bust test)
`.trim();

/**
 * Full 26-tool MCP registry (21 existing + 5 new).
 */
export const MCP_TOOLS = [
  {
    name: 'get_software_capabilities',
    description: 'Call FIRST. Returns full SuperAds capabilities: all 12 built-in templates + Studio templates with exactSlots, dimensions, idealFor, maxHeadlineWords, exampleAngle, all 7 launched-ad preset mappings, compliance rules (Q49, Q39/Q48, tracking-code ban), 4-axis diversity genome rules, 5-axis diagnostic axes, and the AGY image-generator -> upload_plate workflow.',
    inputSchema: {
      type: 'object',
      properties: {
        brand: { type: 'string', description: 'Optional brand filter (e.g. "AZADI" or "Safari"). Safari hides AZADI launched ads per Q49.' },
      },
    },
  },
  {
    name: 'get_sandha_brain',
    description: 'Loads Tier 1/2/3 Sandha Oil brain context from context_hub (brain-index.json when present, voc-digest.json, launched-ads.json, taste.jsonl top-5 kept/killed). Strictly blocked/empty for Safari per Q49.',
    inputSchema: {
      type: 'object',
      properties: {
        brand: { type: 'string', default: 'AZADI', description: 'Brand workspace ("AZADI" or "Safari").' },
        tier: { type: 'string', enum: ['all', '1', '2', '3'], default: 'all', description: 'Optional priority tier filter.' },
        query: { type: 'string', description: 'Optional keyword filter across cues, quotes, objections, and launched ads.' },
      },
    },
  },
  {
    name: 'diagnose_ad',
    description: 'Runs the 5-axis diagnostic & "why it fails" engine on an ad variant or cohesive bundle: cohesion, copywritingBrain (rejects AI slop), visualLegibility (<=12 words, French glyph safety, fade-baked scrim, zero em-dash), assetHygiene, and antiSameness. Returns overallScore (0..100), status (pass|warn|fail), axes, warnings, hardBlocks, and concrete fixes. Q39/Q48 are non-blocking amber warnings; Q49 leaks & tracking codes hard-block.',
    inputSchema: {
      type: 'object',
      properties: {
        variant: { type: 'object', description: 'Ad variant or cohesive bundle object ({ brand, templateId, avatar, angle, scene, plateId, fadeBaked, funnelConfig, copy, variables, bundle }).' },
        context: { type: 'object', description: 'Optional batch context ({ batchVariants, launchedAds, brainCues, approvedPrices }).' },
      },
      required: ['variant'],
    },
  },
  {
    name: 'upload_plate',
    description: 'Uploads a fresh generated raw plate (JPEG/PNG/WebP, <=6 MB) to SANDHA_PLATE_DIR/fresh_agy/ (fallback getStateDir()/uploads/), updates hub/manifest.json atomically without losing existing entries, enforces Q49 brand check, and marks fulfillQueueId as fulfilled in image-prompt-queue.json if provided.',
    inputSchema: {
      type: 'object',
      properties: {
        filename: { type: 'string', description: 'Safe filename ending in .jpg, .jpeg, .png, or .webp.' },
        base64: { type: 'string', description: 'Raw base64 or data URL of the image (<=6 MB).' },
        mimeType: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp'], description: 'Image MIME type.' },
        brand: { type: 'string', default: 'AZADI', description: 'Brand workspace (Q49 isolated).' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Optional asset tags.' },
        angle: { type: 'string', description: 'Target creative angle.' },
        scene: { type: 'string', description: 'Scene identifier (e.g. maquis-guinness-cola, bedroom, boutique).' },
        avatar: { type: 'string', description: 'Target sub-avatar (patriarche_cadre|veteran_hypertendu_diabetique|actif_urbain_meubles).' },
        fulfillQueueId: { type: 'string', description: 'Optional image-prompt-queue entry ID to mark fulfilled.' },
        endpoint: { type: 'string', description: 'Optional custom SuperAds API endpoint URL.' },
      },
      required: ['filename', 'base64', 'mimeType'],
    },
  },
  {
    name: 'get_image_prompt_queue',
    description: 'Reads queued raw 4:5 scene prompts generated for unfilled ad scenes (persisted in getStateDir()/designs/image-prompt-queue.json). Use these prompts with AGY image-generator, then call upload_plate with fulfillQueueId.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['all', 'pending', 'fulfilled'], default: 'pending' },
        brand: { type: 'string', description: 'Optional brand filter (Q49).' },
        endpoint: { type: 'string', description: 'Optional custom SuperAds API endpoint URL.' },
      },
    },
  },
  {
    name: 'list_templates',
    description: 'Returns all available SuperAds templates (12 built-in + Studio starter + dynamic) with exactSlots, dimensions, idealFor, maxHeadlineWords, exampleAngle, group, mandatory elements, and editable fields.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'Optional category filter (direct-response, publisher, social, recruitment, typographic, custom, all).' },
      },
    },
  },
  {
    name: 'get_template_details',
    description: 'Returns the complete contract and enriched slot metadata (exactSlots, dimensions, idealFor, maxHeadlineWords, exampleAngle, group) for any template ID.',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string', description: 'Template identifier (e.g. "1-a", "hd-red-circle", "hd-breaking-news", "ladbible-237", "quote-card").' },
      },
      required: ['templateId'],
    },
  },
  {
    name: 'validate_template_payload',
    description: 'Validates an ad creative payload against its dynamic template contract before rendering, flagging missing mandatory fields, spatial composition rules, and character overflow warnings.',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string', description: 'Target template ID.' },
        variables: { type: 'object', description: 'Key-value dictionary of variables to validate.' },
      },
      required: ['templateId', 'variables'],
    },
  },
  {
    name: 'validate_ad_copy',
    description: 'Audits headline length, pricing formatting, urgency triggers, and trust points against direct-response best practices and Sabri Suby formulas.',
    inputSchema: {
      type: 'object',
      properties: {
        brand: { type: 'string', default: 'AZADI', description: 'Brand workspace ("AZADI" or "Safari", Q49 isolated).' },
        headline: { type: 'string', description: 'Primary hook or headline.' },
        subtitle: { type: 'string', description: 'Secondary explanation.' },
        priceBadge: { type: 'string', description: 'Offer / price text.' },
        body: { type: 'string', description: 'Body text.' },
        cta: { type: 'string', description: 'Call to action banner.' },
      },
    },
  },
  {
    name: 'render_ad',
    description: 'Compiles and renders a static ad to Base64 PNG preview, local file path, or Cloudflare R2 CDN URL. Supports all 12 built-in templates including ladbible-237 and optional Sandha presetId.',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string', description: 'Template ID to render. Optional when presetId is provided.' },
        presetId: { type: 'string', description: 'Optional Sandha preset ID (e.g. "sandha-237-01" or launched ad ID).' },
        brand: { type: 'string', description: 'Optional brand workspace ("AZADI" or "Safari", Q49 enforced for Sandha/launched presets).' },
        variables: { type: 'object', description: 'Key-value object containing template text/image variables.' },
        uploadToR2: { type: 'boolean', default: false },
        outputPath: { type: 'string', description: 'Optional local file path to save rendered PNG.' },
        endpoint: { type: 'string', description: 'Optional custom assembly API endpoint URL.' },
      },
      required: [],
    },
  },
  {
    name: 'batch_render_campaign',
    description: 'Executes high-volume multivariate batch rendering of static ad creatives for A/B testing across angles, hooks, and templates.',
    inputSchema: {
      type: 'object',
      properties: {
        manifest: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              templateId: { type: 'string' },
              presetId: { type: 'string' },
              brand: { type: 'string' },
              variables: { type: 'object' },
              outputName: { type: 'string' },
              uploadToR2: { type: 'boolean' },
            },
          },
        },
        brand: { type: 'string', description: 'Optional default brand workspace ("AZADI" or "Safari", Q49 enforced).' },
        outputDir: { type: 'string', default: './output' },
        endpoint: { type: 'string' },
      },
      required: ['manifest'],
    },
  },
  {
    name: 'extract_template_contract',
    description: 'Dynamically extracts a formal ad contract from an uploaded image or raw layout AST on the fly using 3-Sigma Glyph Capacity bounds.',
    inputSchema: {
      type: 'object',
      properties: {
        sourceAst: { type: 'object' },
        imageUrl: { type: 'string' },
        templateId: { type: 'string' },
      },
    },
  },
  {
    name: 'create_template_from_image',
    description: 'Reverse-engineers an ad image into discrete visual layers, computes 3-sigma contracts, stores it, and returns the new template ready for headless rendering.',
    inputSchema: {
      type: 'object',
      properties: {
        image: { type: 'string', description: 'Base64 data URL or raw base64 string of the target ad.' },
        name: { type: 'string' },
        category: { type: 'string' },
      },
      required: ['image'],
    },
  },
  {
    name: 'orchestrate_campaign_creatives',
    description: 'Autonomous agent orchestration pipeline generating direct-response feed copy, post-click scent bridges, adapted template variables, rendered PNGs, and persisted records.',
    inputSchema: {
      type: 'object',
      properties: {
        campaignName: { type: 'string' },
        product: { type: 'object', required: ['name', 'category'] },
        avatar: { type: 'object' },
        targetTemplates: { type: 'array', items: { type: 'string' } },
        assets: { type: 'object' },
        channel: { type: 'string', default: 'meta' },
        uploadToR2: { type: 'boolean', default: true },
        endpoint: { type: 'string' },
      },
      required: ['campaignName', 'product', 'targetTemplates'],
    },
  },
  {
    name: 'get_mystery_object_recommendation',
    description: 'Looks up the product category/intangible service and returns tangible mystery props from the Niche-to-Mystery-Object matrix.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string' },
      },
      required: ['category'],
    },
  },
  {
    name: 'adapt_copy_to_template',
    description: 'Adapts raw copy strings to template spatial contracts, enforcing character limits, word limits, and casing rules.',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string' },
        rawContent: { type: 'object' },
        endpoint: { type: 'string' },
      },
      required: ['templateId', 'rawContent'],
    },
  },
  {
    name: 'create_canvas_design',
    description: 'Creates a new persistent OpenDesign multi-page canvas design project with optional cohesive ad bundle metadata.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        width: { type: 'number', default: 1080 },
        height: { type: 'number', default: 1080 },
        canvas_json: { type: 'string' },
        bundle: { type: 'object', description: 'Optional cohesive bundle ({ visual, onImage, fbCopy, hiddenFunnel, diagnostics, genome }).' },
        endpoint: { type: 'string' },
      },
      required: ['name'],
    },
  },
  {
    name: 'export_canvas_as_template',
    description: 'Converts a Fabric.js canvas JSON or saved studio design into a registered SuperAds dynamic template.',
    inputSchema: {
      type: 'object',
      properties: {
        templateName: { type: 'string' },
        designId: { type: 'string' },
        canvasJson: { type: 'string' },
        category: { type: 'string', default: 'direct-response' },
        width: { type: 'number', default: 1080 },
        height: { type: 'number', default: 1080 },
        endpoint: { type: 'string' },
      },
      required: ['templateName'],
    },
  },
  {
    name: 'list_studio_designs',
    description: 'Returns all persistent OpenDesign studio designs saved on disk or database (metadata-only by default).',
    inputSchema: {
      type: 'object',
      properties: {
        full: { type: 'boolean', default: false },
        endpoint: { type: 'string' },
      },
    },
  },
  {
    name: 'list_launched_ads',
    description: 'Lists all 7 historical launched Sandha Oil Facebook ads (Posts 1-6 + campaign_variant_3) with visuals, copy, Meta metrics, editable template mappings, and hidden funnel metadata. Empty for Safari (Q49).',
    inputSchema: {
      type: 'object',
      properties: {
        brand: { type: 'string', default: 'AZADI' },
        endpoint: { type: 'string' },
      },
    },
  },
  {
    name: 'iterate_launched_ad',
    description: 'Generates new diverse variants inspired by a specific launched ad (by id or postNumber) across all 12 built-in templates, 3 sub-avatars, and 6 Purple Ocean angles.',
    inputSchema: {
      type: 'object',
      properties: {
        adId: { type: 'string', description: 'Launched ad id (e.g. post_01_original, post_05_4_ai_copy_2, post_06_direct_10k, campaign_variant_3).' },
        count: { type: 'number', default: 10 },
        groups: { type: 'array', items: { type: 'string' } },
        templateIds: { type: 'array', items: { type: 'string' } },
        endpoint: { type: 'string' },
      },
      required: ['adId'],
    },
  },
  {
    name: 'list_raw_plates',
    description: 'Lists classified plates from SuperAds / context_hub manifest (fresh-agy, clean-plate, launched-ad, baked-render). Hides flagged/other-brand by default.',
    inputSchema: {
      type: 'object',
      properties: {
        classification: { type: 'string' },
        includeFlagged: { type: 'boolean', default: false },
        brand: { type: 'string', default: 'AZADI' },
        limit: { type: 'number', default: 50 },
        endpoint: { type: 'string' },
      },
    },
  },
  {
    name: 'search_sandha_context',
    description: 'Searches Sandha Oil VoC digest (adSafeHooks, objections, FAQ pairs, customerLanguage, topCities) from context_hub/voc-digest.json.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        limit: { type: 'number', default: 15 },
      },
      required: ['query'],
    },
  },
  {
    name: 'generate_diverse_variants',
    description: 'Generates a diverse multi-template batch of ad variants across 3 sub-avatars x 6 Purple Ocean angles x 12 built-in templates (<=2/template, <=1/plate) with attached diagnostics, genome, cohesive bundle, and pendingImagePrompts.',
    inputSchema: {
      type: 'object',
      properties: {
        brand: { type: 'string', default: 'AZADI · Sandha Oil' },
        conceptText: { type: 'string' },
        count: { type: 'number', default: 10 },
        templateIds: { type: 'array', items: { type: 'string' } },
        groups: { type: 'array', items: { type: 'string' } },
        priceTier: { type: 'string', enum: ['mixed', '50.000F', '10.000F'], default: 'mixed' },
        toneMode: { type: 'string', enum: ['hybrid', 'direct-2p', 'safe-3p'], default: 'hybrid' },
        sceneMix: { type: 'string', enum: ['mixed', 'winner-remix', 'new-scene'], default: 'mixed' },
        endpoint: { type: 'string' },
      },
      required: ['conceptText'],
    },
  },
  {
    name: 'record_review',
    description: 'Persists a founder triage review decision (approved, revise, rejected, pending) and optional note.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        status: { type: 'string', enum: ['approved', 'revise', 'rejected', 'pending'] },
        note: { type: 'string', default: '' },
        brand: { type: 'string', default: 'AZADI' },
        endpoint: { type: 'string' },
      },
      required: ['id', 'status'],
    },
  },
  {
    name: 'export_approved_batch',
    description: 'Exports all approved/winner review entries merged with metadata as structured JSON and CSV for launch handoff.',
    inputSchema: {
      type: 'object',
      properties: {
        brand: { type: 'string', default: 'AZADI' },
        endpoint: { type: 'string' },
      },
    },
  },
];

export function buildSoftwareCapabilities(brand = 'AZADI') {
  const isSafari = /safari/i.test(String(brand || ''));
  return {
    server: MCP_SERVER_INFO,
    protocolVersion: MCP_PROTOCOL_VERSION,
    instructions: MCP_SERVER_INSTRUCTIONS,
    toolCount: MCP_TOOLS.length,
    templates: Object.values(TEMPLATE_CATALOG_META),
    builtinTemplateIds: BUILTIN_TEMPLATE_IDS,
    launchedAdPresets: isSafari
      ? []
      : LAUNCHED_AD_FALLBACKS.map((ad) => ({
          id: ad.id,
          postNumber: ad.postNumber,
          templateId: ad.templateId,
          label: ad.label,
          hookAngle: ad.hookAngle,
          avatar: ad.avatar,
          priceXaf: ad.priceXaf,
          volumeMl: ad.volumeMl,
          funnelType: ad.funnelType,
          winner: ad.winner,
        })),
    diversityGenome: {
      axes: ['avatar', 'angle', 'templateId', 'plateId', 'tone', 'funnel'],
      avatars: isSafari
        ? ['general']
        : ['patriarche_cadre', 'veteran_hypertendu_diabetique', 'actif_urbain_meubles'],
      angles: ['secret', 'warning', 'testimony', 'curiosity', 'decorrelation', 'direct-offer'],
      ...(isSafari
        ? {}
        : {
            brainAngleMap: {
              secret: 'ANGLE_1',
              warning: 'ANGLE_2',
              testimony: 'ANGLE_3',
              curiosity: 'ANGLE_4',
              decorrelation: 'ANGLE_5',
              'direct-offer': 'ANGLE_6',
            },
          }),
      maxPerTemplate: 2,
      maxPerPlate: 1,
      funnels: isSafari ? ['SAFARI'] : ['W25 (50.000F)', 'W68 (10.000F / 30 ml)'],
      tones: ['2p-direct', '3p-safe'],
    },
    diagnosticAxes: [
      { id: 'cohesion', description: 'Visual scene/plate + avatar + headline tell one coherent story' },
      { id: 'copywritingBrain', description: 'ED-filter specificity, grounded Tier 1 cue/quote/angle, short rhythm, rejects AI slop' },
      { id: 'visualLegibility', description: '<=12 words on image, French glyph safety (no tofu/emoji), dark scrim on fade-baked plates, zero em-dash' },
      { id: 'assetHygiene', description: 'Clean/fresh vs baked-text fade, no watermark/branded-bottle/nudity/other-brand, no duplicate plate in batch' },
      { id: 'antiSameness', description: 'Unique (avatar, angle, templateId, plateId, tone, funnel) genome vs Posts 1-6 & batch' },
    ],
    complianceRules: {
      hardBlocks: ['Q49 AZADI <-> Safari cross-brand leak', 'Tracking codes (XC03T, XD45G, XCF34CV) in ad copy/images', 'Flagged watermark/policy-risk plates'],
      amberWarnings: ['Q39/Q48 medical/cure claims (non-blocking, founder gate decides)', 'Em-dash (—)', 'Unapproved prices outside 50.000F / 10.000F / 30 ml'],
    },
    bundleSchema: {
      visual: '{ templateId, plateId, plateUrl, fadeBaked, dimensions }',
      onImage: '{ headline, badgeText, footerTag, subtitle }',
      fbCopy: '{ primaryText, headline, description, cta, tone }',
      hiddenFunnel: '{ workflow, priceLabel, trackingCodes }',
      diagnostics: '{ overallScore, status, axes, warnings, hardBlocks, fixes }',
      genome: '{ avatar, angle, templateId, plateId, tone, funnel }',
    },
    agyImageWorkflow: [
      '1. Call generate_diverse_variants -> inspect pendingImagePrompts',
      '2. Call get_image_prompt_queue(status="pending")',
      '3. Generate raw 4:5 photos with AGY image-generator (zero text, zero branded bottles)',
      '4. Call upload_plate({ filename, base64, mimeType, brand, tags, angle, scene, avatar, fulfillQueueId })',
      '5. Re-run diagnose_ad and render_ad / create_canvas_design',
    ],
  };
}

export const NICHE_MYSTERY_OBJECT_MATRIX = {
  health_sexual_wellness: {
    nicheId: 'health_sexual_wellness',
    category: 'Health & Sexual Wellness',
    intangibleService: 'Endurance naturelle, vigueur masculine, régulation hormonale',
    tangibleMysteryObject: 'Unmarked Glass Dropper Vial / Volcanic Mineral Sachet',
    patternInterruptConcept: 'Candid kitchen counter shot; messy natural background; subject holding dropper vial or mineral sachet toward lens',
    tabloidBannerFormula: 'NUTRITIONISTS STUNNED: 1 spoonful of mystery extract resets stamina',
    visualFocalDirectives: 'Mineral sachet or dropper poised above glass; natural daylight; high ISO grain; shallow depth of field',
    recommendedTemplates: ['hd-red-circle', '1-a', 'hd-breaking-news', 'hd-native-alert'],
  },
  b2b_saas: {
    nicheId: 'b2b_saas',
    category: 'B2B SaaS / Automation',
    intangibleService: 'Workflow efficiency, API syncs, billing leakage recovery',
    tangibleMysteryObject: 'Black USB Stick with Glowing Amber LED',
    patternInterruptConcept: 'Subject in home office holding unmarked drive toward lens; blurred code on monitor behind',
    tabloidBannerFormula: 'DATA LEAK: Industry standard software replaced by $0 chip',
    visualFocalDirectives: 'Hold drive in top-right third; leave negative space for circular crop; macro focus on amber LED',
    recommendedTemplates: ['hd-red-circle', 'hd-breaking-news', '1-a'],
  },
  agency_client_acquisition: {
    nicheId: 'agency_client_acquisition',
    category: 'Agency / Client Acquisition',
    intangibleService: 'Inbound lead generation funnels, paid media optimization',
    tangibleMysteryObject: 'Redacted Black Binder with Neon Yellow Highlight',
    patternInterruptConcept: 'Subject pointing to confidential binder sheet with single neon yellow highlight',
    tabloidBannerFormula: 'REVEALED: Why top agencies are hiding this acquisition map',
    visualFocalDirectives: 'Binder held open at 45-degree angle; redacted black marker bars visible; macro crop on neon highlight',
    recommendedTemplates: ['hd-red-circle', 'hd-breaking-news', '2-a'],
  },
  mortgage_refinancing: {
    nicheId: 'mortgage_refinancing',
    category: 'Mortgage / Refinancing / Finance',
    intangibleService: 'Interest rate reductions, closing fee elimination',
    tangibleMysteryObject: 'Crumpled Bank Statement with Red Marker Circle on 1 Fee',
    patternInterruptConcept: 'Close-up selfie at kitchen table holding coffee mug and crumpled statement',
    tabloidBannerFormula: 'HOMEOWNERS ALARMED: Banks caught charging obsolete fee',
    visualFocalDirectives: 'Statement flattened on rustic wooden table; red felt-pen circle around specific $842 line item',
    recommendedTemplates: ['hd-red-circle', 'hd-breaking-news', '2-a'],
  },
  ecommerce_physical: {
    nicheId: 'ecommerce_physical',
    category: 'E-Commerce / Physical Goods',
    intangibleService: 'Superior material durability, stitch strength, build quality',
    tangibleMysteryObject: 'Ripped Seam vs. Intact Competitor Fabric Under Magnifier',
    patternInterruptConcept: 'Side-by-side split under magnifying lens; human finger tugging frayed thread',
    tabloidBannerFormula: 'EXPOSED: Big brands caught cutting factory quality by 40%',
    visualFocalDirectives: 'Extreme macro lens; contrasting thread colors; harsh side lighting to emphasize texture',
    recommendedTemplates: ['1-a', '3-a', 'hd-red-circle'],
  },
  executive_coaching: {
    nicheId: 'executive_coaching',
    category: 'Executive Coaching / Consulting',
    intangibleService: 'Mindset, burnout relief, operational focus',
    tangibleMysteryObject: 'Worn Moleskine Journal with Hand-Written 3-Item Rule',
    patternInterruptConcept: 'Subject outside airport terminal or boardroom looking at open pocket note',
    tabloidBannerFormula: 'CEOS WARNED: Do this 1 ritual before entering the family home',
    visualFocalDirectives: 'Notebook resting on leather briefcase; handwritten ink legible; authentic grain; overcast daylight',
    recommendedTemplates: ['3-b', 'hd-native-alert', '2-a'],
  },
  info_products_courses: {
    nicheId: 'info_products_courses',
    category: 'Info-Products / Online Courses',
    intangibleService: 'Educational blueprints, specialized curriculum',
    tangibleMysteryObject: 'Spiral-Bound Blueprint with Coffee Ring Stain',
    patternInterruptConcept: 'Desk cluttered with highlighters and printed manual open to single diagram',
    tabloidBannerFormula: 'LEAKED CURRICULUM: Top university quietly removes $4,000 module',
    visualFocalDirectives: 'Spiral wire visible; coffee ring provides authentic "used" look; finger pointing to flowchart box',
    recommendedTemplates: ['1-b', 'hd-red-circle', '5-a'],
  },
  real_estate_investing: {
    nicheId: 'real_estate_investing',
    category: 'Real Estate / Land Investing',
    intangibleService: 'Below-market acquisitions, zoning arbitrage',
    tangibleMysteryObject: 'Laminated County Zoning Map with Neon Perimeter',
    patternInterruptConcept: 'Investor standing by pickup truck hood reviewing physical property parcel map',
    tabloidBannerFormula: 'LOCAL SCANDAL: The unlisted parcel map beating institutional funds',
    visualFocalDirectives: 'Bright daylight; map pinned to truck hood; neon marker border around one unmarked lot',
    recommendedTemplates: ['2-a', 'hd-breaking-news', '4-a'],
  },
  local_home_services: {
    nicheId: 'local_home_services',
    category: 'Local Home Services (Plumbing/HVAC)',
    intangibleService: 'System efficiency, leak detection, preventive repair',
    tangibleMysteryObject: 'Corroded Copper Valve next to Shiny Brass Replacement',
    patternInterruptConcept: 'Tradesperson in clean uniform holding pitted, calcified valve in palm of hand',
    tabloidBannerFormula: 'HOMEOWNER ALERT: The $9 part causing $14,000 in hidden water rot',
    visualFocalDirectives: 'Macro shot of green/white pipe corrosion; workshop or basement background with toolbag',
    recommendedTemplates: ['1-a', 'hd-red-circle', 'hd-native-alert'],
  },
  legal_financial_claims: {
    nicheId: 'legal_financial_claims',
    category: 'Legal / Financial Claims',
    intangibleService: 'Unclaimed refunds, tax credits, class-action escrow',
    tangibleMysteryObject: 'Official Settlement Check Stub with Stamped "APPROVED"',
    patternInterruptConcept: 'Close-up of mail envelope being sliced open, revealing check amount',
    tabloidBannerFormula: 'PAYOUT NOTICE: State treasury releasing uncollected funds',
    visualFocalDirectives: 'Official bank font; check amount visible ($2,842.10); address and account redacted',
    recommendedTemplates: ['hd-breaking-news', '2-a', '4-a'],
  },
};

export function lookupMysteryObject(query) {
  const q = String(query || '').toLowerCase();
  if (/sex|wellness|health|libido|tea|stamina|endurance|volcan/.test(q)) {
    return NICHE_MYSTERY_OBJECT_MATRIX.health_sexual_wellness;
  }
  if (/saas|software|automation|api|tech|b2b/.test(q)) {
    return NICHE_MYSTERY_OBJECT_MATRIX.b2b_saas;
  }
  if (/agency|client|acquisition|lead/.test(q)) {
    return NICHE_MYSTERY_OBJECT_MATRIX.agency_client_acquisition;
  }
  if (/mortgage|loan|refinanc|rate/.test(q)) {
    return NICHE_MYSTERY_OBJECT_MATRIX.mortgage_refinancing;
  }
  if (/real estate|property|land|zoning/.test(q)) {
    return NICHE_MYSTERY_OBJECT_MATRIX.real_estate_investing;
  }
  if (/coach|consult|mindset|executive/.test(q)) {
    return NICHE_MYSTERY_OBJECT_MATRIX.executive_coaching;
  }
  if (/course|info|class|curriculum/.test(q)) {
    return NICHE_MYSTERY_OBJECT_MATRIX.info_products_courses;
  }
  if (/ecom|physical|product|fabric|gadget/.test(q)) {
    return NICHE_MYSTERY_OBJECT_MATRIX.ecommerce_physical;
  }
  if (/plumb|hvac|repair|contractor|home service/.test(q)) {
    return NICHE_MYSTERY_OBJECT_MATRIX.local_home_services;
  }
  if (/legal|tax|settlement|claim/.test(q)) {
    return NICHE_MYSTERY_OBJECT_MATRIX.legal_financial_claims;
  }
  return NICHE_MYSTERY_OBJECT_MATRIX.health_sexual_wellness;
}

export const LAUNCHED_TEMPLATE_MAP = {
  post_01_original: 'hd-red-circle',
  post_02_variant_2: 'ladbible-237',
  post_03_guinness_4_ai_copy: 'hd-breaking-news',
  post_04_4_ai: '2-a',
  post_05_4_ai_copy_2: 'hd-breaking-news',
  post_06_direct_10k: '3-a',
  campaign_variant_3: 'ladbible-237',
};

export function buildLaunchedTemplateVariables({
  adId = '',
  angle = '',
  templateId,
  visualUrl,
  headline,
  subtitle = '',
  priceXaf = null,
  volumeMl = null,
}) {
  const plainHeadline = String(headline || '').replace(/\[|\]/g, '').trim();
  const priceLabel = priceXaf === 10000
    ? `10.000F · ${volumeMl || 30} ml`
    : '50.000F';

  if (templateId === 'hd-red-circle') {
    const words = plainHeadline.split(/\s+/);
    const cut = Math.max(1, Math.min(2, Math.floor(words.length / 2)));
    return {
      width: 1080,
      height: 1080,
      subjectImage: visualUrl,
      mysteryImage: '/templates/assets/ladbible-237/inset-amber-cork.jpg',
      headlineWhite: words.slice(0, cut).join(' ') || plainHeadline,
      headlineYellow: words.slice(cut).join(' ') || 'BITTER COLA',
      footerReassurance: `${priceLabel} · LIVRAISON DISCRETE`,
      fadeBaked: true,
    };
  }
  if (templateId === 'hd-breaking-news') {
    return {
      width: 1080,
      height: 1080,
      backgroundImage: visualUrl,
      alertBadgeText: 'ALERTE 237',
      headline,
      subtitle,
      sourceText: 'DOUALA · YAOUNDE',
      footerTag: 'DOUALA · YAOUNDE',
      fadeBaked: true,
    };
  }
  if (templateId === '2-a') {
    return {
      width: 1080,
      height: 1080,
      backgroundImage: visualUrl,
      logoUrl: '',
      logoPosition: 'left',
      hasAvatar: true,
      avatarUrl: '/templates/assets/avatar_profile.jpg',
      headline,
      highlightColor: '#E50914',
      footerTag: 'DOUALA · YAOUNDE',
      fadeBaked: true,
    };
  }
  if (templateId === '3-a') {
    return {
      width: 1080,
      height: 1080,
      backgroundImage: visualUrl,
      productImage: '/templates/assets/ladbible-237/inset-amber-cork.jpg',
      headline: plainHeadline,
      badgeText: priceLabel.toUpperCase(),
      fadeBaked: true,
    };
  }
  const showInset =
    adId === 'post_06_direct_10k' ||
    /(secret|direct[-_ ]?offer|heritage|product[-_ ]?reveal)/i.test(String(angle || ''));
  return {
    width: 1080,
    height: 1350,
    backgroundImage: visualUrl,
    badgeText: 'ACTU 237',
    insetImage: showInset ? '/templates/assets/ladbible-237/inset-amber-cork.jpg' : '',
    showInset,
    headline,
    underlineColor: '#E50914',
    accentColor: '#E50914',
    footerTag: 'DOUALA · YAOUNDE',
    headlineCopy: plainHeadline,
    fadeBaked: true,
  };
}

export function createJsonRpcResult(id, result) {
  return { jsonrpc: '2.0', id: id ?? null, result };
}

export function createJsonRpcError(id, code, message, data) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: data === undefined ? { code, message } : { code, message, data },
  };
}
