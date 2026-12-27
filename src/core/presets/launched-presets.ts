import { readLaunchedAds } from '@/core/hub';
import { toStudioDesign } from '@/core/layers/to-studio-design';
import {
  buildLaunchedTemplateVariables,
  LAUNCHED_AD_FALLBACKS,
  LAUNCHED_TEMPLATE_MAP,
} from '@/core/mcp/catalog.mjs';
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

export function buildLaunchedAdPresets(brand = 'AZADI'): EditableLaunchedPreset[] {
  if (/safari/i.test(String(brand || ''))) {
    return [];
  }

  const hubPayload = readLaunchedAds('AZADI');
  const hubById = new Map(hubPayload.ads.map((ad) => [ad.id, ad]));

  return LAUNCHED_AD_FALLBACKS.map((fb) => {
    const hub = hubById.get(fb.id);
    const templateId = LAUNCHED_TEMPLATE_MAP[fb.id] || fb.templateId || 'ladbible-237';
    const visualUrl = hub?.visualUrl || hub?.thumbUrl || fb.fallbackVisual;
    const headline =
      hub?.headline && hub.headline !== 'URGENCE SIGNALEE'
        ? hub.headline
        : fb.headline;
    const subtitle = fb.subtitle;
    const priceXaf = hub?.priceXaf ?? fb.priceXaf;
    const volumeMl = hub?.volumeMl ?? fb.volumeMl;
    const copyText = hub?.copy || fb.copy;
    const variables = buildLaunchedTemplateVariables({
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
