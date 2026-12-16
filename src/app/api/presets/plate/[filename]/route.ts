import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getPlateFilePath, sanitizePlateFilename } from '@/core/presets/plate-store';

export const dynamic = 'force-dynamic';

function contentTypeFor(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

export async function GET(
  _request: NextRequest,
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

  const filePath = getPlateFilePath(filename);
  if (!filePath) {
    return NextResponse.json({ error: `Plate "${filename}" not found` }, { status: 404 });
  }

  const buffer = fs.readFileSync(filePath);
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': contentTypeFor(filename),
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
