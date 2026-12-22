import { NextRequest, NextResponse } from 'next/server';
import { FONT_CATALOG, getFontBuffer, listFontFamilies } from '@/core/layers/fonts';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const family = params.get('family');

  if (!family) {
    return NextResponse.json({
      families: listFontFamilies(),
      coreFonts: ['Anton', 'Inter', 'Lato'],
      fonts: FONT_CATALOG.map(({ family: f, slug, weight, style, fallback }) => ({
        family: f,
        slug,
        weight,
        style,
        fallback,
        url: `/api/fonts?family=${encodeURIComponent(f)}&weight=${weight}&style=${style}`,
      })),
    });
  }

  const known = listFontFamilies().some((name) => name.toLowerCase() === family.trim().toLowerCase());
  if (!known) {
    return NextResponse.json({ error: `Unknown font family "${family}"` }, { status: 404 });
  }

  try {
    const resolved = await getFontBuffer(family, {
      weight: params.get('weight') || '400',
      style: params.get('style') || 'normal',
    });
    return new NextResponse(new Uint8Array(resolved.buffer), {
      status: 200,
      headers: {
        'Content-Type': 'font/ttf',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Font-Source': resolved.fallback ? `fallback:${resolved.family}` : resolved.source,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to resolve font' },
      { status: 500 }
    );
  }
}
