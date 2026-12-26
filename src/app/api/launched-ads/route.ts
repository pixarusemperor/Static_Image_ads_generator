import { NextRequest, NextResponse } from 'next/server';
import { readLaunchedAds } from '@/core/hub';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const brand = request.nextUrl.searchParams.get('brand') || 'AZADI';
  const payload = readLaunchedAds(brand);
  return NextResponse.json({
    brand,
    ...payload,
    total: payload.ads.length,
  });
}
