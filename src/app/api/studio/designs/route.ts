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
  try {
    const body = await req.json();
    const design = await createStudioDesign({
      id: typeof body.id === 'string' ? body.id : undefined,
      name: body.name,
      canvas_json: body.canvas_json,
      width: body.width,
      height: body.height,
      bundle: body.bundle && typeof body.bundle === 'object' ? body.bundle : undefined,
    });
    return NextResponse.json(design);
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Failed to create design' }, { status: 500 });
  }
}
