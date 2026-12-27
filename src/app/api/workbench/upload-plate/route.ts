import { NextRequest, NextResponse } from 'next/server';
import { validateAndSavePlate } from '@/core/workbench/image-queue';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }
  try {
    const result = validateAndSavePlate({
      filename: String(body.filename || ''),
      base64: String(body.base64 || ''),
      mimeType: String(body.mimeType || ''),
      brand: typeof body.brand === 'string' ? body.brand : 'AZADI',
      tags: Array.isArray(body.tags) ? body.tags.map(String) : undefined,
      angle: typeof body.angle === 'string' ? body.angle : undefined,
      scene: typeof body.scene === 'string' ? body.scene : undefined,
      avatar: typeof body.avatar === 'string' ? body.avatar : undefined,
      fulfillQueueId: typeof body.fulfillQueueId === 'string' ? body.fulfillQueueId : undefined,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Upload plate failed';
    const isStorageCorruption = /invalid (manifest\.json|image queue) format/i.test(message);
    const isClientError =
      !isStorageCorruption &&
      /unsupported|invalid|q49|required|empty|exceeds|traversal/i.test(message);
    return NextResponse.json({ error: message }, { status: isClientError ? 400 : 500 });
  }
}
