import { NextRequest, NextResponse } from 'next/server';
import {
  getSandhaPresetById,
  getSandhaPresetPackMetadata,
  listSandhaPresets,
} from '@/core/presets/sandha-ladbible-237';
import { buildLaunchedAdPresets } from '@/core/presets/launched-presets';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id');
  const brand = request.nextUrl.searchParams.get('brand') || 'AZADI';
  const isSafari = /safari/i.test(brand);
  const pack = getSandhaPresetPackMetadata();

  if (id) {
    if (isSafari) {
      return NextResponse.json({ error: `Preset "${id}" not available in Safari workspace (Q49)` }, { status: 404 });
    }
    const launched = buildLaunchedAdPresets('AZADI');
    const launchedHit = launched.find((p) => p.id === id || p.id === `launched:${id}`);
    if (launchedHit) {
      return NextResponse.json({ pack, total: 1, ads: [launchedHit], launchedPresets: [launchedHit] });
    }
    const ad = getSandhaPresetById(id);
    if (!ad) {
      return NextResponse.json({ error: `Unknown preset id "${id}"` }, { status: 404 });
    }
    return NextResponse.json({ pack, total: 1, ads: [ad], launchedPresets: [] });
  }

  if (isSafari) {
    return NextResponse.json({ pack: { ...pack, total: 0 }, total: 0, ads: [], launchedPresets: [] });
  }

  const ads = listSandhaPresets();
  const launchedPresets = buildLaunchedAdPresets('AZADI');
  return NextResponse.json({
    pack,
    total: ads.length,
    ads,
    launchedPresets,
    launchedTotal: launchedPresets.length,
  });
}
