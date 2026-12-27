export type DiagnosticStatus = 'pass' | 'warn' | 'fail';

export interface DiagnosticAxisResult {
  score: number;
  status: DiagnosticStatus;
  notes: string[];
}

export interface DiagnosticIssue {
  axis: 'cohesion' | 'copywritingBrain' | 'visualLegibility' | 'assetHygiene' | 'antiSameness';
  code: string;
  severity: 'warn' | 'block';
  message: string;
}

export interface AdDiagnosticsResult {
  overallScore: number;
  status: DiagnosticStatus;
  axes: {
    cohesion: DiagnosticAxisResult;
    copywritingBrain: DiagnosticAxisResult;
    visualLegibility: DiagnosticAxisResult;
    assetHygiene: DiagnosticAxisResult;
    antiSameness: DiagnosticAxisResult;
  };
  warnings: DiagnosticIssue[];
  hardBlocks: DiagnosticIssue[];
  fixes: string[];
}

export interface DiagnoseContext {
  brand?: string;
  batchVariants?: Array<Record<string, unknown>>;
  launchedAds?: Array<Record<string, unknown>>;
  brainCues?: string[];
  approvedPrices?: string[];
}

export const EM_DASH_REGEX: RegExp;
export const MEDICAL_CLAIM_PATTERNS: RegExp[];
export const AZADI_LEAK_REGEX: RegExp;
export const SAFARI_LEAK_REGEX: RegExp;
export const RENDERED_TEXT_FIELDS: string[];
export const RENDERED_IMAGE_FIELDS: string[];
export const RENDERED_ALL_FIELDS: string[];
export function safeDecode(value: string): string;
export function collectLayerStrings(layers: unknown): { texts: string[]; images: string[] };

export function diagnoseAd(
  variant: Record<string, unknown>,
  context?: DiagnoseContext
): AdDiagnosticsResult;
