import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// Pure relative imports so Node 22 `--experimental-strip-types --test` runs directly
// without requiring node_modules/tsx, and `tsx --test` also runs cleanly in CI.
import {
  buildPlateUrl,
  resolvePlateFile,
  sanitizePlateDir,
  sanitizePlateFilename,
} from '../src/core/presets/plate-store.ts';
import {
  constantTimeEqual,
  createSessionToken,
  isAuthConfigured,
  isPublicPath,
  isRequestAuthorized,
  SESSION_COOKIE_NAME,
  verifyBearerApiKey,
  verifySessionToken,
} from '../src/lib/auth.ts';
import { buildZipArchive, crc32 } from '../src/lib/zip.ts';

function withTempPlateDir(fn: (dir: string) => void) {
  const prev = process.env.SANDHA_PLATE_DIR;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'superads-plates-test-'));
  process.env.SANDHA_PLATE_DIR = dir;
  try {
    fn(dir);
  } finally {
    if (prev === undefined) delete process.env.SANDHA_PLATE_DIR;
    else process.env.SANDHA_PLATE_DIR = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('plate-store serves allowlisted subdirs, hash-suffixed WebP thumbs, fallback, and rejects path traversal', () => {
  withTempPlateDir((dir) => {
    fs.mkdirSync(path.join(dir, 'thumbs'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'fresh_agy'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'launched'), { recursive: true });

    fs.writeFileSync(path.join(dir, 'plate1.jpg'), Buffer.from('original-jpeg-data'));
    fs.writeFileSync(path.join(dir, 'thumbs', 'plate1.webp'), Buffer.from('tiny-webp'));
    fs.writeFileSync(path.join(dir, 'fresh_agy', 'scene_a.jpg'), Buffer.from('fresh-raw'));
    fs.writeFileSync(path.join(dir, 'thumbs', 'scene_a_deadbeef.webp'), Buffer.from('hashed-webp'));
    fs.writeFileSync(path.join(dir, 'launched', 'SandhaoilXCF3 (1).png'), Buffer.from('post6-png'));
    fs.writeFileSync(path.join(dir, 'thumbs', 'SandhaoilXCF3_1_edc90c0a.webp'), Buffer.from('post6-webp'));
    fs.writeFileSync(path.join(dir, 'nothumb.jpg'), Buffer.from('no-thumb-original'));

    // Exact thumb hit
    const thumb = resolvePlateFile('plate1.jpg', { thumb: true });
    assert.ok(thumb);
    assert.equal(thumb.isThumb, true);
    assert.equal(thumb.contentType, 'image/webp');
    assert.ok(thumb.etag.startsWith('"'));

    // Hash-suffixed thumb lookup for fresh_agy
    const freshThumb = resolvePlateFile('scene_a.jpg', { dir: 'fresh_agy', thumb: true });
    assert.ok(freshThumb);
    assert.equal(freshThumb.isThumb, true);
    assert.equal(path.basename(freshThumb.filePath), 'scene_a_deadbeef.webp');

    // Space + parens filename (Post 6) resolves safely
    const post6 = resolvePlateFile('SandhaoilXCF3 (1).png', { dir: 'launched', thumb: false });
    assert.ok(post6);
    assert.equal(post6.contentType, 'image/png');
    assert.equal(post6.isThumb, false);

    // Fallback to original when thumb missing
    const fallback = resolvePlateFile('nothumb.jpg', { thumb: true });
    assert.ok(fallback);
    assert.equal(fallback.isThumb, false);
    assert.equal(fallback.contentType, 'image/jpeg');

    // Hash-suffixed thumb lookup must not match a sibling plate sharing the same prefix
    fs.writeFileSync(path.join(dir, 'scene.jpg'), Buffer.from('scene-orig'));
    fs.writeFileSync(path.join(dir, 'scene_v2.jpg'), Buffer.from('scene-v2-orig'));
    fs.writeFileSync(path.join(dir, 'thumbs', 'scene_v2_deadbeef.webp'), Buffer.from('scene-v2-thumb'));
    const sceneThumb = resolvePlateFile('scene.jpg', { thumb: true });
    assert.ok(sceneThumb);
    assert.equal(sceneThumb.isThumb, false);
    assert.equal(path.basename(sceneThumb.filePath), 'scene.jpg');
    const sceneV2Thumb = resolvePlateFile('scene_v2.jpg', { thumb: true });
    assert.ok(sceneV2Thumb);
    assert.equal(sceneV2Thumb.isThumb, true);
    assert.equal(path.basename(sceneV2Thumb.filePath), 'scene_v2_deadbeef.webp');

    // Strict allowlist + traversal rejections
    assert.equal(sanitizePlateDir('launched'), 'launched');
    assert.equal(sanitizePlateDir('fresh_agy'), 'fresh_agy');
    assert.equal(sanitizePlateDir('thumbs'), 'thumbs');
    assert.equal(sanitizePlateDir('root'), '');
    assert.equal(sanitizePlateDir('../etc'), null);
    assert.equal(sanitizePlateDir('secret'), null);
    assert.equal(sanitizePlateDir('launched/sub'), null);
    assert.equal(sanitizePlateFilename('../../etc/passwd.jpg'), null);
    assert.equal(sanitizePlateFilename('.hidden.jpg'), null);
    assert.equal(sanitizePlateFilename('shell.sh'), null);
    assert.equal(resolvePlateFile('../../etc/passwd.jpg'), null);
    assert.equal(resolvePlateFile('plate1.jpg', { dir: '../outside' }), null);

    // URL builder
    assert.equal(buildPlateUrl('scene_a.jpg', { dir: 'fresh_agy', thumb: true }), '/api/presets/plate/scene_a.jpg?dir=fresh_agy&thumb=1');
  });
});

test('auth gate enforces signed cookies and Bearer API key when configured, and stays safely open when unset', async () => {
  const prevPass = process.env.SUPERADS_PASSWORD;
  const prevKey = process.env.SUPERADS_MCP_API_KEY;
  const prevSecret = process.env.SUPERADS_SESSION_SECRET;
  try {
    // Open safe-rollout mode when SUPERADS_PASSWORD is unset
    delete process.env.SUPERADS_PASSWORD;
    delete process.env.SUPERADS_MCP_API_KEY;
    delete process.env.SUPERADS_SESSION_SECRET;
    assert.equal(isAuthConfigured(), false);
    const openAuth = await isRequestAuthorized({
      headers: new Headers(),
    });
    assert.equal(openAuth.authorized, true);
    assert.equal(openAuth.mode, 'open-unconfigured');

    // Configured mode: reject unauthenticated requests
    process.env.SUPERADS_PASSWORD = 'test-founder-password-123';
    process.env.SUPERADS_MCP_API_KEY = 'test-mcp-key-xyz';
    assert.equal(isAuthConfigured(), true);
    const denied = await isRequestAuthorized({ headers: new Headers() });
    assert.equal(denied.authorized, false);
    assert.equal(denied.mode, 'unauthorized');

    // Valid signed session cookie passes; tampered or expired fails
    const now = Date.now();
    const token = await createSessionToken(process.env.SUPERADS_PASSWORD, now);
    assert.equal(await verifySessionToken(token, process.env.SUPERADS_PASSWORD, now + 1000), true);
    assert.equal(await verifySessionToken(token + 'x', process.env.SUPERADS_PASSWORD, now + 1000), false);
    assert.equal(await verifySessionToken(token, 'wrong-password', now + 1000), false);
    assert.equal(await verifySessionToken(token, process.env.SUPERADS_PASSWORD, now + 30 * 86_400_000), false);

    const cookieAuth = await isRequestAuthorized({
      headers: new Headers(),
      cookies: { get: (name) => (name === SESSION_COOKIE_NAME ? { value: token } : undefined) },
    });
    assert.equal(cookieAuth.authorized, true);
    assert.equal(cookieAuth.mode, 'session');

    // Valid Bearer API key passes; wrong key fails
    assert.equal(verifyBearerApiKey('Bearer test-mcp-key-xyz'), true);
    assert.equal(verifyBearerApiKey('Bearer wrong-key'), false);
    const bearerAuth = await isRequestAuthorized({
      headers: new Headers({ authorization: 'Bearer test-mcp-key-xyz' }),
    });
    assert.equal(bearerAuth.authorized, true);
    assert.equal(bearerAuth.mode, 'bearer');

    // Timing-safe comparison & public path allowlist
    assert.equal(constantTimeEqual('abc', 'abc'), true);
    assert.equal(constantTimeEqual('abc', 'abd'), false);
    assert.equal(constantTimeEqual('abc', 'abcd'), false);
    assert.equal(isPublicPath('/api/health'), true);
    assert.equal(isPublicPath('/login'), true);
    assert.equal(isPublicPath('/api/auth/login'), true);
    assert.equal(isPublicPath('/api/launched-ads'), false);
  } finally {
    if (prevPass === undefined) delete process.env.SUPERADS_PASSWORD;
    else process.env.SUPERADS_PASSWORD = prevPass;
    if (prevKey === undefined) delete process.env.SUPERADS_MCP_API_KEY;
    else process.env.SUPERADS_MCP_API_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.SUPERADS_SESSION_SECRET;
    else process.env.SUPERADS_SESSION_SECRET = prevSecret;
  }
});

test('zero-dep ZIP builder produces valid archive readable by standard Python zipfile', () => {
  // Known IEEE CRC32 test vector: crc32("123456789") === 0xcbf43926
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);

  const bytes = buildZipArchive([
    { name: 'copy.csv', data: 'id,headline\nv1,"Bonjour Douala"\n' },
    { name: 'meta-manifest.json', data: JSON.stringify({ count: 1, workflow: 'W25' }) },
    { name: 'images/v1.png', data: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  ]);

  const tmpZip = path.join(os.tmpdir(), `superads-test-${process.pid}-${Date.now()}.zip`);
  fs.writeFileSync(tmpZip, bytes);
  try {
    const out = execFileSync(
      'python3',
      [
        '-c',
        `import zipfile, json, sys
with zipfile.ZipFile(sys.argv[1]) as z:
    bad = z.testzip()
    assert bad is None, f"CRC mismatch on {bad}"
    print(json.dumps({"names": z.namelist(), "csv": z.read("copy.csv").decode("utf-8")}))`,
        tmpZip,
      ],
      { encoding: 'utf-8' }
    );
    const parsed = JSON.parse(out.trim());
    assert.deepEqual(parsed.names, ['copy.csv', 'meta-manifest.json', 'images/v1.png']);
    assert.equal(parsed.csv, 'id,headline\nv1,"Bonjour Douala"\n');
  } finally {
    fs.rmSync(tmpZip, { force: true });
  }
});
