import fs from 'fs';
import path from 'path';
import { withPlatePreviewParam } from '../layers/studio-utils.ts';

export { withPlatePreviewParam };

export const PLATE_ROUTE_PREFIX = '/api/presets/plate/';
export const PLATE_TOKEN_PREFIX = '{{SANDHA_PLATE_DIR}}/';

export type AllowedPlateDir = '' | 'launched' | 'fresh_agy' | 'thumbs' | 'previews';
const ALLOWED_PLATE_DIRS = new Set<string>(['', 'launched', 'fresh_agy', 'thumbs', 'previews']);

export function getSandhaPlateDir(): string {
  return (process.env.SANDHA_PLATE_DIR || '').trim();
}

export function sanitizePlateDir(dir?: string | null): AllowedPlateDir | null {
  if (dir === undefined || dir === null) return '';
  if (typeof dir !== 'string') return null;
  const trimmed = dir.trim();
  if (trimmed === '' || trimmed === 'root') return '';
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
    return null;
  }
  if (!ALLOWED_PLATE_DIRS.has(trimmed)) return null;
  return trimmed as AllowedPlateDir;
}

export function sanitizePlateFilename(filename: string): string | null {
  if (typeof filename !== 'string') return null;
  const trimmed = filename.trim();
  if (!trimmed || trimmed.startsWith('.') || trimmed.includes('\0') || trimmed.includes('..')) return null;
  const base = path.basename(trimmed);
  if (base !== trimmed) return null;
  if (!/^[A-Za-z0-9._() -]+$/.test(base)) return null;
  if (!/\.(jpe?g|png|webp)$/i.test(base)) return null;
  return base;
}

export function contentTypeForPlate(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

function isSafeDirInside(rootDir: string, candidate: string): boolean {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedCandidate = path.resolve(candidate);
  if (!resolvedCandidate.startsWith(resolvedRoot + path.sep)) return false;
  try {
    return fs.existsSync(resolvedCandidate) && fs.statSync(resolvedCandidate).isDirectory();
  } catch {
    return false;
  }
}

function isSafeFileInside(rootDir: string, candidate: string): boolean {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedCandidate = path.resolve(candidate);
  if (!resolvedCandidate.startsWith(resolvedRoot + path.sep)) return false;
  try {
    return fs.existsSync(resolvedCandidate) && fs.statSync(resolvedCandidate).isFile();
  } catch {
    return false;
  }
}

export function getPlateFilePath(filename: string): string | null {
  const resolved = resolvePlateFile(filename, { dir: '', thumb: false });
  return resolved ? resolved.filePath : null;
}

export interface ResolvedPlateFile {
  filePath: string;
  contentType: string;
  isThumb: boolean;
  isPreview: boolean;
  size: number;
  mtimeMs: number;
  etag: string;
}

/**
 * Safely resolves a plate image, its 1080px WebP editing preview (`previews/<stem>.webp`),
 * or its small WebP thumbnail (`thumbs/<stem>.webp`) inside SANDHA_PLATE_DIR.
 * Subdirectories are strictly allowlisted (`''`, `'launched'`, `'fresh_agy'`, `'thumbs'`, `'previews'`; `'root'` maps to `''`).
 */
export function resolvePlateFile(
  filename: string,
  options: { dir?: string | null; thumb?: boolean; preview?: boolean } = {}
): ResolvedPlateFile | null {
  const cleanName = sanitizePlateFilename(filename);
  if (!cleanName) return null;
  const cleanDir = sanitizePlateDir(options.dir);
  if (cleanDir === null) return null;

  const baseDir = getSandhaPlateDir();
  if (!baseDir) return null;

  try {
    const resolvedBase = path.resolve(baseDir);
    const searchDir = cleanDir ? path.resolve(resolvedBase, cleanDir) : resolvedBase;
    if (cleanDir && !searchDir.startsWith(resolvedBase + path.sep)) return null;

    const stem = cleanName.replace(/\.[^.]+$/, '');
    const webpFilename = `${stem}.webp`;

    let chosenPath: string | null = null;
    let isThumb = false;
    let isPreview = false;

    if (options.preview && cleanDir !== 'thumbs' && cleanDir !== 'previews') {
      const previewCandidates = cleanDir
        ? [
            path.resolve(searchDir, 'previews', webpFilename),
            path.resolve(resolvedBase, 'previews', `${cleanDir}__${webpFilename}`),
            path.resolve(resolvedBase, 'previews', webpFilename),
          ]
        : [path.resolve(resolvedBase, 'previews', webpFilename)];

      for (const candidate of previewCandidates) {
        if (isSafeFileInside(resolvedBase, candidate)) {
          chosenPath = candidate;
          isPreview = true;
          break;
        }
      }
    }

    if (!chosenPath && options.thumb && !options.preview) {
      const thumbCandidates = cleanDir
        ? [
            path.resolve(searchDir, 'thumbs', webpFilename),
            path.resolve(resolvedBase, 'thumbs', `${cleanDir}__${webpFilename}`),
            path.resolve(resolvedBase, 'thumbs', webpFilename),
          ]
        : [path.resolve(resolvedBase, 'thumbs', webpFilename)];

      for (const candidate of thumbCandidates) {
        if (isSafeFileInside(resolvedBase, candidate)) {
          chosenPath = candidate;
          isThumb = true;
          break;
        }
      }

      // Fallback: match hash-suffixed WebP thumbs generated by Phase 2 (thumbs/<stem>_<hash8>.webp)
      if (!chosenPath) {
        const thumbsDir = path.resolve(resolvedBase, 'thumbs');
        const safeStem = stem.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
        if (isSafeDirInside(resolvedBase, thumbsDir)) {
          try {
            const entries = fs.readdirSync(thumbsDir);
            const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const candidateStems = safeStem.length > 0 && safeStem !== stem ? [stem, safeStem] : [stem];
            const hashThumbPattern = new RegExp(
              `^(?:${candidateStems.map(escapeRegExp).join('|')})_[0-9a-f]{6,16}\\.webp$`,
              'i'
            );
            const match = entries.find((entry) => hashThumbPattern.test(entry));
            if (match) {
              const candidate = path.resolve(thumbsDir, match);
              if (isSafeFileInside(resolvedBase, candidate)) {
                chosenPath = candidate;
                isThumb = true;
              }
            }
          } catch {
            // unreadable thumbs dir
          }
        }
      }
    }

    if (!chosenPath) {
      const originalCandidate = path.resolve(searchDir, cleanName);
      if (isSafeFileInside(resolvedBase, originalCandidate)) {
        chosenPath = originalCandidate;
        isThumb = false;
        isPreview = false;
      }
    }

    if (!chosenPath) return null;
    const stat = fs.statSync(chosenPath);
    const variantTag = isPreview ? 'p' : isThumb ? 't' : 'o';
    const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}-${variantTag}"`;
    return {
      filePath: chosenPath,
      contentType: isThumb || isPreview ? 'image/webp' : contentTypeForPlate(chosenPath),
      isThumb,
      isPreview,
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      etag,
    };
  } catch {
    return null;
  }
}

export function buildPlateUrl(
  filename: string,
  options: { dir?: string | null; thumb?: boolean; preview?: boolean } = {}
): string {
  const cleanDir = sanitizePlateDir(options.dir);
  const params = new URLSearchParams();
  if (cleanDir) params.set('dir', cleanDir);
  if (options.preview) params.set('preview', '1');
  else if (options.thumb) params.set('thumb', '1');
  const query = params.toString();
  return `${PLATE_ROUTE_PREFIX}${encodeURIComponent(filename)}${query ? `?${query}` : ''}`;
}

export function extractPlateFilename(imageSrc: string): string | null {
  if (typeof imageSrc !== 'string') return null;
  if (imageSrc.startsWith(PLATE_ROUTE_PREFIX)) {
    const withoutQuery = imageSrc.slice(PLATE_ROUTE_PREFIX.length).split('?')[0];
    try {
      return sanitizePlateFilename(decodeURIComponent(withoutQuery));
    } catch {
      return null;
    }
  }
  if (imageSrc.startsWith(PLATE_TOKEN_PREFIX)) {
    return sanitizePlateFilename(imageSrc.slice(PLATE_TOKEN_PREFIX.length).split('?')[0]);
  }
  return null;
}
