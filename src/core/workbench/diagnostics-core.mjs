/**
 * Zero-dependency 5-Axis Diagnostic & "Why It Fails" Engine.
 *
 * Shared by:
 *   - scripts/mcp-server.mjs (offline + live stdio MCP `diagnose_ad`)
 *   - src/core/workbench/diagnostics.ts (typed Next.js / TS / tests wrapper)
 *   - POST /api/workbench/generate & POST /api/mcp
 */

import { SLOP_PHRASES, TRACKING_CODE_REGEX } from '../mcp/catalog.mjs';

const TOFU_OR_EMOJI_REGEX =
  /[\u2713\u2714\u2611\u2605\u2606\u25A0-\u25FF\uFFFD]|[\u{1F300}-\u{1FAFF}]/u;

export const EM_DASH_REGEX = /\u2014|&mdash;/;

export const MEDICAL_CLAIM_PATTERNS = [
  /\b(gu[ée]rir|gu[ée]rit|gu[ée]ri|gu[ée]rison|gu[ée]ris|cures?|cured|soigner|soigne|soignez|traitement|traitements|rem[èe]de\s+miracle|miracle\s+garanti)\b/gi,
  /\b100\s*%\s*(efficace|garanti|s[ûu]r|sure|effective)\b/gi,
  /\bsans\s+effet\s+secondaire\b/gi,
  /\b(cliniquement|scientifiquement)\s+prouv[ée]e?\b/gi,
];

const ED_FILTER_SIGNALS =
  /bangala|rester tendu|retrouver la puissance|satisfaire madame|faible au lit|caler en 2 minutes|bangala mou|r[ée]veil matinal|vigueur|puissance|au lit|chambre|debout|faible|rythme|endurance|maquis|bitter cola|guinness|écorces|ecorces|meubl[ée]|hotel|hôtel|tension|diab[èe]te|hypertendu|épouse|epouse|femme|35|40|50|60|douala|yaound[ée]|flacon|30\s*ml|gouttes/i;

export const AZADI_LEAK_REGEX =
  /azadi|sandha|bangala|bitter[\s_-]+cola|huile[\s_-]+indienne|inset-amber-cork|patriarche[\s_-]+cadre|veteran[\s_-]+hypertendu(?:[\s_-]+diabetique)?|actif[\s_-]+urbain[\s_-]+meubles|(?<![A-Za-z0-9])(w25|w68)(?![A-Za-z0-9])/gi;

export const SAFARI_LEAK_REGEX = /safari/gi;

export const RENDERED_TEXT_FIELDS = [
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
];

export const RENDERED_IMAGE_FIELDS = [
  'backgroundImage',
  'subjectImage',
  'topBackgroundImage',
  'bodyImage',
  'insetImage',
  'productImage',
  'mysteryImage',
  'logoUrl',
  'avatarUrl',
  'postAvatar',
  'flagBadgeUrl',
];

export const RENDERED_ALL_FIELDS = [...RENDERED_TEXT_FIELDS, ...RENDERED_IMAGE_FIELDS];

export function collectLayerStrings(layers) {
  if (!Array.isArray(layers)) return { texts: [], images: [] };
  const texts = [];
  const images = [];
  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') continue;
    if (typeof layer.text === 'string' && layer.text) texts.push(layer.text);
    if (typeof layer.imageUrl === 'string' && layer.imageUrl) images.push(layer.imageUrl);
  }
  return { texts, images };
}

const FLAGGED_ASSET_REGEX = /branded[-_ ]?bottle|watermark|nudity|policy[-_ ]?risk|other[-_ ]?brand/i;

function clamp(n, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function safeDecode(value) {
  return String(value || '').replace(/(?:%[0-9A-Fa-f]{2})+/g, (seq) => {
    try {
      return decodeURIComponent(seq);
    } catch {
      return seq;
    }
  });
}

function countHeadlineWords(headline) {
  const cleaned = String(headline || '')
    .replace(/\[|\]/g, ' ')
    .replace(/[.,;:!?·|/\\()–—-]+/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function collectCopyFields(variant) {
  const copy = variant?.copy && typeof variant.copy === 'object' ? variant.copy : {};
  const onImage = variant?.bundle?.onImage && typeof variant.bundle.onImage === 'object'
    ? variant.bundle.onImage
    : {};
  const fbCopy = variant?.bundle?.fbCopy && typeof variant.bundle.fbCopy === 'object'
    ? variant.bundle.fbCopy
    : {};
  const vars = variant?.variables && typeof variant.variables === 'object'
    ? variant.variables
    : {};

  const headline = String(
    onImage.headline || copy.headline || vars.headline || vars.title ||
    ([vars.headlineWhite, vars.headlineYellow].filter(Boolean).join(' ') || '')
  );
  const subtitle = String(onImage.subtitle || vars.subtitle || '');
  const footerTag = String(onImage.footerTag || copy.footerTag || vars.footerTag || '');
  const badgeText = String(onImage.badgeText || copy.badgeText || vars.badgeText || vars.alertBadgeText || '');
  const primaryText = String(fbCopy.primaryText || copy.primaryText || '');
  const description = String(fbCopy.description || copy.metaDescription || '');
  const metaHeadline = String(fbCopy.headline || copy.metaHeadline || '');
  const cta = String(fbCopy.cta || copy.cta || '');
  const plateUrl = String(variant?.plateUrl || variant?.bundle?.visual?.plateUrl || vars.backgroundImage || vars.subjectImage || '');
  const plateFilename = String(variant?.plateFilename || '');
  const plateId = String(variant?.plateId || variant?.genome?.plateId || variant?.bundle?.visual?.plateId || variant?.bundle?.genome?.plateId || '');
  const scene = String(variant?.scene || variant?.bundle?.visual?.scene || '');
  const avatar = String(variant?.avatar || variant?.genome?.avatar || variant?.bundle?.genome?.avatar || variant?.persona || '');
  const angle = String(variant?.angle || variant?.genome?.angle || variant?.bundle?.genome?.angle || '');
  const templateId = String(variant?.templateId || variant?.genome?.templateId || variant?.bundle?.visual?.templateId || variant?.bundle?.genome?.templateId || '');
  const tone = String(variant?.genome?.tone || variant?.bundle?.genome?.tone || variant?.bundle?.fbCopy?.tone || copy.tone || '');
  const funnel = String(variant?.genome?.funnel || variant?.bundle?.genome?.funnel || variant?.funnelConfig?.workflow || variant?.bundle?.hiddenFunnel?.workflow || '');
  const showInset =
    variant?.showInset === true ||
    variant?.showInset === 'true' ||
    vars.showInset === true ||
    vars.showInset === 'true';
  const fadeBaked = Boolean(variant?.fadeBaked ?? variant?.bundle?.visual?.fadeBaked ?? vars.fadeBaked ?? false);
  const darkScrim =
    variant?.darkScrim === true ||
    variant?.hasDarkScrim === true ||
    variant?.bundle?.visual?.darkScrim === true ||
    vars.darkScrim === true ||
    vars.scrim === true;
  const plateStatus = String(variant?.plateStatus || variant?.bundle?.visual?.plateStatus || '');
  const plateFlagged = Boolean(variant?.plateFlagged ?? variant?.compliance?.issues?.some((i) => i.code === 'flagged-plate'));
  const plateTags = Array.isArray(variant?.plateTags) && variant.plateTags.length > 0
    ? variant.plateTags.map(String)
    : Array.isArray(variant?.bundle?.visual?.plateTags)
      ? variant.bundle.visual.plateTags.map(String)
      : [];

  const varTexts = RENDERED_TEXT_FIELDS.map((field) => (typeof vars[field] === 'string' ? vars[field] : '')).filter(Boolean);
  const varImages = RENDERED_IMAGE_FIELDS.map((field) => (typeof vars[field] === 'string' ? vars[field] : '')).filter(Boolean);
  const layerMedia = collectLayerStrings(vars.layers);
  const creativeParts = [headline, subtitle, footerTag, badgeText, primaryText, description, metaHeadline, cta, ...varTexts, ...layerMedia.texts];
  const allParts = [...creativeParts, plateUrl, plateFilename, ...varImages, ...layerMedia.images];

  return {
    headline,
    subtitle,
    footerTag,
    badgeText,
    primaryText,
    description,
    metaHeadline,
    cta,
    plateUrl,
    plateFilename,
    plateId,
    scene,
    avatar,
    angle,
    templateId,
    tone,
    funnel,
    showInset,
    fadeBaked,
    darkScrim,
    plateStatus,
    plateFlagged,
    plateTags,
    allAdText: safeDecode(allParts.join('\n')),
    complianceText: safeDecode([...allParts, plateId, scene, angle, avatar, ...plateTags].join('\n')),
    creativeCopyOnly: safeDecode(creativeParts.join('\n')),
  };
}

function buildGenomeKey(fields) {
  return [fields.avatar, fields.angle, fields.templateId, fields.plateId, fields.tone, fields.funnel]
    .map((s) => String(s || '').toLowerCase().trim())
    .join('|');
}

/**
 * Evaluates a single ad variant / cohesive bundle across all 5 diagnostic axes.
 *
 * @param {Record<string, any>} variant
 * @param {Record<string, any>} [context]
 */
export function diagnoseAd(variant = {}, context = {}) {
  const brand = String(variant?.brand || context?.brand || 'AZADI').trim() || 'AZADI';
  const isSafari = /safari/i.test(brand);
  const f = collectCopyFields(variant);
  const warnings = [];
  const hardBlocks = [];
  const fixes = [];

  const addWarn = (axis, code, message, fix) => {
    warnings.push({ axis, code, severity: 'warn', message });
    if (fix && !fixes.includes(fix)) fixes.push(fix);
  };
  const addBlock = (axis, code, message, fix) => {
    hardBlocks.push({ axis, code, severity: 'block', message });
    if (fix && !fixes.includes(fix)) fixes.push(fix);
  };

  // --- Hard compliance gates (Q49 + Tracking codes) ---
  const trackRegex = new RegExp(TRACKING_CODE_REGEX.source, 'gi');
  const trackMatches = [...new Set(f.complianceText.match(trackRegex) || [])];
  for (const m of trackMatches) {
    addBlock(
      'copywritingBrain',
      'tracking-code-leak',
      `Tracking code "${m}" leaked into ad copy/image (belongs strictly in hiddenFunnel metadata).`,
      `Remove "${m}" from ad copy/headline/image and keep it only in hiddenFunnel.trackingCodes.`
    );
  }

  const brandLeakRegex = isSafari
    ? new RegExp(AZADI_LEAK_REGEX.source, 'gi')
    : new RegExp(SAFARI_LEAK_REGEX.source, 'gi');
  const brandMatches = [...new Set(f.complianceText.match(brandLeakRegex) || [])];
  for (const m of brandMatches) {
    addBlock(
      'assetHygiene',
      'cross-brand-leak',
      isSafari
        ? `Q49 cross-brand leak: "${m}" is strictly forbidden in Safari workspace.`
        : `Q49 cross-brand leak: "${m}" is strictly forbidden in AZADI workspace.`,
      `Strip all "${m}" references/assets immediately to preserve Q49 brand separation.`
    );
  }

  // --- Axis 1: cohesion ---
  let cohesionScore = 100;
  const cohesionNotes = [];
  const visualCue = safeDecode(`${f.scene} ${f.plateId} ${f.plateFilename} ${f.plateTags.join(' ')}`).toLowerCase();
  const textCue = safeDecode(`${f.headline} ${f.subtitle} ${f.primaryText}`).toLowerCase();

  const visualIsMeuble = /meubl[ée]|hotel|hôtel|chambre-hotel|bedroom-hotel/.test(visualCue);
  const textIsHypertension = /hypertens|tension\s+art|diab[èe]te|tensiom[èe]tre|bp[\s_-]*cuff/.test(textCue);
  const visualIsBpCuff = /bp[\s_-]*cuff|tensiom[èe]tre|blood[\s_-]*pressure|hospital|clinique/.test(visualCue);
  const textIsBitterCola = /bitter[\s_-]*cola|guinness|maquis|écorce|ecorce/.test(textCue);

  if (visualIsMeuble && textIsHypertension) {
    cohesionScore -= 45;
    const msg = 'Cohesion mismatch: meublé/hotel visual paired with hypertension/medical headline.';
    cohesionNotes.push(msg);
    addWarn('cohesion', 'meuble-hypertension-mismatch', msg, 'Pair meublé visuals with Actif des Meublés / late-night discretion hooks, or swap plate to calm veteran portrait.');
  }
  if (visualIsBpCuff && textIsBitterCola) {
    cohesionScore -= 40;
    const msg = 'Cohesion mismatch: blood-pressure cuff/clinic visual paired with bitter cola/maquis copy.';
    cohesionNotes.push(msg);
    addWarn('cohesion', 'bpcuff-bittercola-mismatch', msg, 'Pair BP cuff visuals with Vétéran Hypertendu / age-decorrelation copy, or swap plate to maquis/bitter cola scene.');
  }
  if (!f.headline.trim()) {
    cohesionScore -= 30;
    const msg = 'Missing on-image headline breaks visual-copy cohesion.';
    cohesionNotes.push(msg);
    addWarn('cohesion', 'missing-headline', msg, 'Add a short, direct headline that mirrors the plate scene and avatar.');
  }
  if (f.avatar && /hypertendu|veteran/.test(f.avatar.toLowerCase()) && /meubl[ée]|déchirer le pantalon|dechirer le pantalon/.test(textCue)) {
    cohesionScore -= 25;
    const msg = 'Avatar-copy mismatch: Vétéran Hypertendu avatar paired with Actif des Meublés copy.';
    cohesionNotes.push(msg);
    addWarn('cohesion', 'avatar-copy-mismatch', msg, 'Align avatar tone (calm reassurance for Vétéran Hypertendu, punchy nightlife for Actif des Meublés).');
  }
  if (f.avatar && /meuble|actif/.test(f.avatar.toLowerCase()) && textIsHypertension) {
    cohesionScore -= 25;
    const msg = 'Avatar-copy mismatch: Actif des Meublés avatar paired with hypertension/diabetes framing.';
    cohesionNotes.push(msg);
    addWarn('cohesion', 'avatar-copy-mismatch', msg, 'Match Actif des Meublés avatar with late-night hotel/stamina discretion hooks.');
  }
  const insetAllowedByAngle = /(secret|direct[-_ ]?offer|heritage|product[-_ ]?reveal|post_06_direct_10k)/i.test(f.angle);
  if (f.showInset && !insetAllowedByAngle) {
    cohesionScore -= 15;
    const msg = 'Disconnected top-left bottle inset on a pain/tension/awareness scene — set showInset: false unless the copy introduces the oil/object';
    cohesionNotes.push(msg);
    addWarn('cohesion', 'disconnected-bottle-inset', msg, 'Set showInset: false and insetImage: "" unless the angle introduces the oil or mystery object.');
  }

  // --- Axis 2: copywritingBrain ---
  let copyScore = 100;
  const copyNotes = [];
  const lowerCopy = f.creativeCopyOnly.toLowerCase();

  for (const phrase of SLOP_PHRASES) {
    if (lowerCopy.includes(phrase)) {
      copyScore -= 25;
      const msg = `Generic AI filler detected: "${phrase}".`;
      copyNotes.push(msg);
      addWarn('copywritingBrain', 'ai-slop', msg, `Replace "${phrase}" with concrete Cameroonian VoC phrasing (bitter cola, écorces, maquis, foyer, Douala/Yaoundé).`);
    }
  }

  if (!isSafari && f.creativeCopyOnly.trim().length > 0 && !ED_FILTER_SIGNALS.test(f.creativeCopyOnly)) {
    copyScore -= 20;
    const msg = 'Weak ED-filter specificity: copy lacks concrete Sandha/Cameroon anchor cues.';
    copyNotes.push(msg);
    addWarn('copywritingBrain', 'weak-ed-specificity', msg, 'Anchor hook in real Tier 1 cue (bangala, bitter cola, maquis, foyer, Douala/Yaoundé, 30 ml/50.000F).');
  }

  const paragraphs = f.primaryText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const hasWallOfText = paragraphs.some((p) => p.length > 340);
  if (hasWallOfText) {
    copyScore -= 15;
    const msg = 'Long paragraph detected (>340 chars); breaks punchy mobile rhythm.';
    copyNotes.push(msg);
    addWarn('copywritingBrain', 'long-paragraph', msg, 'Split primaryText into short 1-2 sentence mobile paragraphs.');
  }

  // Grounded Tier 1 cue check when caller supplies brainCues
  const brainCues = Array.isArray(context?.brainCues)
    ? context.brainCues.map((c) => String(c).toLowerCase()).filter(Boolean)
    : [];
  if (!isSafari && brainCues.length > 0) {
    const matchedCue = brainCues.some((cue) => lowerCopy.includes(cue));
    if (!matchedCue) {
      copyScore -= 10;
      const msg = 'No direct match against supplied Tier 1 brain cues.';
      copyNotes.push(msg);
      addWarn('copywritingBrain', 'ungrounded-brain-cue', msg, 'Ground hook or first sentence in a Tier 1 VoC cue from get_sandha_brain.');
    }
  }

  // Non-blocking Q39/Q48 amber warnings
  for (const pattern of MEDICAL_CLAIM_PATTERNS) {
    const re = new RegExp(pattern.source, 'gi');
    const matches = [...new Set(f.creativeCopyOnly.match(re) || [])];
    for (const m of matches) {
      copyScore -= 8;
      const msg = `Q39/Q48 amber warning: review claim "${m}" at founder gate (non-blocking).`;
      copyNotes.push(msg);
      addWarn('copywritingBrain', 'q39-q48-claim', msg, `Review or soften "${m}" with the founder before launching.`);
    }
  }

  if (trackMatches.length > 0) copyScore -= 40;

  // --- Axis 3: visualLegibility ---
  let legibilityScore = 100;
  const legibilityNotes = [];
  const wordCount = countHeadlineWords(f.headline);
  if (wordCount > 12) {
    legibilityScore -= 25;
    const msg = `On-image headline has ${wordCount} words (max 12 for instant mobile legibility).`;
    legibilityNotes.push(msg);
    addWarn('visualLegibility', 'headline-too-long', msg, 'Trim on-image headline to <=12 crisp words and move detail into fbCopy.primaryText.');
  }

  const onImageText = `${f.headline} ${f.subtitle} ${f.badgeText} ${f.footerTag}`;
  if (TOFU_OR_EMOJI_REGEX.test(onImageText)) {
    legibilityScore -= 25;
    const msg = 'Unsafe Unicode/emoji/checkmark glyph detected in on-image text (renders as tofu box in Satori/Resvg).';
    legibilityNotes.push(msg);
    addWarn('visualLegibility', 'unsafe-glyph', msg, 'Remove emoji and symbols like ✓ from on-image text; use plain French ASCII/accented letters.');
  }

  if (EM_DASH_REGEX.test(f.creativeCopyOnly)) {
    legibilityScore -= 15;
    const msg = 'Em-dash (—) detected in copy; replace with clean natural punctuation.';
    legibilityNotes.push(msg);
    addWarn('visualLegibility', 'em-dash', msg, 'Replace every em-dash (—) with a comma, period, or colon.');
  }

  if (f.fadeBaked && !f.darkScrim) {
    legibilityScore -= 20;
    const msg = 'fade-baked plate lacks dark scrim protection for white headline contrast.';
    legibilityNotes.push(msg);
    addWarn('visualLegibility', 'missing-dark-scrim', msg, 'Enable dark scrim/bottom gradient overlay when using fade-baked plates.');
  }

  if (f.headline.length > 95) {
    legibilityScore -= 15;
    const msg = `On-image headline (${f.headline.length} chars) risks clipping clean margins.`;
    legibilityNotes.push(msg);
    addWarn('visualLegibility', 'margin-overflow-risk', msg, 'Keep headline under ~90 characters so margins stay breathable on 4:5 and 1:1 canvases.');
  }

  // --- Axis 4: assetHygiene ---
  let hygieneScore = 100;
  const hygieneNotes = [];
  const assetMetaText = safeDecode(`${f.plateId} ${f.plateFilename} ${f.plateStatus} ${f.plateTags.join(' ')}`);

  if (f.plateFlagged || FLAGGED_ASSET_REGEX.test(assetMetaText) || f.plateStatus === 'blocked') {
    hygieneScore -= 50;
    const msg = 'Flagged plate risk (branded bottle / watermark / nudity / policy-risk / other-brand).';
    hygieneNotes.push(msg);
    addWarn('assetHygiene', 'flagged-plate', msg, 'Swap to a clean raw plate from list_raw_plates(classification="fresh-agy" or "clean-plate").');
  }
  if (brandMatches.length > 0) {
    hygieneScore -= 60;
  }

  const batchVariants = Array.isArray(context?.batchVariants) ? context.batchVariants : [];
  if (f.plateId && batchVariants.length > 0) {
    const selfId = variant?.id;
    const dupPlates = batchVariants.filter(
      (other) => other && other !== variant && (selfId ? other.id !== selfId : true) &&
        String(other.plateId || other.genome?.plateId || other.bundle?.visual?.plateId || other.bundle?.genome?.plateId || '') === f.plateId
    );
    if (dupPlates.length > 0) {
      hygieneScore -= 25;
      const msg = `Duplicate plate "${f.plateId}" reused across ${dupPlates.length + 1} variants in batch (cap <=1).`;
      hygieneNotes.push(msg);
      addWarn('assetHygiene', 'duplicate-plate-in-batch', msg, 'Assign a unique plate per variant (or queue a fresh AGY image prompt).');
    }
  }

  // --- Axis 5: antiSameness ---
  let samenessScore = 100;
  const samenessNotes = [];
  const currentGenome = buildGenomeKey(f);
  const launchedAds = Array.isArray(context?.launchedAds) ? context.launchedAds : [];

  if (batchVariants.length > 0) {
    const selfId = variant?.id;
    const peers = batchVariants.filter(
      (other) => other && other !== variant && (selfId ? other.id !== selfId : true)
    );
    const sameGenome = peers.filter((other) => buildGenomeKey(collectCopyFields(other)) === currentGenome);
    if (sameGenome.length > 0) {
      samenessScore -= 45;
      const msg = `Duplicate 6-field genome (${currentGenome}) matches another variant in batch.`;
      samenessNotes.push(msg);
      addWarn('antiSameness', 'duplicate-genome', msg, 'Vary at least avatar, angle, templateId, plateId, tone, or funnel.');
    }

    if (f.templateId) {
      const sameTemplateCount = peers.filter(
        (other) => String(other.templateId || other.genome?.templateId || other.bundle?.visual?.templateId || other.bundle?.genome?.templateId || '') === f.templateId
      ).length + 1;
      if (sameTemplateCount > 2) {
        samenessScore -= 20;
        const msg = `Template "${f.templateId}" used ${sameTemplateCount} times in batch (recommended cap <=2 per 10-ad batch).`;
        samenessNotes.push(msg);
        addWarn('antiSameness', 'template-overused', msg, 'Rotate across all 12 built-in templates (<=2 variants per template).');
      }
    }
  }

  if (launchedAds.length > 0 && f.headline.trim()) {
    const normHead = f.headline.replace(/\[|\]/g, '').toLowerCase().trim();
    const matchesLaunched = launchedAds.some((ad) => {
      const adHead = String(ad?.headline || '').replace(/\[|\]/g, '').toLowerCase().trim();
      return adHead && adHead === normHead && (!f.angle || String(ad?.hookAngle || '').toLowerCase() === f.angle.toLowerCase());
    });
    if (matchesLaunched) {
      samenessScore -= 25;
      const msg = 'Variant mirrors an existing launched ad headline + angle identically.';
      samenessNotes.push(msg);
      addWarn('antiSameness', 'mirrors-launched-ad', msg, 'Reframe the hook/angle for a different sub-avatar or template instead of cloning a launched post.');
    }
  }

  const axes = {
    cohesion: { score: clamp(cohesionScore), status: cohesionScore >= 85 ? 'pass' : cohesionScore >= 60 ? 'warn' : 'fail', notes: cohesionNotes },
    copywritingBrain: { score: clamp(copyScore), status: trackMatches.length > 0 ? 'fail' : copyScore >= 85 ? 'pass' : copyScore >= 60 ? 'warn' : 'fail', notes: copyNotes },
    visualLegibility: { score: clamp(legibilityScore), status: legibilityScore >= 85 ? 'pass' : legibilityScore >= 60 ? 'warn' : 'fail', notes: legibilityNotes },
    assetHygiene: { score: clamp(hygieneScore), status: brandMatches.length > 0 ? 'fail' : hygieneScore >= 85 ? 'pass' : hygieneScore >= 60 ? 'warn' : 'fail', notes: hygieneNotes },
    antiSameness: { score: clamp(samenessScore), status: samenessScore >= 85 ? 'pass' : samenessScore >= 60 ? 'warn' : 'fail', notes: samenessNotes },
  };

  const overallScore = clamp(
    (axes.cohesion.score +
      axes.copywritingBrain.score +
      axes.visualLegibility.score +
      axes.assetHygiene.score +
      axes.antiSameness.score) /
      5
  );

  // Hard blocks ALWAYS fail; otherwise amber warnings (including Q39/Q48) stay non-blocking 'warn'
  const status =
    hardBlocks.length > 0
      ? 'fail'
      : warnings.length > 0 || overallScore < 85
        ? 'warn'
        : 'pass';

  return {
    overallScore,
    status,
    axes,
    warnings,
    hardBlocks,
    fixes,
  };
}
