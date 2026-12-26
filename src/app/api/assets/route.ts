import { NextRequest, NextResponse } from 'next/server';
import { listAssets, readUploadedAsset, saveUploadedAsset } from '@/core/assets';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const requestedFile = params.get('file');

  if (requestedFile) {
    const file = readUploadedAsset(requestedFile);
    if (!file) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }
    const headers: Record<string, string> = {
      'Content-Type': file.mimeType,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    };
    if (file.mimeType === 'image/svg+xml') {
      headers['Content-Disposition'] = 'attachment';
    }
    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers,
    });
  }

  const brand = params.get('brand') || 'AZADI';
  const status = params.get('status') || undefined;
  const classification = params.get('classification') || undefined;
  const includeFlagged = params.get('includeFlagged') === '1' || params.get('includeFlagged') === 'true';
  const assets = listAssets({ brand, status, classification, includeFlagged });
  return NextResponse.json({ assets, total: assets.length, brand, includeFlagged });
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get('content-type') || '';
    const brand = request.nextUrl.searchParams.get('brand') || 'AZADI';
    const saved = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const files = [...formData.getAll('file'), ...formData.getAll('image')].filter(
        (entry): entry is File => typeof entry !== 'string' && entry !== null
      );
      if (files.length === 0) {
        return NextResponse.json({ error: 'No file provided' }, { status: 400 });
      }
      for (const file of files) {
        const mime = file.type || 'image/png';
        if (!mime.startsWith('image/')) {
          return NextResponse.json({ error: 'Only image uploads are supported' }, { status: 400 });
        }
        const buffer = Buffer.from(await file.arrayBuffer());
        if (buffer.length === 0 || buffer.length > 25 * 1024 * 1024) {
          return NextResponse.json({ error: 'Image must be between 1 byte and 25MB' }, { status: 400 });
        }
        const formBrand = String(formData.get('brand') || brand);
        saved.push(
          saveUploadedAsset({
            buffer,
            originalName: file.name || 'upload.png',
            mimeType: mime,
            brand: formBrand,
          })
        );
      }
    } else if (contentType.includes('application/json')) {
      const body = await request.json();
      const { dataUrl, name, brand: bodyBrand } = body || {};
      if (!dataUrl || typeof dataUrl !== 'string') {
        return NextResponse.json({ error: 'Missing dataUrl' }, { status: 400 });
      }
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        return NextResponse.json({ error: 'Invalid data URL format' }, { status: 400 });
      }
      if (!match[1].toLowerCase().startsWith('image/')) {
        return NextResponse.json({ error: 'Only image uploads are supported' }, { status: 400 });
      }
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length === 0 || buffer.length > 25 * 1024 * 1024) {
        return NextResponse.json({ error: 'Image must be between 1 byte and 25MB' }, { status: 400 });
      }
      saved.push(
        saveUploadedAsset({
          buffer,
          originalName: name || 'upload.png',
          mimeType: match[1],
          brand: bodyBrand || brand,
        })
      );
    } else {
      return NextResponse.json(
        { error: 'Unsupported Content-Type. Use multipart/form-data or application/json' },
        { status: 400 }
      );
    }

    return NextResponse.json({ asset: saved[0], assets: saved, total: saved.length });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Upload failed' },
      { status: 500 }
    );
  }
}
