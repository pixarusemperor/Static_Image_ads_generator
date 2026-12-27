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

export function diagnoseAd(
  variant: Record<string, unknown>,
  context?: DiagnoseContext
): AdDiagnosticsResult;
