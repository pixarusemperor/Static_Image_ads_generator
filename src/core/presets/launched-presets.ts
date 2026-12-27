import { readLaunchedAds } from '@/core/hub';
import { toStudioDesign } from '@/core/layers/to-studio-design';
import { LAUNCHED_AD_FALLBACKS } from '@/core/mcp/catalog.mjs';
import type { CanvasLayer } from '@/components/templates/CustomTemplate';

export interface EditableLaunchedPreset {
  id: string;
  postNumber: number | null;
  label: string;
  templateId: string;
  angle: string;
  avatar: string;
  funnelType: string;
  priceXaf: number | null;
  volumeMl: number | null;
  winner: boolean;
  source: 'hub' | 'fallback';
  width: number;
  height: number;
  fadeBaked: boolean;
  variables: Record<string, unknown>;
  layers: CanvasLayer[];
  copy: {
    primaryText: string;
    metaHeadline: string;
    metaDescription: string;
    cta: string;
  };
}

const TEMPLATE_MAP_BY_AD_ID: Record<string, string> = {
  post_01_original: 'hd-red-circle',
  post_02_variant_2: 'ladbible-237',
  post_03_guinness_4_ai_copy: 'hd-breaking-news',
  post_04_4_ai: '2-a',
  post_05_4_ai_copy_2: 'hd-breaking-news',
  post_06_direct_10k: '3-a',
  campaign_variant_3: 'ladbible-237',
};

function buildTemplateVariables(params: {
  adId: string;
  angle: string;
  templateId: string;
  visualUrl: string;
  headline: string;
  subtitle: string;
  priceXaf: number | null;
  volumeMl: number | null;
}): Record<string, unknown> {
  const { adId, angle, templateId, visualUrl, headline, subtitle, priceXaf, volumeMl } = params;
  const plainHeadline = headline.replace(/\[|\]/g, '').trim();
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
  // ladbible-237
  const showInset =
    adId === 'post_06_direct_10k' ||
    /(secret|direct[-_ ]?offer|heritage|product[-_ ]?reveal)/i.test(angle);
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

/**
 * Promotes ALL 7 launched Sandha Oil ads into real editable Layer-JSON presets
 * spread across diverse templates (hd-red-circle, hd-breaking-news, 2-a, 3-a, ladbible-237).
 * Strictly isolated by Q49: returns [] for Safari.
 */
export function buildLaunchedAdPresets(brand = 'AZADI'): EditableLaunchedPreset[] {
  if (/safari/i.test(String(brand || ''))) {
    return [];
  }

  const hubPayload = readLaunchedAds('AZADI');
  const hubById = new Map(hubPayload.ads.map((ad) => [ad.id, ad]));

  return LAUNCHED_AD_FALLBACKS.map((fb) => {
    const hub = hubById.get(fb.id);
    const templateId = TEMPLATE_MAP_BY_AD_ID[fb.id] || fb.templateId || 'ladbible-237';
    const visualUrl = hub?.visualUrl || hub?.thumbUrl || fb.fallbackVisual;
    const headline =
      hub?.headline && hub.headline !== 'URGENCE SIGNALEE'
        ? hub.headline
        : fb.headline;
    const subtitle = fb.subtitle;
    const priceXaf = hub?.priceXaf ?? fb.priceXaf;
    const volumeMl = hub?.volumeMl ?? fb.volumeMl;
    const copyText = hub?.copy || fb.copy;
    const variables = buildTemplateVariables({
      adId: fb.id,
      angle: hub?.hookAngle || fb.hookAngle,
      templateId,
      visualUrl,
      headline,
      subtitle,
      priceXaf,
      volumeMl,
    });
    const studioDoc = toStudioDesign(templateId, variables, {
      name: hub?.label || fb.label,
      presetId: `launched:${fb.id}`,
      fadeBaked: true,
    });
    return {
      id: `launched:${fb.id}`,
      postNumber: hub?.postNumber ?? fb.postNumber,
      label: hub?.label || fb.label,
      templateId,
      angle: hub?.hookAngle || fb.hookAngle,
      avatar: fb.avatar,
      funnelType: hub?.funnelType || fb.funnelType,
      priceXaf,
      volumeMl,
      winner: hub?.winner ?? fb.winner,
      source: hub ? 'hub' : 'fallback',
      width: studioDoc.width,
      height: studioDoc.height,
      fadeBaked: studioDoc.fadeBaked,
      variables,
      layers: studioDoc.layers,
      copy: {
        primaryText: copyText,
        metaHeadline: headline.replace(/\[|\]/g, ''),
        metaDescription: hub?.description || subtitle,
        cta: 'Envoyer un message WhatsApp',
      },
    };
  });
}
