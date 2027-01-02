// Spec: docs/specs/0014-ux-19-kpi-dashboard-delta-periodo.md
import { computeDeltaPct } from "./report-metrics";
import { resolveReportPeriods, type ReportPeriodRange } from "./report-period";
import type { ReportPeriodRangeView } from "./report-types";

/**
 * KPI "Resumo do Mês" do Painel do Dia (issue #150 · UX-19): receita do mês corrente, receita
 * do mesmo trecho do mês anterior, Δ% e as duas janelas resolvidas (ISO UTC + chave i18n).
 */
export interface DashboardMonthlyRevenue {
  readonly revenueMonthCents: number;
  readonly revenuePreviousMonthCents: number;
  readonly revenueMonthDeltaPct: number | null;
  readonly period: ReportPeriodRangeView;
  readonly comparison: ReportPeriodRangeView;
}

/** Converte o intervalo resolvido (com `Date`) na view serializável da API/UI (ISO UTC). */
function toRangeView(range: ReportPeriodRange): ReportPeriodRangeView {
  return Object.freeze({
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    labelKey: range.labelKey,
  });
}

/**
 * Monta o KPI mensal do dashboard com as mesmas janelas e o mesmo Δ% dos Relatórios comerciais
 * (preset `current_month`): período = 1º dia do mês corrente 00:00 UTC → `now`; comparação =
 * 1º dia do mês anterior 00:00 UTC → mesmo dia/hora (com clamp no último dia do mês anterior).
 *
 * @param currentCents Receita (pedidos `PAID`) do período corrente, em centavos.
 * @param previousCents Receita (pedidos `PAID`) do período de comparação, em centavos.
 * @param now Instante de referência (relógio do servidor, UTC).
 * @returns KPI congelado: valores, `revenueMonthDeltaPct` (`computeDeltaPct`; `null` sem base) e
 *   as views `period`/`comparison` com `labelKey` de `adminStudio.reports.period.*`.
 * @throws RangeError Quando `now` não é uma `Date` válida (propagada de `resolveReportPeriods`).
 * @example
 * const kpi = buildDashboardMonthlyRevenue(200800, 160000, new Date("2026-12-15T12:00:00.000Z"));
 * kpi.revenueMonthDeltaPct; // 25.5
 * kpi.period.from; // "2026-12-01T00:00:00.000Z"
 * kpi.comparison.to; // "2026-11-15T12:00:00.000Z"
 */
export function buildDashboardMonthlyRevenue(
  currentCents: number,
  previousCents: number,
  now: Date,
): DashboardMonthlyRevenue {
  const { current, comparison } = resolveReportPeriods({ preset: "current_month" }, now);
  return Object.freeze({
    revenueMonthCents: currentCents,
    revenuePreviousMonthCents: previousCents,
    revenueMonthDeltaPct: computeDeltaPct(currentCents, previousCents),
    period: toRangeView(current),
    comparison: toRangeView(comparison),
  });
}
