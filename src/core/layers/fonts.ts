import fs from 'node:fs';
import path from 'node:path';
import { ensureStateSubdir, getFontsDir } from '@/lib/state-dir';
import {
  CORE_FONT_FAMILIES,
  FONT_CATALOG,
  FONT_FAMILIES,
  FontCatalogEntry,
  normalizeFontFamily,
  parseFontWeight,
} from './font-catalog';

export { CORE_FONT_FAMILIES, FONT_CATALOG, FONT_FAMILIES, normalizeFontFamily, parseFontWeight };
export type { FontCatalogEntry };

export interface FontBuffers {
  regular: Buffer;
  bold: Buffer;
  italic: Buffer;
  condensed: Buffer;
}

export interface ResolvedFont {
  buffer: Buffer;
  /** Family whose glyph data is actually in `buffer` (differs when fallback happened). */
  family: string;
  requestedFamily: string;
  weight: number;
  style: 'normal' | 'italic';
  source: 'bundled' | 'cache' | 'remote' | 'fallback';
  fallback: boolean;
  filePath?: string;
}

export interface FontOptions {
  weight?: string | number;
  style?: string;
  fetchImpl?: typeof fetch;
  forceRefresh?: boolean;
}

const memoryCache = new Map<string, ResolvedFont>();

function bundledDir(): string {
  return path.join(process.cwd(), 'src', 'assets', 'fonts');
}

function isValidTtfBuffer(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 1000) return false;
  const head = buffer.subarray(0, 100).toString('utf8').trim().toLowerCase();
  if (head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('404:')) return false;
  return true;
}

function readValidFile(filePath: string): Buffer | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const buffer = fs.readFileSync(filePath);
    return isValidTtfBuffer(buffer) ? buffer : null;
  } catch {
    return null;
  }
}

function findEntries(family: string): FontCatalogEntry[] {
  return FONT_CATALOG.filter((entry) => entry.family.toLowerCase() === family.toLowerCase());
}

function pickEntry(family: string, weight: number, style: 'normal' | 'italic'): FontCatalogEntry | null {
  const entries = findEntries(family);
  if (entries.length === 0) return null;
  return (
    entries.find((entry) => entry.weight === weight && entry.style === style) ||
    entries.find((entry) => entry.weight === weight) ||
    entries.find((entry) => entry.style === style) ||
    entries[0]
  );
}

function fallbackFont(requestedFamily: string, weight: number, style: 'normal' | 'italic'): ResolvedFont {
  const preferred = /anton|bebas|oswald|barlow|roboto condensed/i.test(requestedFamily) ? 'Anton' : 'Inter';
  const fallbackEntry =
    pickEntry(preferred, weight, style) ||
    pickEntry(preferred, 400, 'normal') ||
    pickEntry('Inter', 400, 'normal') ||
    FONT_CATALOG[0];
  const bundledPath = path.join(bundledDir(), fallbackEntry.bundledFile || 'Inter-Regular.ttf');
  const buffer = readValidFile(bundledPath);
  if (!buffer) {
    throw new Error(`[fonts] Bundled fallback font missing: ${bundledPath}`);
  }
  return {
    buffer,
    family: fallbackEntry.family,
    requestedFamily,
    weight: fallbackEntry.weight,
    style: fallbackEntry.style,
    source: 'fallback',
    fallback: true,
    filePath: bundledPath,
  };
}

/**
 * Resolves a font buffer from bundled core TTFs, the lazy state-dir cache, or Google Fonts.
 * Any offline/network failure degrades gracefully to bundled Anton/Inter.
 */
export async function getFontBuffer(family: string, options: FontOptions = {}): Promise<ResolvedFont> {
  const canonical = normalizeFontFamily(family);
  const weight = parseFontWeight(options.weight);
  const style: 'normal' | 'italic' = String(options.style || '').toLowerCase() === 'italic' ? 'italic' : 'normal';
  const entry = pickEntry(canonical, weight, style);

  if (!entry) {
    return fallbackFont(canonical, weight, style);
  }

  if (entry.bundledFile) {
    const bundledPath = path.join(bundledDir(), entry.bundledFile);
    const buffer = readValidFile(bundledPath);
    if (buffer) {
      return {
        buffer,
        family: entry.family,
        requestedFamily: canonical,
        weight,
        style,
        source: 'bundled',
        fallback: false,
        filePath: bundledPath,
      };
    }
    return fallbackFont(canonical, weight, style);
  }

  const cacheDir = ensureStateSubdir(getFontsDir());
  const cacheFile = entry.cacheFile || `${entry.slug}-${entry.weight}-${entry.style}.ttf`;
  const cachePath = path.join(cacheDir, cacheFile);
  const memoryKey = `${cachePath}:${entry.family}:${weight}:${style}`;

  if (!options.forceRefresh) {
    const cached = memoryCache.get(memoryKey);
    if (cached) return cached;
    const disk = readValidFile(cachePath);
    if (disk) {
      const resolved: ResolvedFont = {
        buffer: disk,
        family: entry.family,
        requestedFamily: canonical,
        weight,
        style,
        source: 'cache',
        fallback: false,
        filePath: cachePath,
      };
      memoryCache.set(memoryKey, resolved);
      return resolved;
    }
  }

  if (!entry.remoteUrl) {
    return fallbackFont(canonical, weight, style);
  }

  try {
    const fetcher = options.fetchImpl || globalThis.fetch;
    if (typeof fetcher !== 'function') throw new Error('fetch unavailable');
    const response = await fetcher(entry.remoteUrl, {
      signal: AbortSignal.timeout(5000),
    } as RequestInit);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!isValidTtfBuffer(buffer)) {
      throw new Error('Response was not a valid TTF');
    }
    fs.writeFileSync(cachePath, buffer);
    const resolved: ResolvedFont = {
      buffer,
      family: entry.family,
      requestedFamily: canonical,
      weight,
      style,
      source: 'remote',
      fallback: false,
      filePath: cachePath,
    };
    memoryCache.set(memoryKey, resolved);
    return resolved;
  } catch (error) {
    console.warn(
      `[fonts] Lazy fetch failed for ${canonical}; using bundled fallback:`,
      error instanceof Error ? error.message : String(error)
    );
    return fallbackFont(canonical, weight, style);
  }
}

/** Core bundled font buffers used by the Satori baseline. */
export async function getCoreFontBuffers(): Promise<FontBuffers> {
  const dir = bundledDir();
  const regular = readValidFile(path.join(dir, 'Inter-Regular.ttf'));
  const bold = readValidFile(path.join(dir, 'Inter-Bold.ttf'));
  const italic = readValidFile(path.join(dir, 'Lato-Italic.ttf'));
  const condensed = readValidFile(path.join(dir, 'Anton-Regular.ttf'));
  if (!regular || !bold) {
    throw new Error('[fonts] Required bundled Inter fonts are missing or invalid.');
  }
  return {
    regular,
    bold,
    italic: italic || bold,
    condensed: condensed || bold,
  };
}

export function listFontFamilies(): string[] {
  return [...FONT_FAMILIES];
}

export function clearFontMemoryCache(): void {
  memoryCache.clear();
}
