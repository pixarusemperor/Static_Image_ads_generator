import { NextRequest, NextResponse } from 'next/server';
import { listAssets } from '@/core/assets';
import { generateBatch, PlateCandidate } from '@/core/workbench/diversity';

export const dynamic = 'force-dynamic';

function neutralSafariPlates(): PlateCandidate[] {
  const palettes = [
    ['#1e1b4b', '#4c1d95'],
    ['#172554', '#0f766e'],
    ['#3b0764', '#831843'],
    ['#1f2937', '#4338ca'],
  ];
  return palettes.map(([from, to], index) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="1080" height="1350" fill="url(#g)"/></svg>`;
    return {
      plateId: `safari-neutral-${index + 1}`,
      filename: `safari-neutral-${index + 1}.svg`,
      url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    };
  });
}

function resolvePlatePool(
  brand: string,
  imageIds: string[],
  assets: ReturnType<typeof listAssets>
): PlateCandidate[] {
  const byId = new Map<string, (typeof assets)[number]>();
  for (const asset of assets) {
    byId.set(asset.id, asset);
    byId.set(asset.filename, asset);
  }

  const userPlates: PlateCandidate[] = [];
  for (const rawId of imageIds) {
    const id = String(rawId || '').trim();
    if (!id) continue;
    const asset = byId.get(id);
    if (asset) {
      const url = asset.url || '/templates/assets/subject_couple.png';
      userPlates.push({ plateId: `user:${asset.filename}`, filename: asset.filename, url });
    } else if (/^(data:image\/|\/|https?:\/\/)/.test(id)) {
      const shortId = id.startsWith('data:') ? `data:${id.length}:${id.slice(-24)}` : id;
      userPlates.push({ plateId: `user:${shortId}`, filename: shortId.slice(0, 80), url: id });
    }
  }

  const reusable = assets
    .filter((asset) => asset.reusable && asset.status !== 'blocked')
    .map((asset) => ({
      plateId: asset.filename,
      filename: asset.filename,
      url: asset.available === false && asset.source !== 'upload'
        ? '/templates/assets/subject_couple.png'
        : asset.url || '/templates/assets/subject_couple.png',
    }));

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
    const brandLower = brand.toLowerCase();
    const isSafari = brandLower.includes('safari');

    const assets = listAssets({ brand: isSafari ? 'Safari' : 'AZADI' });
    let platePool = resolvePlatePool(isSafari ? 'Safari' : 'AZADI', imageIds, assets);
    if (platePool.length === 0) {
      platePool = isSafari
        ? neutralSafariPlates()
        : [{ plateId: 'fallback-plate', url: '/templates/assets/subject_couple.png' }];
    }

    const result = generateBatch({
      brand,
      conceptText,
      imageIds,
      count: Number(count),
      platePool,
      approvedPrices,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Generation failed' },
      { status: 500 }
    );
  }
}
