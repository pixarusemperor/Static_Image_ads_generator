import { cache } from 'fabric';
import { FONT_CATALOG, normalizeFontFamily } from '@/core/layers/font-catalog';

const loadedFaces = new Set<string>();
const inFlightFaces = new Map<string, Promise<void>>();

/** Finds a matching CSS `@font-face` (preferring loaded, then loading, then unloaded). */
function findMatchingFontFace(
  canonical: string,
  weight: string,
  style: 'normal' | 'italic'
): FontFace | null {
  if (typeof document === 'undefined' || !document.fonts) return null;
  const targetFamily = canonical.toLowerCase();
  const targetWeight = String(weight);
  let loadingMatch: FontFace | null = null;
  let unloadedMatch: FontFace | null = null;
  for (const face of document.fonts) {
    const faceFamily = face.family.replace(/['"]/g, '').trim().toLowerCase();
    if (
      faceFamily !== targetFamily ||
      String(face.weight) !== targetWeight ||
      face.style !== style
    ) {
      continue;
    }
    if (face.status === 'loaded') return face;
    if (face.status === 'loading' && !loadingMatch) loadingMatch = face;
    if (face.status === 'unloaded' && !unloadedMatch) unloadedMatch = face;
  }
  return loadingMatch ?? unloadedMatch;
}

/** Lazily registers a font from the local cache API as a browser FontFace. */
export async function loadBrowserFont(
  family: string,
  weight: string | number = '400',
  style: 'normal' | 'italic' = 'normal'
): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof FontFace === 'undefined') {
    return;
  }
  const canonical = normalizeFontFamily(family);
  const weightStr = String(weight);
  const key = `${canonical}:${weightStr}:${style}`;
  if (loadedFaces.has(key)) return;
  const existingFace = findMatchingFontFace(canonical, weightStr, style);
  if (existingFace?.status === 'loaded') {
    loadedFaces.add(key);
    return;
  }
  const existing = inFlightFaces.get(key);
  if (existing) return existing;
  const url = `/api/fonts?family=${encodeURIComponent(canonical)}&weight=${encodeURIComponent(weightStr)}&style=${style}`;
  const promise = (async () => {
    try {
      if (existingFace?.status === 'loading') {
        await existingFace.loaded;
      } else if (existingFace?.status === 'unloaded') {
        await existingFace.load();
      } else {
        const face = new FontFace(canonical, `url("${url}")`, { weight: weightStr, style });
        await face.load();
        document.fonts.add(face);
      }
      loadedFaces.add(key);
      cache.clearFontCache(canonical);
    } catch {
      // Bundled CSS fallbacks (Inter/Anton/Lato) keep the UI readable offline.
    } finally {
      inFlightFaces.delete(key);
    }
  })();
  inFlightFaces.set(key, promise);
  return promise;
}

export function loadBrowserFontFamily(family: string): Promise<unknown> {
  const canonical = normalizeFontFamily(family);
  const entries = FONT_CATALOG.filter((entry) => entry.family === canonical);
  const uniqueWeights =
    entries.length > 0
      ? Array.from(new Set(entries.map((entry) => `${entry.weight}:${entry.style}`)))
      : ['400:normal'];
  return Promise.all(
    uniqueWeights.map((pair) => {
      const [weight, style] = pair.split(':') as [string, 'normal' | 'italic'];
      return loadBrowserFont(canonical, weight, style);
    })
  ).catch(() => undefined);
}

/** Loads every fontFamily used on a Fabric canvas and repaints once FontFaces resolve. */
export async function loadCanvasFontFamilies(canvas: {
  getObjects?: () => unknown[];
  requestRenderAll?: () => void;
}): Promise<void> {
  const objects = typeof canvas.getObjects === 'function' ? canvas.getObjects() : [];
  const families = new Set<string>();
  for (const raw of objects) {
    const family = (raw as { fontFamily?: unknown })?.fontFamily;
    if (typeof family === 'string' && family) families.add(family);
  }
  if (families.size === 0) return;
  await Promise.all([...families].map((family) => loadBrowserFontFamily(family)));
  for (const family of families) {
    cache.clearFontCache(family);
  }
  for (const raw of objects) {
    const obj = raw as {
      fontFamily?: unknown;
      dirty?: boolean;
      _clearCache?: () => void;
      initDimensions?: () => void;
      setCoords?: () => void;
    };
    if (typeof obj.fontFamily === 'string') {
      obj.dirty = true;
      if (typeof obj._clearCache === 'function') obj._clearCache();
      if (typeof obj.initDimensions === 'function') obj.initDimensions();
      if (typeof obj.setCoords === 'function') obj.setCoords();
    }
  }
  if (typeof canvas.requestRenderAll === 'function') canvas.requestRenderAll();
}
