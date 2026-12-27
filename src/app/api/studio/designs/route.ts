import { NextRequest, NextResponse } from 'next/server';
import { listStudioDesigns, createStudioDesign } from '@/core/database/studio';

export async function GET(req: NextRequest) {
  try {
    const includeCanvas = req.nextUrl.searchParams.get('full') === '1';
    const designs = await listStudioDesigns({ includeCanvas });
    return NextResponse.json(designs);
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Failed to list designs' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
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
    const design = await createStudioDesign({
      id: typeof body.id === 'string' ? body.id : undefined,
      name: typeof body.name === 'string' ? body.name : undefined,
      canvas_json: typeof body.canvas_json === 'string' ? body.canvas_json : undefined,
      width: typeof body.width === 'number' ? body.width : undefined,
      height: typeof body.height === 'number' ? body.height : undefined,
      bundle:
        body.bundle && typeof body.bundle === 'object' && !Array.isArray(body.bundle)
          ? (body.bundle as Record<string, unknown>)
          : undefined,
    });
    return NextResponse.json(design);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to create design';
    const status = /invalid design id/i.test(msg) ? 400 : /already exists/i.test(msg) ? 409 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
