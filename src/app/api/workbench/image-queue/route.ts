import { NextRequest, NextResponse } from 'next/server';
import {
  appendImagePromptQueue,
  readImagePromptQueue,
} from '@/core/workbench/image-queue';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const status = request.nextUrl.searchParams.get('status') || 'all';
    const brand = request.nextUrl.searchParams.get('brand') || undefined;
    const items = readImagePromptQueue({ status, brand });
    return NextResponse.json({
      items,
      total: items.length,
      status,
      ...(brand ? { brand } : {}),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to read image queue' },
      { status: 500 }
    );
  }
}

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
    const rawItems = Array.isArray(body.items)
      ? body.items
      : body.prompt
        ? [body]
        : [];
    if (rawItems.length === 0) {
      return NextResponse.json(
        { error: 'Provide { prompt } or { items: [{ prompt, ... }] }' },
        { status: 400 }
      );
    }
    const added = appendImagePromptQueue(
      rawItems
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          id: typeof item.id === 'string' ? item.id : undefined,
          brand: typeof item.brand === 'string' ? item.brand : String(body.brand || 'AZADI'),
          variantId: typeof item.variantId === 'string' ? item.variantId : undefined,
          avatar: typeof item.avatar === 'string' ? item.avatar : undefined,
          angle: typeof item.angle === 'string' ? item.angle : undefined,
          scene: typeof item.scene === 'string' ? item.scene : undefined,
          prompt: String(item.prompt || ''),
        }))
    );
    return NextResponse.json({
      success: true,
      added,
      totalAdded: added.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update image queue' },
      { status: 500 }
    );
  }
}
