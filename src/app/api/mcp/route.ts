import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getConfiguredApiKey, verifyBearerApiKey } from '@/lib/auth';
import { listAssets } from '@/core/assets';
import { extractContractFromAST } from '@/core/contracts/extractor';
import { importOpenDesignAsTemplate } from '@/core/contracts/opendesign-importer';
import { createStudioDesign, getStudioDesign, listStudioDesigns } from '@/core/database/studio';
import { getHubDir, readLaunchedAds, readReviews, readVocDigest, upsertReview } from '@/core/hub';
import {
  buildSoftwareCapabilities,
  createJsonRpcError,
  createJsonRpcResult,
  LAUNCHED_AD_FALLBACKS,
  lookupMysteryObject,
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_INFO,
  MCP_SERVER_INSTRUCTIONS,
  MCP_TOOLS,
  TEMPLATE_CATALOG_META,
} from '@/core/mcp/catalog.mjs';
import { orchestrateCampaign, type OrchestrationPayload } from '@/core/orchestration';
import { buildLaunchedAdPresets } from '@/core/presets/launched-presets';
import { getSandhaPresetById, SANDHA_PRESET_PACK } from '@/core/presets/sandha-ladbible-237';
import { renderAdToPng } from '@/core/renderer/engine';
import { adaptContentToTemplate } from '@/core/templates/adapter';
import { getTemplateContract, TEMPLATE_CONTRACTS, validateTemplatePayload } from '@/core/templates/contracts';
import { getDynamicTemplate } from '@/core/templates/storage';
import { diagnoseAd, type DiagnoseContext } from '@/core/workbench/diagnostics';
import { generateBatch, neutralSafariPlates } from '@/core/workbench/diversity';
import type { DiversityGroupId } from '@/core/workbench/diversity';
import { appendImagePromptQueue, readImagePromptQueue, validateAndSavePlate } from '@/core/workbench/image-queue';
import { getTasteSteering } from '@/core/workbench/taste';
import { POST as deconstructPost } from '@/app/api/templates/deconstruct/route';

export const dynamic = 'force-dynamic';

function textResult(obj: unknown) {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] };
}

function resolvePresetForRender(presetId: string, brand?: string): { templateId: string; variables: Record<string, unknown> } {
  const isSafari = /safari/i.test(String(brand || ''));
  const sandhaPreset = getSandhaPresetById(presetId);
  if (sandhaPreset) {
    if (isSafari) throw new Error(`Q49 violation: Sandha preset "${presetId}" cannot be rendered for Safari.`);
    return {
      templateId: sandhaPreset.templateId || SANDHA_PRESET_PACK.templateId,
      variables: sandhaPreset.variables as Record<string, unknown>,
    };
  }
  const normalized = presetId.startsWith('launched:') ? presetId : `launched:${presetId}`;
  const launchedPreset = buildLaunchedAdPresets('AZADI').find((p) => p.id === normalized || p.id === presetId);
  if (launchedPreset) {
    if (isSafari) throw new Error(`Q49 violation: launched preset "${presetId}" cannot be rendered for Safari.`);
    return {
      templateId: launchedPreset.templateId,
      variables: launchedPreset.variables,
    };
  }
  throw new Error(`Unknown presetId "${presetId}"`);
}

function readBrainIndexSafe(): Record<string, unknown> | null {
  try {
    const file = path.join(getHubDir(), 'brain-index.json');
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function handleToolCall(name: string, args: Record<string, unknown>) {
  switch (name) {
    case 'get_software_capabilities':
      return textResult(buildSoftwareCapabilities(String(args.brand || 'AZADI')));

    case 'get_sandha_brain': {
      const brand = String(args.brand || 'AZADI');
      if (/safari/i.test(brand)) {
        return textResult({
          brand,
          source: 'isolated-q49',
          brainIndex: null,
          vocDigest: null,
          launchedAds: [],
          tasteSteering: getTasteSteering('Safari'),
          note: 'Q49 strict isolation: Safari never receives AZADI/Sandha brain context.',
        });
      }
      const tier = String(args.tier || 'all');
      const query = String(args.query || '').trim().toLowerCase();
      const brainIndex = readBrainIndexSafe();
      const vocDigest = readVocDigest('AZADI');
      const launched = readLaunchedAds('AZADI');
      const launchedSource = launched.ads.length > 0 ? launched.ads : LAUNCHED_AD_FALLBACKS;
      const filteredLaunched = query
        ? launchedSource.filter((a) => JSON.stringify(a).toLowerCase().includes(query))
        : launchedSource;
      const hooks = query
        ? vocDigest.adSafeHooks.filter((h) => JSON.stringify(h).toLowerCase().includes(query))
        : vocDigest.adSafeHooks;
      const objections = query
        ? vocDigest.objections.filter((o) => JSON.stringify(o).toLowerCase().includes(query))
        : vocDigest.objections;
      return textResult({
        brand: 'AZADI',
        tier,
        query: query || null,
        sourcesPresent: {
          brainIndex: Boolean(brainIndex),
          vocDigest: vocDigest.source === 'hub',
          launchedAds: launched.source === 'hub',
        },
        brainIndex: brainIndex
          ? tier === 'all'
            ? brainIndex
            : {
                schemaVersion: brainIndex.schemaVersion,
                productKey: brainIndex.productKey,
                market: brainIndex.market,
                tier: (brainIndex.tiers as Record<string, unknown> | undefined)?.[`tier${tier}`] || [],
                avatars: brainIndex.avatars,
                angles: brainIndex.angles,
                necessaryBeliefs: brainIndex.necessaryBeliefs,
                offerTruth: brainIndex.offerTruth,
                winnerPatterns: brainIndex.winnerPatterns,
                copywritingRubric: brainIndex.copywritingRubric,
              }
          : null,
        launchedAdsCount: filteredLaunched.length,
        launchedAds: filteredLaunched,
        vocDigest: {
          adSafeHooks: hooks.slice(0, 30),
          objections: objections.slice(0, 20),
          topCities: vocDigest.topCities.slice(0, 15),
        },
        tasteSteering: getTasteSteering('AZADI'),
      });
    }

    case 'diagnose_ad': {
      const variant = (args.variant && typeof args.variant === 'object' ? args.variant : {}) as Record<string, unknown>;
      const context: DiagnoseContext =
        args.context && typeof args.context === 'object' ? { ...(args.context as DiagnoseContext) } : {};
      if (!context.launchedAds && !/safari/i.test(String(variant.brand || context.brand || 'AZADI'))) {
        const launched = readLaunchedAds('AZADI');
        context.launchedAds = (launched.ads.length > 0
          ? launched.ads
          : LAUNCHED_AD_FALLBACKS) as unknown as Array<Record<string, unknown>>;
      }
      return textResult(diagnoseAd(variant, context));
    }

    case 'upload_plate': {
      const result = validateAndSavePlate({
        filename: String(args.filename || ''),
        base64: String(args.base64 || ''),
        mimeType: String(args.mimeType || ''),
        brand: typeof args.brand === 'string' ? args.brand : 'AZADI',
        tags: Array.isArray(args.tags) ? args.tags.map(String) : undefined,
        angle: typeof args.angle === 'string' ? args.angle : undefined,
        scene: typeof args.scene === 'string' ? args.scene : undefined,
        avatar: typeof args.avatar === 'string' ? args.avatar : undefined,
        fulfillQueueId: typeof args.fulfillQueueId === 'string' ? args.fulfillQueueId : undefined,
      });
      return textResult({ success: true, ...result });
    }

    case 'get_image_prompt_queue': {
      const status = String(args.status || 'pending');
      const brand = args.brand ? String(args.brand) : undefined;
      const items = readImagePromptQueue({ status, brand });
      return textResult({ status, total: items.length, items });
    }

    case 'list_templates': {
      let list = Object.values(TEMPLATE_CATALOG_META);
      if (args.category && args.category !== 'all') {
        const category = String(args.category);
        list = list.filter((t) => t.category === category);
      }
      return textResult({ count: list.length, templates: list });
    }

    case 'get_template_details': {
      const id = String(args.templateId || '');
      const contract = TEMPLATE_CONTRACTS[id];
      const enriched = TEMPLATE_CATALOG_META[id];
      if (!contract && !enriched) throw new Error(`Template "${id}" not found.`);
      return textResult({ ...(enriched || {}), ...(contract || {}) });
    }

    case 'validate_template_payload':
      return textResult(
        validateTemplatePayload(
          String(args.templateId || ''),
          (args.variables && typeof args.variables === 'object' ? args.variables : {}) as Record<string, unknown>
        )
      );

    case 'validate_ad_copy': {
      const brand = String(args.brand || 'AZADI');
      const diagnosis = diagnoseAd({
        brand,
        copy: {
          headline: String(args.headline || ''),
          primaryText: `${String(args.subtitle || '')}\n\n${String(args.body || '')}`,
          cta: String(args.cta || ''),
        },
        variables: { badgeText: String(args.priceBadge || '') },
      });
      return textResult({
        copyScore: diagnosis.overallScore,
        status: diagnosis.status,
        warnings: diagnosis.warnings,
        hardBlocks: diagnosis.hardBlocks,
        suggestions: diagnosis.fixes,
      });
    }

    case 'list_launched_ads': {
      const brand = String(args.brand || 'AZADI');
      if (/safari/i.test(brand)) return textResult({ brand, source: 'isolated-q49', total: 0, ads: [], presets: [] });
      const payload = readLaunchedAds('AZADI');
      const presets = buildLaunchedAdPresets('AZADI');
      return textResult({ brand, ...payload, total: payload.ads.length || presets.length, presets });
    }

    case 'list_raw_plates': {
      const brand = String(args.brand || 'AZADI');
      const limit = Math.max(1, Math.min(200, Number(args.limit || 50)));
      const assets = listAssets({
        brand,
        classification: typeof args.classification === 'string' ? args.classification : undefined,
        includeFlagged: Boolean(args.includeFlagged),
      });
      return textResult({ brand, total: assets.length, returned: Math.min(limit, assets.length), assets: assets.slice(0, limit) });
    }

    case 'search_sandha_context': {
      const query = String(args.query || '').trim().toLowerCase();
      const limit = Math.max(1, Math.min(50, Number(args.limit || 15)));
      const voc = readVocDigest('AZADI');
      const matches: Array<Record<string, unknown>> = [];
      for (const h of voc.adSafeHooks) if (JSON.stringify(h).toLowerCase().includes(query)) matches.push({ type: 'hook', ...h });
      for (const o of voc.objections) if (JSON.stringify(o).toLowerCase().includes(query)) matches.push({ type: 'objection', ...o });
      for (const f of voc.faqCsvPairs) if (JSON.stringify(f).toLowerCase().includes(query)) matches.push({ type: 'faq', ...f });
      for (const l of voc.customerLanguage) if (JSON.stringify(l).toLowerCase().includes(query)) matches.push({ type: 'customer_language', ...l });
      for (const c of voc.topCities) if (JSON.stringify(c).toLowerCase().includes(query)) matches.push({ type: 'city', ...c });
      return textResult({ query, totalMatches: matches.length, matches: matches.slice(0, limit) });
    }

    case 'generate_diverse_variants': {
      const brand = String(args.brand || 'AZADI · Sandha Oil');
      const isSafari = /safari/i.test(brand);
      const assets = listAssets({ brand: isSafari ? 'Safari' : 'AZADI', includeFlagged: false });
      const platePool = isSafari
        ? neutralSafariPlates()
        : assets
            .filter((a) => a.reusable && a.url)
            .map((a) => ({
              plateId: a.dir ? `${a.dir}/${a.filename}` : a.filename,
              filename: a.filename,
              url: a.url,
              thumbUrl: a.thumbUrl,
              status: a.status,
              classification: a.classification,
              flagged: a.flagged,
            }));
      const result = generateBatch({
        brand,
        conceptText: String(args.conceptText || ''),
        count: Number(args.count || 10),
        platePool: platePool.length > 0 ? platePool : undefined,
        templateIds: Array.isArray(args.templateIds) ? args.templateIds.map(String) : undefined,
        groups: Array.isArray(args.groups) ? (args.groups.map(String) as DiversityGroupId[]) : undefined,
        priceTier: args.priceTier === '50.000F' || args.priceTier === '10.000F' ? args.priceTier : 'mixed',
        toneMode: args.toneMode === 'direct-2p' || args.toneMode === 'safe-3p' ? args.toneMode : 'hybrid',
        sceneMix: args.sceneMix === 'winner-remix' || args.sceneMix === 'new-scene' ? args.sceneMix : 'mixed',
        tasteSteering: getTasteSteering(brand),
        vocHighlights: isSafari ? [] : readVocDigest('AZADI').adSafeHooks.map((h) => h.hook).filter(Boolean),
      });
      const pendingImagePrompts = appendImagePromptQueue(
        result.prompts.map((p) => ({
          brand: isSafari ? 'Safari' : 'AZADI',
          variantId: p.variantId,
          avatar: p.avatar,
          angle: p.angle,
          scene: p.scene,
          prompt: p.prompt,
        }))
      );
      return textResult({ success: true, ...result, pendingImagePrompts });
    }

    case 'list_studio_designs':
      return textResult(await listStudioDesigns({ includeCanvas: Boolean(args.full) }));

    case 'create_canvas_design':
      return textResult(
        await createStudioDesign({
          name: String(args.name || 'Untitled Design'),
          width: Number(args.width || 1080),
          height: Number(args.height || 1080),
          canvas_json: typeof args.canvas_json === 'string' ? args.canvas_json : undefined,
          bundle:
            args.bundle && typeof args.bundle === 'object' && !Array.isArray(args.bundle)
              ? (args.bundle as Record<string, unknown>)
              : undefined,
        })
      );

    case 'record_review': {
      const id = String(args.id || '').trim();
      const status = String(args.status || '').toLowerCase() as 'approved' | 'revise' | 'rejected' | 'pending';
      if (!id || !['approved', 'revise', 'rejected', 'pending'].includes(status)) {
        throw new Error('record_review requires id and status (approved|revise|rejected|pending).');
      }
      return textResult({
        success: true,
        ...upsertReview({
          id,
          status,
          note: typeof args.note === 'string' ? args.note : undefined,
          brand: typeof args.brand === 'string' ? args.brand : 'AZADI',
        }),
      });
    }

    case 'export_approved_batch': {
      const brand = String(args.brand || 'AZADI');
      const targetIsSafari = /safari/i.test(brand);
      const { reviews } = readReviews();
      const approved = Object.entries(reviews)
        .filter(([, e]) => e && e.status === 'approved' && /safari/i.test(String(e.brand || '')) === targetIsSafari)
        .map(([id, e]) => ({ id, ...e }));
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csvLines = ['id,status,note,updatedAt', ...approved.map((r) => [r.id, r.status, r.note || '', r.updatedAt || ''].map(esc).join(','))];
      return textResult({
        brand,
        exportedAt: new Date().toISOString(),
        approvedCount: approved.length,
        approved,
        copyCsv: csvLines.join('\n') + '\n',
      });
    }

    case 'iterate_launched_ad': {
      const adId = String(args.adId || '').trim();
      const launched = readLaunchedAds('AZADI').ads;
      const target = (launched.length > 0 ? launched : LAUNCHED_AD_FALLBACKS).find(
        (a) => a.id === adId || String(a.postNumber) === adId
      );
      if (!target) throw new Error(`Launched ad "${adId}" not found.`);
      return handleToolCall('generate_diverse_variants', {
        brand: 'AZADI · Sandha Oil',
        conceptText: `Variante inspirée de ${target.label}: ${target.copy.split('\n')[0]}`,
        count: Number(args.count || 10),
        templateIds: args.templateIds,
        groups: args.groups,
        priceTier: target.priceXaf === 10000 ? '10.000F' : '50.000F',
      });
    }

    case 'render_ad': {
      let templateId = typeof args.templateId === 'string' && args.templateId.trim() ? args.templateId.trim() : undefined;
      const presetId = typeof args.presetId === 'string' && args.presetId.trim() ? args.presetId.trim() : undefined;
      const brand = typeof args.brand === 'string' ? args.brand : undefined;
      let presetVars: Record<string, unknown> = {};
      if (presetId) {
        const resolved = resolvePresetForRender(presetId, brand);
        presetVars = resolved.variables;
        templateId = templateId || resolved.templateId;
      }
      if (!templateId) throw new Error('templateId or presetId is required.');
      const incoming = args.variables && typeof args.variables === 'object' ? (args.variables as Record<string, unknown>) : {};
      const rendered = await renderAdToPng(templateId, { ...presetVars, ...incoming }, {
        uploadToR2: Boolean(args.uploadToR2),
      });
      const base64Url = `data:image/png;base64,${rendered.pngBuffer.toString('base64')}`;
      return textResult({
        status: 'success',
        success: true,
        templateId,
        presetId: presetId || null,
        width: rendered.width,
        height: rendered.height,
        dimensions: { width: rendered.width, height: rendered.height },
        r2Url: rendered.r2Url || null,
        dataUrl: base64Url,
        imageBase64: base64Url,
        hasBase64Preview: true,
      });
    }

    case 'batch_render_campaign': {
      const manifest = Array.isArray(args.manifest) ? (args.manifest as Array<Record<string, unknown>>) : [];
      const results: Array<Record<string, unknown>> = [];
      let successful = 0;
      for (let i = 0; i < manifest.length; i += 1) {
        const item = manifest[i] || {};
        let tpl = typeof item.templateId === 'string' && item.templateId.trim() ? item.templateId.trim() : undefined;
        const presetId = typeof item.presetId === 'string' && item.presetId.trim() ? item.presetId.trim() : undefined;
        let presetVars: Record<string, unknown> = {};
        try {
          if (presetId) {
            const itemBrand = typeof item.brand === 'string' ? item.brand : typeof args.brand === 'string' ? args.brand : undefined;
            const resolved = resolvePresetForRender(presetId, itemBrand);
            presetVars = resolved.variables;
            tpl = tpl || resolved.templateId;
          }
          if (!tpl) throw new Error('templateId or presetId is required.');
          const incoming = item.variables && typeof item.variables === 'object' ? (item.variables as Record<string, unknown>) : {};
          const rendered = await renderAdToPng(tpl, { ...presetVars, ...incoming }, {
            uploadToR2: Boolean(item.uploadToR2),
          });
          successful += 1;
          results.push({
            index: i + 1,
            templateId: tpl,
            presetId: presetId || null,
            status: 'rendered',
            dimensions: { width: rendered.width, height: rendered.height },
            r2Url: rendered.r2Url || null,
          });
        } catch (err) {
          results.push({
            index: i + 1,
            templateId: tpl || null,
            status: 'failed',
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      return textResult({ successful, totalRequested: manifest.length, batch: results });
    }

    case 'extract_template_contract': {
      const templateId = typeof args.templateId === 'string' ? args.templateId.trim() : '';
      if (templateId) {
        const builtIn = getTemplateContract(templateId);
        if (builtIn) {
          return textResult({ success: true, source: 'built_in', contract: builtIn, defaultVariables: {}, diagnostics: [] });
        }
        const dynamicTemplate = await getDynamicTemplate(templateId);
        if (dynamicTemplate) {
          return textResult({
            success: true,
            source: 'dynamic_storage',
            contract: dynamicTemplate.contract,
            defaultVariables: dynamicTemplate.defaultVariables,
            diagnostics: [],
          });
        }
        throw new Error(`Template not found: "${templateId}"`);
      }
      const rawAst = args.payload || args.sourceAst || args.ast || args.layers;
      if (!rawAst) {
        throw new Error('Missing input. Provide "sourceAst" (or "payload", "ast", "layers") or "templateId".');
      }
      const extraction = extractContractFromAST(rawAst, {
        templateName: typeof args.name === 'string' ? args.name : undefined,
        canvasWidth: typeof args.canvasWidth === 'number' ? args.canvasWidth : 1080,
        canvasHeight: typeof args.canvasHeight === 'number' ? args.canvasHeight : 1080,
      });
      return textResult({
        success: true,
        source: 'ast_extracted',
        contract: extraction.contract,
        defaultVariables: extraction.defaultVariables,
        diagnostics: extraction.diagnostics,
      });
    }

    case 'create_template_from_image': {
      const req = new NextRequest('http://localhost/api/templates/deconstruct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-SuperAds-Source': 'mcp' },
        body: JSON.stringify(args),
      });
      const res = await deconstructPost(req);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return textResult(data);
    }

    case 'orchestrate_campaign_creatives': {
      const payload = args as unknown as OrchestrationPayload;
      if (!payload.campaignName) throw new Error('Missing "campaignName".');
      if (!payload.product?.name) throw new Error('Missing "product.name".');
      if (!Array.isArray(payload.targetTemplates) || payload.targetTemplates.length === 0) {
        throw new Error('targetTemplates must be a non-empty array of template IDs.');
      }
      return textResult(await orchestrateCampaign(payload));
    }

    case 'get_mystery_object_recommendation': {
      const category = String(args.category || '');
      return textResult({ query: category, ...lookupMysteryObject(category) });
    }

    case 'adapt_copy_to_template': {
      const templateId = String(args.templateId || '').trim();
      if (!templateId) throw new Error('Missing "templateId".');
      const contract = getTemplateContract(templateId);
      if (!contract) throw new Error(`Unknown templateId: "${templateId}"`);
      const rawContent = args.rawContent && typeof args.rawContent === 'object' ? (args.rawContent as Record<string, unknown>) : {};
      const result = adaptContentToTemplate(templateId, rawContent, contract);
      return textResult({
        success: true,
        templateId,
        variables: result.variables,
        adaptations: result.adaptations,
        warnings: result.warnings,
        missingMandatory: result.missingMandatory,
      });
    }

    case 'export_canvas_as_template': {
      const name = String(args.templateName || args.name || '').trim();
      const designId = typeof args.designId === 'string' && args.designId.trim() ? args.designId.trim() : undefined;
      let canvasJson = typeof args.canvasJson === 'string' ? args.canvasJson : '';
      let width = typeof args.width === 'number' ? args.width : 1080;
      let height = typeof args.height === 'number' ? args.height : 1080;
      if (!canvasJson && designId) {
        const design = await getStudioDesign(designId);
        if (!design) throw new Error(`Studio design "${designId}" not found.`);
        canvasJson = design.canvas_json;
        width = design.width;
        height = design.height;
      }
      if (!name || !canvasJson) {
        throw new Error('templateName and canvasJson (or valid designId) are required.');
      }
      const allowedCategories = new Set([
        'direct-response',
        'publisher',
        'social',
        'recruitment',
        'typographic',
      ]);
      const category =
        typeof args.category === 'string' && allowedCategories.has(args.category)
          ? (args.category as 'direct-response' | 'publisher' | 'social' | 'recruitment' | 'typographic')
          : 'direct-response';
      const result = await importOpenDesignAsTemplate({
        id: typeof args.id === 'string' ? args.id : undefined,
        name,
        canvasJson,
        category,
        width,
        height,
        thumbnailUrl: typeof args.thumbnailUrl === 'string' ? args.thumbnailUrl : undefined,
      });
      return textResult({
        success: true,
        templateId: result.templateId,
        name: result.name,
        layerCount: result.layers.length,
        contract: result.contract,
        defaultVariables: result.defaultVariables,
      });
    }

    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

export async function POST(request: NextRequest) {
  // FAIL-CLOSED 401: reject when SUPERADS_MCP_API_KEY is unset OR Bearer mismatches
  if (!getConfiguredApiKey() || !verifyBearerApiKey(request.headers.get('authorization'))) {
    return NextResponse.json(
      createJsonRpcError(null, -32001, 'Unauthorized: valid SUPERADS_MCP_API_KEY Bearer token required'),
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(createJsonRpcError(null, -32700, 'Parse error'), { status: 400 });
  }

  if (!body || typeof body !== 'object' || body.jsonrpc !== '2.0') {
    return NextResponse.json(createJsonRpcError(body?.id ?? null, -32600, 'Invalid Request'), { status: 400 });
  }

  const { id, method, params } = body;
  if (id === undefined && String(method || '').startsWith('notifications/')) {
    return new NextResponse(null, { status: 202 });
  }

  try {
    switch (method) {
      case 'initialize':
        return NextResponse.json(
          createJsonRpcResult(id, {
            protocolVersion: MCP_PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: MCP_SERVER_INFO,
            instructions: MCP_SERVER_INSTRUCTIONS,
          })
        );
      case 'ping':
        return NextResponse.json(createJsonRpcResult(id, {}));
      case 'tools/list':
        return NextResponse.json(createJsonRpcResult(id, { tools: MCP_TOOLS }));
      case 'tools/call': {
        const p = (params && typeof params === 'object' ? params : {}) as Record<string, unknown>;
        const toolName = String(p.name || '');
        const toolArgs = (p.arguments && typeof p.arguments === 'object' ? p.arguments : {}) as Record<string, unknown>;
        try {
          const result = await handleToolCall(toolName, toolArgs);
          return NextResponse.json(createJsonRpcResult(id, result));
        } catch (err) {
          return NextResponse.json(
            createJsonRpcResult(id, {
              isError: true,
              content: [{ type: 'text', text: `Tool "${toolName}" failed: ${err instanceof Error ? err.message : String(err)}` }],
            })
          );
        }
      }
      default:
        return NextResponse.json(createJsonRpcError(id, -32601, `Method not found: ${method}`));
    }
  } catch (err) {
    return NextResponse.json(
      createJsonRpcError(id, -32603, err instanceof Error ? err.message : 'Internal error'),
      { status: 500 }
    );
  }
}
