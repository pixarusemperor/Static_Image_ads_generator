import { NextRequest, NextResponse } from 'next/server';
import { getStudioDesign, sanitizeDesignId, updateStudioDesign, deleteStudioDesign } from '@/core/database/studio';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!sanitizeDesignId(id)) {
      return NextResponse.json({ error: 'Invalid design id' }, { status: 400 });
    }
    const design = await getStudioDesign(id);
    if (!design) {
      return NextResponse.json({ error: 'Design not found' }, { status: 404 });
    }
    return NextResponse.json(design);
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Failed to fetch design' }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!sanitizeDesignId(id)) {
      return NextResponse.json({ error: 'Invalid design id' }, { status: 400 });
    }
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }
    const updates: Parameters<typeof updateStudioDesign>[1] = {};
    if (typeof body.name === 'string') updates.name = body.name;
    if (typeof body.canvas_json === 'string') updates.canvas_json = body.canvas_json;
    if (typeof body.width === 'number' && Number.isFinite(body.width)) updates.width = body.width;
    if (typeof body.height === 'number' && Number.isFinite(body.height)) updates.height = body.height;
    if (typeof body.thumbnail_url === 'string' || body.thumbnail_url === null) {
      updates.thumbnail_url = body.thumbnail_url;
    }
    if (body.bundle === null) {
      updates.bundle = null;
    } else if (body.bundle && typeof body.bundle === 'object' && !Array.isArray(body.bundle)) {
      updates.bundle = body.bundle as Record<string, unknown>;
    }
    const updated = await updateStudioDesign(id, updates);
    if (!updated) {
      return NextResponse.json({ error: 'Design not found' }, { status: 404 });
    }
    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Failed to update design' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!sanitizeDesignId(id)) {
      return NextResponse.json({ error: 'Invalid design id' }, { status: 400 });
    }
    await deleteStudioDesign(id);
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Failed to delete design' }, { status: 500 });
  }
}
