import { NextRequest, NextResponse } from 'next/server';
import { addStudioPage } from '@/core/database/studio';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }
  try {
    const { id } = await params;
    const page = await addStudioPage(id, {
      title: typeof body.title === 'string' ? body.title : undefined,
      canvas_json: typeof body.canvas_json === 'string' ? body.canvas_json : undefined,
      after_sort_order: typeof body.after_sort_order === 'number' ? body.after_sort_order : undefined,
    });
    return NextResponse.json(page);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to add page';
    const status = /invalid design id/i.test(msg) ? 400 : /not found/i.test(msg) ? 404 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
