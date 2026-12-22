import fs from 'fs';
import path from 'path';

export const PLATE_ROUTE_PREFIX = '/api/presets/plate/';
export const PLATE_TOKEN_PREFIX = '{{SANDHA_PLATE_DIR}}/';

export function getSandhaPlateDir(): string {
  return (process.env.SANDHA_PLATE_DIR || '').trim();
}

export function sanitizePlateFilename(filename: string): string | null {
  if (typeof filename !== 'string') return null;
  const trimmed = filename.trim();
  if (!trimmed) return null;
  const base = path.basename(trimmed);
  if (base !== trimmed) return null;
  if (!/^[A-Za-z0-9._-]+$/.test(base)) return null;
  if (!/\.(jpe?g|png|webp)$/i.test(base)) return null;
  return base;
}

export function getPlateFilePath(filename: string): string | null {
  const clean = sanitizePlateFilename(filename);
  if (!clean) return null;
  try {
    const dir = path.resolve(getSandhaPlateDir());
    const candidate = path.resolve(dir, clean);
    if (!candidate.startsWith(dir + path.sep)) return null;
    if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) return null;
    return candidate;
  } catch {
    return null;
  }
}

export function extractPlateFilename(imageSrc: string): string | null {
  if (typeof imageSrc !== 'string') return null;
  if (imageSrc.startsWith(PLATE_ROUTE_PREFIX)) {
    try {
      return sanitizePlateFilename(decodeURIComponent(imageSrc.slice(PLATE_ROUTE_PREFIX.length)));
    } catch {
      return null;
    }
  }
  if (imageSrc.startsWith(PLATE_TOKEN_PREFIX)) {
    return sanitizePlateFilename(imageSrc.slice(PLATE_TOKEN_PREFIX.length));
  }
  return null;
}
