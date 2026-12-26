import { NextRequest, NextResponse } from 'next/server';
import { listAssets } from '@/core/assets';
import { readVocDigest } from '@/core/hub';
import { extractPlateFilename } from '@/core/presets/plate-store';
import {
  generateBatch,
  neutralSafariPlates,
} from '@/core/workbench/diversity';
import type { DiversityGroupId, PlateCandidate } from '@/core/workbench/diversity';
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
        if (ref.dir) {
          const keyed = byId.get(`${ref.dir}/${extracted}`);
          if (keyed) return keyed;
        }
        return byId.get(extracted);
      }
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
  assets: ReturnType<typeof listAssets>,
  isSafari: boolean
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
    indexAsset(asset.filename, asset);
    if (asset.dir) indexAsset(`${asset.dir}/${asset.filename}`, asset);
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
        if (ref) {
          if (isSafari && ref.pathname.startsWith('/api/presets/plate/')) continue;
          if (ref.pathname === '/api/assets' && ref.file) {
            const fileLower = ref.file.toLowerCase();
            if (isSafari && fileLower.startsWith('azadi__')) continue;
            if (!isSafari && fileLower.startsWith('safari__')) continue;
          }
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
    let body: Record<string, unknown> = {};
    try {
      body = await request.json();
    } catch {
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
    let platePool = resolvePlatePool(imageIds, assets, isSafari);
    if (platePool.length === 0) {
      platePool = isSafari
        ? neutralSafariPlates()
        : [{ plateId: 'fallback-plate', url: '/templates/assets/subject_couple.png', status: 'clean' }];
    }

    const tasteSteering = getTasteSteering(brand);
    const vocDigest = readVocDigest(isSafari ? 'Safari' : 'AZADI');
    const vocHighlights = vocDigest.adSafeHooks.map((h) => h.hook).filter(Boolean);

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

    return NextResponse.json({
      success: true,
      ...result,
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
