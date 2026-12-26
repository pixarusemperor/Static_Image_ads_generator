import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import {
  resolvePlateFile,
  sanitizePlateDir,
  sanitizePlateFilename,
} from '@/core/presets/plate-store';

export const dynamic = 'force-dynamic';

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename: rawFilename } = await context.params;
  let decoded = rawFilename;
  try {
    decoded = decodeURIComponent(rawFilename);
  } catch {
    return NextResponse.json({ error: 'Invalid plate filename' }, { status: 400 });
  }

  const filename = sanitizePlateFilename(decoded);
  if (!filename) {
    return NextResponse.json({ error: 'Invalid plate filename' }, { status: 400 });
  }

  const rawDir = request.nextUrl.searchParams.get('dir');
  const cleanDir = sanitizePlateDir(rawDir);
  if (cleanDir === null) {
    return NextResponse.json({ error: 'Invalid plate directory' }, { status: 400 });
  }

  const wantPreview = request.nextUrl.searchParams.get('preview') === '1';
  const wantThumb = !wantPreview && request.nextUrl.searchParams.get('thumb') === '1';
  const resolved = resolvePlateFile(filename, { dir: cleanDir, thumb: wantThumb, preview: wantPreview });
  if (!resolved) {
    return NextResponse.json({ error: `Plate "${filename}" not found` }, { status: 404 });
  }

  const variant = resolved.isPreview
    ? 'preview-webp'
    : resolved.isThumb
      ? 'thumb-webp'
      : 'original';
  const isVariantFallback =
    (wantPreview || wantThumb) &&
    cleanDir !== 'previews' &&
    cleanDir !== 'thumbs' &&
    variant === 'original';
  const cacheControl = isVariantFallback ? 'public, max-age=300' : IMMUTABLE_CACHE;

  const ifNoneMatch = request.headers.get('if-none-match');
  if (ifNoneMatch && (ifNoneMatch === resolved.etag || ifNoneMatch === '*')) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: resolved.etag,
        'Cache-Control': cacheControl,
        'X-Plate-Variant': variant,
      },
    });
  }

  const buffer = fs.readFileSync(resolved.filePath);
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': resolved.contentType,
      'Content-Length': String(buffer.length),
      ETag: resolved.etag,
      'Cache-Control': cacheControl,
      'X-Plate-Variant': variant,
    },
  });
}
