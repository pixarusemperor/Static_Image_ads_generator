import { NextRequest, NextResponse } from 'next/server';
import { readReviews, upsertReview } from '@/core/hub';
import type { ReviewStatus } from '@/core/hub';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = new Set<string>(['approved', 'revise', 'rejected', 'pending']);

export async function GET() {
  const { reviews, source } = readReviews();
  return NextResponse.json({
    reviews,
    total: Object.keys(reviews).length,
    source,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      id?: string;
      status?: string;
      note?: string;
      brand?: string;
    };
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'id is required' }, { status: 400 });
    }
    const status = String(body?.status || '').toLowerCase();
    if (!VALID_STATUSES.has(status)) {
      return NextResponse.json(
        { error: 'status must be approved, revise, rejected, or pending' },
        { status: 400 }
      );
    }

    const result = upsertReview({
      id,
      status: status as ReviewStatus,
      note: typeof body?.note === 'string' ? body.note : undefined,
      brand: typeof body?.brand === 'string' ? body.brand : undefined,
    });
    return NextResponse.json({
      success: true,
      id: result.id,
      entry: result.entry,
      reviews: result.reviews,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to save review' },
      { status: 500 }
    );
  }
}
