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
  } catch {
    // Bundled CSS fallbacks (Inter/Anton/Lato) keep the UI readable offline.
  }
}

export function loadBrowserFontFamily(family: string): Promise<unknown> {
  return Promise.all([loadBrowserFont(family, '400'), loadBrowserFont(family, '700')]).catch(() => undefined);
}
