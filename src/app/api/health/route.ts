import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { isAuthConfigured } from '@/lib/auth';
import { getStateDir } from '@/lib/state-dir';

export const dynamic = 'force-dynamic';

export async function GET() {
  const hubDir = path.join(getStateDir(), 'hub');
  const hubMounted =
    fs.existsSync(path.join(hubDir, 'manifest.json')) ||
    fs.existsSync(path.join(hubDir, 'launched-ads.json'));

  return NextResponse.json({
    ok: true,
    authConfigured: isAuthConfigured(),
    hubMounted,
    version: 'unification-v1',
    timestamp: new Date().toISOString(),
  });
}
