import rawPack from '@/data/presets/sandha-ladbible-237.json';
import {
  getPlateFilePath,
  PLATE_ROUTE_PREFIX,
  PLATE_TOKEN_PREFIX,
  sanitizePlateFilename,
} from './plate-store';

export interface SandhaPresetAdVariables {
  width?: number;
  height?: number;
  backgroundImage: string;
  badgeText: string;
  insetImage?: string;
  showInset?: boolean;
  headline: string;
  underlineColor?: string;
  accentColor?: string;
  footerTag?: string;
  headlineCopy?: string;
  [key: string]: unknown;
}

export interface SandhaPresetAdCopy {
  primaryText: string;
  metaHeadline: string;
  metaDescription: string;
  cta: string;
  metaCta: string;
  destination: string;
  buttonUrl: string;
}

export interface SandhaPresetAd {
  id: string;
  label: string;
  templateId: string;
  angle: string;
  status: string;
  inspiredBy?: string;
  plateKind?: string;
  insetKey?: string;
  variables: SandhaPresetAdVariables;
  copy: SandhaPresetAdCopy;
}

export interface SandhaPresetPack {
  id: string;
  name: string;
  version: number;
  templateId: string;
  dimensions: { width: number; height: number };
  aspectRatio: string;
  plateToken: string;
  plateEnv: string;
  fallbackPlate: string;
  newsFraming: Record<string, unknown>;
  delivery: Record<string, unknown>;
  ads: SandhaPresetAd[];
}

export interface ResolvedSandhaPresetAd extends SandhaPresetAd {
  variables: SandhaPresetAdVariables & { width: number; height: number };
}

export const SANDHA_PRESET_PACK = rawPack as unknown as SandhaPresetPack;

export const SANDHA_FALLBACK_PLATE =
  typeof rawPack.fallbackPlate === 'string' && rawPack.fallbackPlate.length > 0
    ? rawPack.fallbackPlate
    : '/templates/assets/subject_couple.png';

/**
 * Local studio fixtures used when the Drive plate volume is not mounted, so the
 * 24 preset cards stay visually diverse instead of repeating one fallback photo.
 */
export const LOCAL_PLATE_FALLBACKS = [
  SANDHA_FALLBACK_PLATE,
  '/templates/assets/708926461_1395192449309305_8374726598657871924_n.jpg',
  '/templates/assets/683603373_1370815381747012_6689720620668515890_n.jpg',
  '/templates/assets/690932544_2044657062928419_3510044298782481584_n.jpg',
  '/templates/assets/454764568_519708763960530_6790632999777670255_n.jpg',
  '/templates/assets/557628331_1455951115685173_1991965658951438256_n.jpg',
];

export function localFallbackPlateForIndex(index: number): string {
  const safe = Number.isFinite(index) && index >= 0 ? Math.floor(index) : 0;
  return LOCAL_PLATE_FALLBACKS[safe % LOCAL_PLATE_FALLBACKS.length];
}

/**
 * Resolves a {{SANDHA_PLATE_DIR}}/filename reference into a browser- and engine-safe
 * /api/presets/plate/filename route when the local plate exists, or a public fallback fixture.
 */
export function resolvePlateReference(reference: string): string {
  if (typeof reference !== 'string' || reference.length === 0) {
    return SANDHA_FALLBACK_PLATE;
  }

  if (reference.startsWith(PLATE_TOKEN_PREFIX)) {
    const filename = sanitizePlateFilename(reference.slice(PLATE_TOKEN_PREFIX.length));
    if (filename && getPlateFilePath(filename)) {
      return `${PLATE_ROUTE_PREFIX}${encodeURIComponent(filename)}`;
    }
    return SANDHA_FALLBACK_PLATE;
  }

  if (reference.startsWith(PLATE_ROUTE_PREFIX)) {
    const filename = sanitizePlateFilename(decodeURIComponent(reference.slice(PLATE_ROUTE_PREFIX.length)));
    if (filename && getPlateFilePath(filename)) {
      return `${PLATE_ROUTE_PREFIX}${encodeURIComponent(filename)}`;
    }
    return SANDHA_FALLBACK_PLATE;
  }

  return reference;
}

export function resolveSandhaPresetAd(ad: SandhaPresetAd): ResolvedSandhaPresetAd {
  const variables = { ...ad.variables } as SandhaPresetAdVariables & { width: number; height: number };
  variables.width = 1080;
  variables.height = 1350;
  const rawBackground = String(variables.backgroundImage || '');
  const resolvedBackground = resolvePlateReference(rawBackground);
  if (rawBackground.startsWith(PLATE_TOKEN_PREFIX) && resolvedBackground === SANDHA_FALLBACK_PLATE) {
    const index = SANDHA_PRESET_PACK.ads.findIndex((item) => item.id === ad.id);
    variables.backgroundImage = localFallbackPlateForIndex(index);
  } else {
    variables.backgroundImage = resolvedBackground;
  }
  if (variables.insetImage) {
    variables.insetImage = resolvePlateReference(String(variables.insetImage));
  }
  return {
    ...ad,
    templateId: ad.templateId || SANDHA_PRESET_PACK.templateId,
    variables,
  };
}

export function listSandhaPresets(): ResolvedSandhaPresetAd[] {
  return SANDHA_PRESET_PACK.ads.map(resolveSandhaPresetAd);
}

export function getSandhaPresetById(id: string): ResolvedSandhaPresetAd | null {
  const found = SANDHA_PRESET_PACK.ads.find((ad) => ad.id === id);
  return found ? resolveSandhaPresetAd(found) : null;
}

export function getSandhaPresetPackMetadata() {
  return {
    id: SANDHA_PRESET_PACK.id,
    name: SANDHA_PRESET_PACK.name,
    version: SANDHA_PRESET_PACK.version,
    templateId: SANDHA_PRESET_PACK.templateId,
    dimensions: SANDHA_PRESET_PACK.dimensions,
    aspectRatio: SANDHA_PRESET_PACK.aspectRatio,
    plateEnv: SANDHA_PRESET_PACK.plateEnv,
    fallbackPlate: SANDHA_FALLBACK_PLATE,
    newsFraming: SANDHA_PRESET_PACK.newsFraming,
    delivery: SANDHA_PRESET_PACK.delivery,
    total: SANDHA_PRESET_PACK.ads.length,
  };
}
