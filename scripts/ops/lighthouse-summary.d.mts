/**
 * Tipos do resumo dos relatórios do Lighthouse CI (`scripts/ops/lighthouse-summary.mjs`).
 * O script é JavaScript puro (roda com `node` no CI, sem build); este arquivo dá tipos
 * ao import dos testes, já que `allowJs: false` no tsconfig.
 */

export declare const CATEGORY_KEYS: readonly string[];
export declare const CATEGORY_LABELS: Readonly<Record<string, string>>;
export declare const METRIC_AUDITS: Readonly<Record<string, string>>;

export declare class LighthouseReportError extends Error {}

export interface LighthouseRun {
  url: string;
  scores: Record<string, number | null>;
  metrics: Record<string, string>;
}

export interface LighthouseSummary {
  runs: LighthouseRun[];
}

export declare function formatScore(score: number | null): string;
export declare function summarizeReports(dir: string): LighthouseSummary;
export declare function renderMarkdown(summary: LighthouseSummary): string;
export declare function runSummary(dir: string | undefined, options?: { summaryFile?: string }): number;
