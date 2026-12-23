import { cache } from 'fabric';

const loadedFaces = new Set<string>();

/** Lazily registers a font from the local cache API as a browser FontFace. */
export async function loadBrowserFont(
  family: string,
  weight: string | number = '400',
  style: 'normal' | 'italic' = 'normal'
): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof FontFace === 'undefined') {
    return;
  }
  const key = `${family}:${weight}:${style}`;
  if (loadedFaces.has(key)) return;
  const url = `/api/fonts?family=${encodeURIComponent(family)}&weight=${encodeURIComponent(String(weight))}&style=${style}`;
  try {
    const face = new FontFace(family, `url("${url}")`, { weight: String(weight), style });
    await face.load();
    document.fonts.add(face);
    loadedFaces.add(key);
    cache.clearFontCache(family);
  } catch {
    // Bundled CSS fallbacks (Inter/Anton/Lato) keep the UI readable offline.
  }
}

export function loadBrowserFontFamily(family: string): Promise<unknown> {
  return Promise.all([loadBrowserFont(family, '400'), loadBrowserFont(family, '700')]).catch(() => undefined);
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
