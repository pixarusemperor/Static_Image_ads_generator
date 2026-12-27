import { NextResponse } from 'next/server';
import { TEMPLATES_REGISTRY, TEMPLATE_CATEGORIES } from '@/components/templates/template-registry';
import { defaultTemplatesData } from '@/components/templates/template-defaults';
import { TEMPLATE_CONTRACTS } from '@/core/templates/contracts';
import { listDynamicTemplates } from '@/core/templates/storage';
import { SEED_TEMPLATES } from '@/core/database/studio';
import { TEMPLATE_CATALOG_META } from '@/core/mcp/catalog.mjs';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  const staticTemplates = TEMPLATES_REGISTRY.map((meta) => {
    const defaults = defaultTemplatesData[meta.id] || {};
    const contract = TEMPLATE_CONTRACTS[meta.id];
    const enriched = TEMPLATE_CATALOG_META[meta.id];

    return {
      ...meta,
      group: enriched?.group || meta.group,
      exactSlots: enriched?.exactSlots || (contract?.elements || []).map((e) => e.key),
      idealFor: enriched?.idealFor || contract?.bestUseCase || meta.description,
      maxHeadlineWords: enriched?.maxHeadlineWords ?? 12,
      exampleAngle: enriched?.exampleAngle || 'direct-response',
      bestUseCase: contract?.bestUseCase || meta.description,
      recommendedNiches: contract?.recommendedNiches || [],
      funnelStage: contract?.funnelStage || 'All-Stages',
      conversionRationale: contract?.conversionRationale || '',
      defaultVariables: defaults,
      elements: contract?.elements || [],
    };
  });

  const studioTemplates = SEED_TEMPLATES.map((st) => {
    const enriched = TEMPLATE_CATALOG_META[st.id];
    return {
      id: st.id,
      name: st.name,
      category: st.category,
      group: enriched?.group || 'studio',
      dimensions: { width: st.width, height: st.height },
      exactSlots: enriched?.exactSlots || [],
      idealFor: enriched?.idealFor || 'Neutral Studio starter template.',
      maxHeadlineWords: enriched?.maxHeadlineWords ?? 16,
      exampleAngle: enriched?.exampleAngle || 'social-proof-quote',
      isStudioStarter: true,
    };
  });

  // Load dynamically stored templates from R2 / memory / disk
  const dynamicList = await listDynamicTemplates();
  const dynamicTemplates = dynamicList.map((dt) => ({
    id: dt.id,
    name: dt.name,
    description: dt.contract?.bestUseCase || 'Custom dynamic ad template',
    category: dt.category || 'custom',
    group: 'flyer-custom',
    dimensions: dt.dimensions || { width: 1080, height: 1080 },
    exactSlots: (dt.contract?.elements || []).map((e) => e.key),
    idealFor: dt.contract?.bestUseCase || 'Custom dynamic ad template',
    maxHeadlineWords: 12,
    exampleAngle: 'custom-composition',
    bestUseCase: dt.contract?.bestUseCase || 'Custom dynamic ad template',
    recommendedNiches: dt.contract?.recommendedNiches || ['E-commerce', 'General'],
    funnelStage: dt.contract?.funnelStage || 'Problem-Aware',
    conversionRationale: dt.contract?.conversionRationale || '',
    defaultVariables: dt.defaultVariables || {},
    elements: dt.contract?.elements || [],
    isDynamic: true,
  }));

  const allTemplates = [...staticTemplates, ...dynamicTemplates];

  return NextResponse.json({
    templates: allTemplates,
    studioTemplates,
    categories: TEMPLATE_CATEGORIES,
    total: allTemplates.length,
  });
}
