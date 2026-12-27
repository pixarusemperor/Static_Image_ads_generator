import { NextRequest, NextResponse } from 'next/server';
import { validateAndSavePlate } from '@/core/workbench/image-queue';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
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
    const isClientError = /unsupported|invalid|q49|required|empty|exceeds|traversal/i.test(message);
    return NextResponse.json({ error: message }, { status: isClientError ? 400 : 500 });
  }
}
