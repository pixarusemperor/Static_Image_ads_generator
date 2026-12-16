import { NextRequest, NextResponse } from 'next/server';
import {
  getSandhaPresetById,
  getSandhaPresetPackMetadata,
  listSandhaPresets,
} from '@/core/presets/sandha-ladbible-237';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id');
  const pack = getSandhaPresetPackMetadata();

  if (id) {
    const ad = getSandhaPresetById(id);
    if (!ad) {
      return NextResponse.json({ error: `Unknown preset id "${id}"` }, { status: 404 });
    }
    return NextResponse.json({ pack, total: 1, ads: [ad] });
  }

  const ads = listSandhaPresets();
  return NextResponse.json({ pack, total: ads.length, ads });
}
