// Spec: docs/specs/ux-19-kpi-dashboard-delta-periodo.md — esqueleto do contrato (RED)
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

/**
 * Monta o KPI mensal do dashboard — esqueleto (RED) até a implementação de `FR-001`.
 *
 * @param currentCents Receita (PAID) do mês corrente em centavos.
 * @param previousCents Receita (PAID) do mesmo trecho do mês anterior em centavos.
 * @param now Instante de referência (relógio do servidor).
 * @returns Contrato do KPI mensal (ainda não implementado).
 * @throws Error Sempre — esqueleto do ciclo RED.
 * @example
 * buildDashboardMonthlyRevenue(200800, 160000, new Date("2026-12-15T12:00:00.000Z"));
 */
export function buildDashboardMonthlyRevenue(
  currentCents: number,
  previousCents: number,
  now: Date,
): DashboardMonthlyRevenue {
  void currentCents;
  void previousCents;
  void now;
  throw new Error("buildDashboardMonthlyRevenue: esqueleto (RED) — implementar em FR-001");
}
