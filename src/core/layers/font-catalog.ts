export interface FontCatalogEntry {
  family: string;
  slug: string;
  weight: number;
  style: 'normal' | 'italic';
  bundledFile?: string;
  remoteUrl?: string;
  cacheFile?: string;
  fallback: 'Inter' | 'Anton';
}

const GOOGLE = 'https://raw.githubusercontent.com/google/fonts/main/ofl';

export const CORE_FONT_FAMILIES = ['Anton', 'Inter', 'Lato'] as const;

/** Small core TTFs ship in the image; the French-accented pack is fetched lazily once. */
export const FONT_CATALOG: FontCatalogEntry[] = [
  { family: 'Anton', slug: 'anton', weight: 400, style: 'normal', bundledFile: 'Anton-Regular.ttf', fallback: 'Inter' },
  { family: 'Inter', slug: 'inter', weight: 400, style: 'normal', bundledFile: 'Inter-Regular.ttf', fallback: 'Inter' },
  { family: 'Inter', slug: 'inter', weight: 700, style: 'normal', bundledFile: 'Inter-Bold.ttf', fallback: 'Inter' },
  { family: 'Lato', slug: 'lato', weight: 400, style: 'italic', bundledFile: 'Lato-Italic.ttf', fallback: 'Inter' },

  { family: 'Bebas Neue', slug: 'bebas-neue', weight: 400, style: 'normal', remoteUrl: `${GOOGLE}/bebasneue/BebasNeue-Regular.ttf`, cacheFile: 'BebasNeue-Regular.ttf', fallback: 'Anton' },
  { family: 'Oswald', slug: 'oswald', weight: 400, style: 'normal', remoteUrl: `${GOOGLE}/oswald/Oswald%5Bwght%5D.ttf`, cacheFile: 'Oswald.ttf', fallback: 'Anton' },
  { family: 'Oswald', slug: 'oswald', weight: 700, style: 'normal', remoteUrl: `${GOOGLE}/oswald/Oswald%5Bwght%5D.ttf`, cacheFile: 'Oswald.ttf', fallback: 'Anton' },
  { family: 'Barlow Condensed', slug: 'barlow-condensed', weight: 400, style: 'normal', remoteUrl: `${GOOGLE}/barlowcondensed/BarlowCondensed-Regular.ttf`, cacheFile: 'BarlowCondensed-Regular.ttf', fallback: 'Anton' },
  { family: 'Barlow Condensed', slug: 'barlow-condensed', weight: 700, style: 'normal', remoteUrl: `${GOOGLE}/barlowcondensed/BarlowCondensed-Bold.ttf`, cacheFile: 'BarlowCondensed-Bold.ttf', fallback: 'Anton' },
  { family: 'Montserrat', slug: 'montserrat', weight: 400, style: 'normal', remoteUrl: `${GOOGLE}/montserrat/Montserrat%5Bwght%5D.ttf`, cacheFile: 'Montserrat.ttf', fallback: 'Inter' },
  { family: 'Montserrat', slug: 'montserrat', weight: 700, style: 'normal', remoteUrl: `${GOOGLE}/montserrat/Montserrat%5Bwght%5D.ttf`, cacheFile: 'Montserrat.ttf', fallback: 'Inter' },
  { family: 'Playfair Display', slug: 'playfair-display', weight: 400, style: 'normal', remoteUrl: `${GOOGLE}/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf`, cacheFile: 'PlayfairDisplay.ttf', fallback: 'Inter' },
  { family: 'Playfair Display', slug: 'playfair-display', weight: 700, style: 'normal', remoteUrl: `${GOOGLE}/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf`, cacheFile: 'PlayfairDisplay.ttf', fallback: 'Inter' },
  { family: 'Roboto Condensed', slug: 'roboto-condensed', weight: 400, style: 'normal', remoteUrl: `${GOOGLE}/robotocondensed/RobotoCondensed%5Bwght%5D.ttf`, cacheFile: 'RobotoCondensed.ttf', fallback: 'Anton' },
  { family: 'Roboto Condensed', slug: 'roboto-condensed', weight: 700, style: 'normal', remoteUrl: `${GOOGLE}/robotocondensed/RobotoCondensed%5Bwght%5D.ttf`, cacheFile: 'RobotoCondensed.ttf', fallback: 'Anton' },
  { family: 'Poppins', slug: 'poppins', weight: 400, style: 'normal', remoteUrl: `${GOOGLE}/poppins/Poppins-Regular.ttf`, cacheFile: 'Poppins-Regular.ttf', fallback: 'Inter' },
  { family: 'Poppins', slug: 'poppins', weight: 700, style: 'normal', remoteUrl: `${GOOGLE}/poppins/Poppins-Bold.ttf`, cacheFile: 'Poppins-Bold.ttf', fallback: 'Inter' },
];

export const FONT_FAMILIES = Array.from(new Set(FONT_CATALOG.map((entry) => entry.family)));

export function normalizeFontFamily(family: string): string {
  return FONT_CATALOG.find((entry) => entry.family.toLowerCase() === family.trim().toLowerCase())?.family || family.trim() || 'Inter';
}

export function parseFontWeight(weight?: string | number): number {
  if (typeof weight === 'number' && Number.isFinite(weight)) return weight;
  const raw = String(weight ?? '').trim().toLowerCase();
  if (raw === 'bold' || raw === 'bolder') return 700;
  if (raw === 'normal' || raw === '' || raw === 'regular') return 400;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : 400;
}
