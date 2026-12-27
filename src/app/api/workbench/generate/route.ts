import { NextRequest, NextResponse } from 'next/server';
import { listAssets } from '@/core/assets';
import { readLaunchedAds, readVocDigest } from '@/core/hub';
import { extractPlateFilename } from '@/core/presets/plate-store';
import {
  generateBatch,
  neutralSafariPlates,
} from '@/core/workbench/diversity';
import type { DiversityGroupId, PlateCandidate } from '@/core/workbench/diversity';
import { diagnoseAd } from '@/core/workbench/diagnostics';
import { appendImagePromptQueue } from '@/core/workbench/image-queue';
import { getTasteSteering } from '@/core/workbench/taste';

export const dynamic = 'force-dynamic';

function parseLocalAssetRef(id: string): {
  pathname: string;
  dir: string;
  file: string;
} | null {
  try {
    const parsed = new URL(id, 'http://localhost');
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    const dir = parsed.searchParams.get('dir') || '';
    const file = parsed.searchParams.get('file') || '';
    return {
      pathname,
      dir: dir === 'root' ? '' : dir,
      file,
    };
  } catch {
    return null;
  }
}

function normalizedUrlKey(url: string): string | null {
  if (!/^(\/|https?:\/\/)/i.test(url)) return null;
  const ref = parseLocalAssetRef(url);
  if (!ref) return null;
  if (ref.pathname.startsWith('/api/presets/plate/')) {
    return `plate:${ref.dir}:${ref.pathname}`;
  }
  if (ref.pathname === '/api/assets' && ref.file) {
    return `asset:${ref.file}`;
  }
  return `url:${ref.pathname}`;
}

function lookupAttachedAsset(
  id: string,
  byId: Map<string, ReturnType<typeof listAssets>[number]>
): ReturnType<typeof listAssets>[number] | undefined {
  const direct = byId.get(id);
  if (direct) return direct;
  if (/^(\/|https?:\/\/)/i.test(id)) {
    const normKey = normalizedUrlKey(id);
    if (normKey) {
      const normalized = byId.get(normKey);
      if (normalized) return normalized;
    }
    const ref = parseLocalAssetRef(id);
    if (!ref) return undefined;
    if (ref.pathname.startsWith('/api/presets/plate/')) {
      const extracted = extractPlateFilename(ref.pathname);
      if (extracted) {
        const matched = ref.dir ? byId.get(`${ref.dir}/${extracted}`) : byId.get(extracted);
        if (matched && (matched.dir || '') === ref.dir) return matched;
      }
      return undefined;
    } else if (ref.pathname === '/api/assets' && ref.file) {
      return byId.get(ref.file) || byId.get(`upload-${ref.file}`);
    }
  }
  return undefined;
}

function assetPoolKey(asset: { dir?: string; filename: string }): string {
  return asset.dir ? `${asset.dir}/${asset.filename}` : asset.filename;
}

function resolvePlatePool(
  imageIds: string[],
  assets: ReturnType<typeof listAssets>
): PlateCandidate[] {
  const byId = new Map<string, (typeof assets)[number]>();
  const indexAsset = (key: string, asset: (typeof assets)[number]) => {
    if (!key) return;
    const existing = byId.get(key);
    if (!existing || (!existing.flagged && asset.flagged)) {
      byId.set(key, asset);
    }
  };
  for (const asset of assets) {
    indexAsset(asset.id, asset);
    if (!asset.dir) indexAsset(asset.filename, asset);
    else indexAsset(`${asset.dir}/${asset.filename}`, asset);
    if (asset.url) {
      indexAsset(asset.url, asset);
      const normKey = normalizedUrlKey(asset.url);
      if (normKey) indexAsset(normKey, asset);
    }
    if (asset.thumbUrl) {
      indexAsset(asset.thumbUrl, asset);
      const normKey = normalizedUrlKey(asset.thumbUrl);
      if (normKey) indexAsset(normKey, asset);
    }
  }

  const userPlates: PlateCandidate[] = [];
  const attachedKeys = new Set<string>();
  const attachedUrls = new Set<string>();
  for (const rawId of imageIds) {
    const id = String(rawId || '').trim();
    if (!id) continue;
    const asset = lookupAttachedAsset(id, byId);
    if (asset) {
      const key = assetPoolKey(asset);
      if (attachedKeys.has(key)) continue;
      const url = asset.url || asset.thumbUrl || '/templates/assets/subject_couple.png';
      attachedKeys.add(key);
      attachedUrls.add(id);
      const idNorm = normalizedUrlKey(id);
      if (idNorm) attachedUrls.add(idNorm);
      if (asset.url) attachedUrls.add(asset.url);
      if (asset.thumbUrl) attachedUrls.add(asset.thumbUrl);
      userPlates.push({
        plateId: `user:${key}`,
        filename: asset.filename,
        url,
        thumbUrl: asset.thumbUrl || url,
        status: asset.status,
        classification: asset.classification,
        flagged: asset.flagged,
        flagReason: asset.flagReason,
      });
    } else if (/^(data:image\/|\/|https?:\/\/)/i.test(id)) {
      if (/^(\/|https?:\/\/)/i.test(id)) {
        const ref = parseLocalAssetRef(id);
        if (ref && (ref.pathname.startsWith('/api/presets/plate/') || ref.pathname === '/api/assets')) {
          continue;
        }
      }
      const idNorm = normalizedUrlKey(id);
      if (attachedUrls.has(id) || (idNorm && attachedUrls.has(idNorm))) continue;
      attachedUrls.add(id);
      if (idNorm) attachedUrls.add(idNorm);
      const shortId = id.startsWith('data:') ? `data:${id.length}:${id.slice(-24)}` : id;
      userPlates.push({
        plateId: `user:${shortId}`,
        filename: shortId.slice(0, 80),
        url: id,
        thumbUrl: id,
        status: 'clean',
      });
    }
  }

  // Prefer fresh AGY & clean plates first, then launched/fade-baked reusable plates
  const rank = (asset: (typeof assets)[number]) => {
    if (asset.classification === 'fresh-agy') return 0;
    if (asset.status === 'clean') return 1;
    if (asset.classification === 'launched-ad') return 2;
    return 3;
  };

  const reusable = assets
    .filter((asset) => {
      if (!asset.reusable || asset.status === 'blocked' || asset.flagged) return false;
      if (!asset.url && !asset.thumbUrl) return false;
      if (attachedKeys.has(assetPoolKey(asset))) return false;
      if (asset.url && attachedUrls.has(asset.url)) return false;
      if (asset.thumbUrl && attachedUrls.has(asset.thumbUrl)) return false;
      return true;
    })
    .sort((a, b) => rank(a) - rank(b))
    .map((asset) => {
      const fallback = '/templates/assets/subject_couple.png';
      const url = asset.available === false && asset.source !== 'upload' ? fallback : asset.url || asset.thumbUrl || fallback;
      return {
        plateId: assetPoolKey(asset),
        filename: asset.filename,
        url,
        thumbUrl: asset.available === false && asset.source !== 'upload' ? fallback : asset.thumbUrl || url,
        status: asset.status,
        classification: asset.classification,
        flagged: asset.flagged,
        flagReason: asset.flagReason,
      };
    });

  return [...userPlates, ...reusable];
}

export async function POST(request: NextRequest) {
  try {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const brand = String(body.brand || 'AZADI · Sandha Oil');
    const conceptText = typeof body.conceptText === 'string' ? body.conceptText : '';
    const imageIds = Array.isArray(body.imageIds) ? body.imageIds.map(String) : [];
    const count = body.count ?? 6;
    const approvedPrices = Array.isArray(body.approvedPrices)
      ? body.approvedPrices.map(String)
      : undefined;
    const templateIds = Array.isArray(body.templateIds)
      ? body.templateIds.map(String).filter(Boolean)
      : undefined;
    const groups = Array.isArray(body.groups)
      ? (body.groups.map(String).filter(Boolean) as DiversityGroupId[])
      : undefined;
    const priceTier =
      body.priceTier === '50.000F' || body.priceTier === '10.000F' || body.priceTier === 'mixed'
        ? body.priceTier
        : 'mixed';
    const toneMode =
      body.toneMode === 'direct-2p' || body.toneMode === 'safe-3p' || body.toneMode === 'hybrid'
        ? body.toneMode
        : 'hybrid';
    const sceneMix =
      body.sceneMix === 'winner-remix' || body.sceneMix === 'new-scene' || body.sceneMix === 'mixed'
        ? body.sceneMix
        : 'mixed';
    const winnerPresetId = typeof body.winnerPresetId === 'string' ? body.winnerPresetId : undefined;

    const isSafari = brand.toLowerCase().includes('safari');
    const assets = listAssets({ brand: isSafari ? 'Safari' : 'AZADI', includeFlagged: true });
    let platePool = resolvePlatePool(imageIds, assets);
    if (platePool.length === 0) {
      platePool = isSafari
        ? neutralSafariPlates()
        : [{ plateId: 'fallback-plate', url: '/templates/assets/subject_couple.png', status: 'clean' }];
    }

    const tasteSteering = getTasteSteering(brand);
    const vocDigest = readVocDigest(isSafari ? 'Safari' : 'AZADI');
    const vocHighlights = vocDigest.adSafeHooks.map((h) => h.hook).filter(Boolean);
    const launchedAds = isSafari ? [] : readLaunchedAds('AZADI').ads;

    const result = generateBatch({
      brand,
      conceptText,
      imageIds,
      count: Number(count),
      platePool,
      approvedPrices,
      templateIds,
      groups,
      priceTier,
      toneMode,
      sceneMix,
      tasteSteering,
      vocHighlights,
      winnerPresetId,
    });

    // Enrich diagnostics with full batch + launched ads + Tier 1 cues
    const enrichedVariants = result.variants.map((variant) => {
      const diagnostics = diagnoseAd(variant as unknown as Record<string, unknown>, {
        brand,
        batchVariants: result.variants as unknown as Array<Record<string, unknown>>,
        launchedAds: launchedAds as unknown as Array<Record<string, unknown>>,
        brainCues: isSafari ? [] : vocHighlights.slice(0, 20),
        approvedPrices,
      });
      return {
        ...variant,
        diagnostics,
        bundle: {
          ...variant.bundle,
          diagnostics,
        },
        status: variant.compliance.blocked || diagnostics.status === 'fail' ? ('Blocked' as const) : variant.status,
      };
    });

    const pendingImagePrompts = result.prompts.map((p) => ({
      brand: isSafari ? 'Safari' : 'AZADI',
      variantId: p.variantId,
      avatar: p.avatar,
      angle: p.angle,
      scene: p.scene,
      prompt: p.prompt,
    }));

    let queuedPrompts: unknown[] = pendingImagePrompts;
    if (body.queueImagePrompts !== false && pendingImagePrompts.length > 0) {
      try {
        queuedPrompts = appendImagePromptQueue(pendingImagePrompts);
      } catch {
        // non-fatal if state dir is read-only
      }
    }

    return NextResponse.json({
      success: true,
      ...result,
      variants: enrichedVariants,
      pendingImagePrompts: queuedPrompts,
      tasteSteering: {
        topKeptAngles: tasteSteering.topKeptAngles,
        topKeptTemplates: tasteSteering.topKeptTemplates,
        topKilledAngles: tasteSteering.topKilledAngles,
        topKilledTemplates: tasteSteering.topKilledTemplates,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Generation failed' },
      { status: 500 }
    );
  }
}
