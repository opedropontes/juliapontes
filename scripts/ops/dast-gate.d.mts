/**
 * Tipos do critério de falha do DAST (`scripts/ops/dast-gate.mjs`).
 * O script é JavaScript puro (roda com `node` no CI, sem build); este arquivo dá
 * tipos ao import dos testes, já que `allowJs: false` no tsconfig.
 */

export declare const RISK_LABELS: Readonly<Record<number, string>>;
export declare const BLOCKING_RISK_CODE: number;

export declare class DastReportError extends Error {}

export interface DastAlert {
  site: string;
  pluginId: string;
  name: string;
  confidence: string;
  instances: number;
  riskCode: number;
  risk: string;
}

export interface DastResult {
  sites: number;
  alerts: DastAlert[];
  blocking: DastAlert[];
  byRisk: { 0: number; 1: number; 2: number; 3: number; unknown: number };
  instances: number;
}

export declare function evaluateReport(report: unknown): DastResult;
export declare function assertScanCovered(result: DastResult): DastResult;
export declare function runGate(
  reportPath: string | undefined,
  options?: { summaryFile?: string },
): number;
