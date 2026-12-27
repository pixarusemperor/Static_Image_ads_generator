export interface TemplateCatalogMetaEntry {
  id: string;
  name: string;
  category: string;
  group: string;
  dimensions: { width: number; height: number };
  aspectRatio: string;
  exactSlots: string[];
  idealFor: string;
  maxHeadlineWords: number;
  exampleAngle: string;
}

export interface LaunchedAdFallback {
  id: string;
  postNumber: number | null;
  templateId: string;
  label: string;
  hookAngle: string;
  avatar: string;
  priceXaf: number | null;
  volumeMl: number | null;
  funnelType: string;
  headline: string;
  subtitle: string;
  dockerImage: string;
  fallbackVisual: string;
  copy: string;
  winner: boolean;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const MCP_PROTOCOL_VERSION: string;
export const MCP_SERVER_INFO: { name: string; version: string };
export const TRACKING_CODES: string[];
export const TRACKING_CODE_REGEX: RegExp;
export const SLOP_PHRASES: string[];
export const TEMPLATE_CATALOG_META: Record<string, TemplateCatalogMetaEntry>;
export const BUILTIN_TEMPLATE_IDS: string[];
export const LAUNCHED_AD_FALLBACKS: LaunchedAdFallback[];
export const MCP_SERVER_INSTRUCTIONS: string;
export const MCP_TOOLS: McpToolDefinition[];

export interface MysteryObjectEntry {
  nicheId: string;
  category: string;
  intangibleService: string;
  tangibleMysteryObject: string;
  patternInterruptConcept: string;
  tabloidBannerFormula: string;
  visualFocalDirectives: string;
  recommendedTemplates: string[];
}

export const LAUNCHED_TEMPLATE_MAP: Record<string, string>;
export function buildLaunchedTemplateVariables(params: {
  adId?: string;
  angle?: string;
  templateId: string;
  visualUrl: string;
  headline: string;
  subtitle?: string;
  priceXaf?: number | null;
  volumeMl?: number | null;
}): Record<string, unknown>;
export const NICHE_MYSTERY_OBJECT_MATRIX: Record<string, MysteryObjectEntry>;
export function lookupMysteryObject(query?: string): MysteryObjectEntry;
export function buildSoftwareCapabilities(brand?: string): Record<string, unknown>;
export function createJsonRpcResult(id: unknown, result: unknown): Record<string, unknown>;
export function createJsonRpcError(
  id: unknown,
  code: number,
  message: string,
  data?: unknown
): Record<string, unknown>;
