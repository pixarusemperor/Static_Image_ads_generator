import { NextRequest, NextResponse } from 'next/server';
import { appendTasteEvent, readTasteEvents, TasteEvent } from '@/core/workbench/taste';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ events: readTasteEvents() });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Partial<TasteEvent>;
    if (!body || !['keep', 'kill', 'edit'].includes(String(body.action))) {
      return NextResponse.json({ error: 'action must be keep, kill, or edit' }, { status: 400 });
    }
    if (!body.brand || typeof body.brand !== 'string') {
      return NextResponse.json({ error: 'brand is required' }, { status: 400 });
    }
    const record = appendTasteEvent({
      brand: body.brand,
      action: body.action as TasteEvent['action'],
      angle: body.angle,
      template: body.template,
      font: body.font,
      chips: Array.isArray(body.chips) ? body.chips.map(String) : undefined,
      note: typeof body.note === 'string' ? body.note.slice(0, 500) : undefined,
      variantId: body.variantId,
    });
    return NextResponse.json({ success: true, event: record });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to append taste event' },
      { status: 500 }
    );
  }
}
