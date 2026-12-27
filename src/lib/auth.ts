/**
 * Edge + Node compatible single-founder session auth (ADR 0008 Q1).
 * Uses Web Crypto API so middleware, API routes, and Node 22 tests share the exact logic.
 * Safe rollout: when SUPERADS_PASSWORD is unset, access remains open with a warning banner.
 */

export const SESSION_COOKIE_NAME = 'superads_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

export function getConfiguredPassword(): string {
  return (process.env.SUPERADS_PASSWORD || '').trim();
}

export function getConfiguredApiKey(): string {
  return (process.env.SUPERADS_MCP_API_KEY || '').trim();
}

export function isAuthConfigured(): boolean {
  return getConfiguredPassword().length > 0;
}

/** Constant-time byte comparison that avoids early return on mismatched bytes. */
export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function hmacSign(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return toBase64Url(new Uint8Array(sig));
}

function signingSecretFor(password: string): string {
  const explicit = (process.env.SUPERADS_SESSION_SECRET || '').trim();
  return explicit ? `${explicit}:${password}` : `superads-session:${password}`;
}

export async function createSessionToken(
  password: string,
  nowMs: number = Date.now()
): Promise<string> {
  const exp = Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS;
  const nonceBytes = new Uint8Array(12);
  crypto.getRandomValues(nonceBytes);
  const nonce = toBase64Url(nonceBytes);
  const payload = `${exp}.${nonce}`;
  const sig = await hmacSign(payload, signingSecretFor(password));
  return `${payload}.${sig}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
  password: string,
  nowMs: number = Date.now()
): Promise<boolean> {
  if (!token || !password) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  if (!/^\d+$/.test(expStr) || !nonce || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Math.floor(nowMs / 1000) > exp) return false;
  const expectedSig = await hmacSign(`${expStr}.${nonce}`, signingSecretFor(password));
  return constantTimeEqual(sig, expectedSig);
}

export function verifyBearerApiKey(authHeader: string | undefined | null): boolean {
  const expected = getConfiguredApiKey();
  if (!expected || !authHeader) return false;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  return constantTimeEqual(match[1].trim(), expected);
}

export function verifyPasswordAttempt(candidate: string): boolean {
  const configured = getConfiguredPassword();
  if (!configured || typeof candidate !== 'string') return false;
  return constantTimeEqual(candidate, configured);
}

export async function isRequestAuthorized(request: {
  headers: { get(name: string): string | null };
  cookies?: { get(name: string): { value: string } | undefined };
}): Promise<{ authorized: boolean; mode: 'open-unconfigured' | 'session' | 'bearer' | 'unauthorized' }> {
  const password = getConfiguredPassword();
  if (!password) {
    return { authorized: true, mode: 'open-unconfigured' };
  }

  const authHeader = request.headers.get('authorization');
  if (verifyBearerApiKey(authHeader)) {
    return { authorized: true, mode: 'bearer' };
  }

  const cookieToken = request.cookies?.get(SESSION_COOKIE_NAME)?.value;
  if (await verifySessionToken(cookieToken, password)) {
    return { authorized: true, mode: 'session' };
  }

  return { authorized: false, mode: 'unauthorized' };
}

export function isPublicPath(pathname: string): boolean {
  if (
    pathname === '/login' ||
    pathname === '/api/health' ||
    pathname === '/api/mcp' ||
    pathname === '/api/auth/login' ||
    pathname === '/api/auth/logout' ||
    pathname === '/favicon.ico' ||
    pathname === '/manifest.json' ||
    pathname === '/sw.js'
  ) {
    return true;
  }
  return pathname.startsWith('/_next/') || pathname.startsWith('/templates/');
}
