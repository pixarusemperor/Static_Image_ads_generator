import { NextRequest, NextResponse } from 'next/server';
import {
  createSessionToken,
  getConfiguredPassword,
  isAuthConfigured,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  verifyPasswordAttempt,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAuthConfigured()) {
    return NextResponse.json(
      { ok: true, authConfigured: false, message: 'SUPERADS_PASSWORD is not set; auth is open.' },
      { status: 200 }
    );
  }

  let body: { password?: string } = {};
  try {
    body = (await request.json()) as { password?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const candidate = typeof body.password === 'string' ? body.password : '';
  if (!verifyPasswordAttempt(candidate)) {
    return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
  }

  const token = await createSessionToken(getConfiguredPassword());
  const forwardedProto = request.headers.get('x-forwarded-proto') || '';
  const isHttps = forwardedProto.includes('https') || request.nextUrl.protocol === 'https:';

  const response = NextResponse.json({ ok: true, authConfigured: true });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return response;
}
