/**
 * Resolução pura de períodos comparados dos relatórios comerciais (ADR-0015 §2).
 *
 * Todas as datas são instantes UTC. Intervalos fechados terminam em `23:59:59.999Z` para que
 * o SQL use comparação inclusiva (`>= from AND <= to`); o preset `current_month` termina em
 * `now`. A comparação é sempre o período equivalente anterior (mês anterior, mesmo trimestre/mês
 * do ano anterior, mesmos 90 dias anteriores ou período anterior de mesma duração).
 */

/** Presets aceitos pela API de relatórios (`?preset=`). */
export type ReportPeriodPreset =
  | "current_month"
  | "previous_month"
  | "last_90_days"
  | "quarter"
  | "month"
  | "custom";

/** Granularidade da série temporal derivada da duração do período. */
export type ReportGranularity = "day" | "week" | "month";

/** Intervalo fechado `[from, to]` com a chave i18n do rótulo exibido na UI. */
export interface ReportPeriodRange {
  readonly from: Date;
  readonly to: Date;
  readonly labelKey: string;
}

/** Entrada da resolução de período (mesmo shape do contrato Zod `reportPeriodSchema`). */
export type ReportPeriodInput =
  | { readonly preset: "current_month" }
  | { readonly preset: "previous_month" }
  | { readonly preset: "last_90_days" }
  | { readonly preset: "quarter"; readonly quarter: number; readonly year: number }
  | { readonly preset: "month"; readonly month: number; readonly year: number }
  | { readonly preset: "custom"; readonly from: Date; readonly to: Date };

/** Período atual + comparação + granularidade da série, já resolvidos. */
export interface ReportPeriodResolution {
  readonly preset: ReportPeriodPreset;
  readonly current: ReportPeriodRange;
  readonly comparison: ReportPeriodRange;
  readonly granularity: ReportGranularity;
}

/** Chaves i18n (`messages/pt.json` e `messages/it.json`) dos rótulos de período. */
export const REPORT_PERIOD_LABEL_KEYS = Object.freeze({
  currentMonth: "adminStudio.reports.period.currentMonth",
  previousMonth: "adminStudio.reports.period.previousMonth",
  twoMonthsAgo: "adminStudio.reports.period.twoMonthsAgo",
  last90Days: "adminStudio.reports.period.last90Days",
  previous90Days: "adminStudio.reports.period.previous90Days",
  quarter: "adminStudio.reports.period.quarter",
  previousYearQuarter: "adminStudio.reports.period.previousYearQuarter",
  month: "adminStudio.reports.period.month",
  previousYearMonth: "adminStudio.reports.period.previousYearMonth",
  custom: "adminStudio.reports.period.custom",
  previousPeriod: "adminStudio.reports.period.previousPeriod",
} as const);

const DAY_MS = 86_400_000;
const LAST_90_DAYS_COUNT = 90;
const MAX_DAY_GRANULARITY_INCLUSIVE_DAYS = 62;
const MAX_WEEK_GRANULARITY_INCLUSIVE_DAYS = 180;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

function assertValidDate(date: Date, field: string): void {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new RangeError(`report-period: ${field} inválida`);
  }
}

function assertIntInRange(value: number, min: number, max: number, field: string): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`report-period: ${field} fora da faixa ${min}..${max}`);
  }
}

/** Primeiro instante UTC de um mês (índice 0–11; aceita overflow/underflow de ano). */
function startOfUtcMonth(year: number, monthIndex: number): Date {
  return new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
}

/** Último instante UTC de um mês (`23:59:59.999`). */
function endOfUtcMonth(year: number, monthIndex: number): Date {
  return new Date(startOfUtcMonth(year, monthIndex + 1).getTime() - 1);
}

/** Quantidade de dias de um mês UTC (índice 0–11; aceita underflow de ano). */
function daysInUtcMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * Deriva a granularidade da série a partir do número de dias inclusivos do período:
 * `day` até 62 dias, `week` até 180 dias, `month` acima.
 *
 * @param from Início do período (inclusivo).
 * @param to Fim do período (inclusivo).
 * @returns Granularidade `"day" | "week" | "month"`.
 * @throws Nunca lança.
 * @example
 * granularityFor(new Date("2026-12-01T00:00:00.000Z"), new Date("2026-12-28T12:00:00.000Z")); // "day"
 */
function granularityFor(from: Date, to: Date): ReportGranularity {
  const inclusiveDays = (to.getTime() - from.getTime() + 1) / DAY_MS;
  if (inclusiveDays <= MAX_DAY_GRANULARITY_INCLUSIVE_DAYS) return "day";
  if (inclusiveDays <= MAX_WEEK_GRANULARITY_INCLUSIVE_DAYS) return "week";
  return "month";
}

function frozenRange(from: Date, to: Date, labelKey: string): ReportPeriodRange {
  return Object.freeze({ from, to, labelKey });
}

/**
 * Resolve o período atual, o período de comparação e a granularidade da série para um preset
 * dos relatórios comerciais (ADR-0015 §2).
 *
 * Regras (relógio injetado em `now`, tudo em UTC):
 * - `current_month`: 1º dia do mês corrente → `now`; comparação = 1º dia do mês anterior → mesmo
 *   dia/hora (clamp no último dia do mês anterior).
 * - `previous_month`: mês anterior fechado; comparação = mês retrasado fechado.
 * - `last_90_days`: `now − 90 dias` → `now`; comparação = os 90 dias imediatamente anteriores.
 * - `quarter` + `year`: trimestre fechado; comparação = mesmo trimestre do ano anterior.
 * - `month` + `year`: mês fechado; comparação = mesmo mês do ano anterior.
 * - `custom`: `[from, to]`; comparação = período imediatamente anterior de mesma duração.
 *
 * @param input Preset e parâmetros (`quarter`/`year`, `month`/`year` ou `from`/`to`).
 * @param now Instante de referência (relógio injetado).
 * @returns Períodos resolvidos com rótulos i18n e granularidade.
 * @throws RangeError Quando a entrada é inválida (datas inválidas, `to <= from`, faixas fora de
 *   `quarter` 1–4, `month` 1–12 ou `year` 2000–2100).
 * @example
 * const res = resolveReportPeriods({ preset: "current_month" }, new Date("2026-12-28T12:00:00.000Z"));
 * res.current.from.toISOString(); // "2026-12-01T00:00:00.000Z"
 * res.comparison.to.toISOString(); // "2026-11-28T12:00:00.000Z"
 * res.granularity; // "day"
 */
export function resolveReportPeriods(
  input: ReportPeriodInput,
  now: Date,
): ReportPeriodResolution {
  assertValidDate(now, "now");
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();

  switch (input.preset) {
    case "current_month": {
      const current = frozenRange(
        startOfUtcMonth(y, m),
        new Date(now.getTime()),
        REPORT_PERIOD_LABEL_KEYS.currentMonth,
      );
      const prevStart = startOfUtcMonth(y, m - 1);
      const prevYear = prevStart.getUTCFullYear();
      const prevMonth = prevStart.getUTCMonth();
      const clampedDay = Math.min(now.getUTCDate(), daysInUtcMonth(prevYear, prevMonth));
      const comparisonTo = new Date(
        Date.UTC(
          prevYear,
          prevMonth,
          clampedDay,
          now.getUTCHours(),
          now.getUTCMinutes(),
          now.getUTCSeconds(),
          now.getUTCMilliseconds(),
        ),
      );
      const comparison = frozenRange(
        prevStart,
        comparisonTo,
        REPORT_PERIOD_LABEL_KEYS.previousMonth,
      );
      return Object.freeze({
        preset: input.preset,
        current,
        comparison,
        granularity: granularityFor(current.from, current.to),
      });
    }

    case "previous_month": {
      const current = frozenRange(
        startOfUtcMonth(y, m - 1),
        endOfUtcMonth(y, m - 1),
        REPORT_PERIOD_LABEL_KEYS.previousMonth,
      );
      const comparison = frozenRange(
        startOfUtcMonth(y, m - 2),
        endOfUtcMonth(y, m - 2),
        REPORT_PERIOD_LABEL_KEYS.twoMonthsAgo,
      );
      return Object.freeze({
        preset: input.preset,
        current,
        comparison,
        granularity: granularityFor(current.from, current.to),
      });
    }

    case "last_90_days": {
      const to = new Date(now.getTime());
      const from = new Date(now.getTime() - LAST_90_DAYS_COUNT * DAY_MS);
      const current = frozenRange(from, to, REPORT_PERIOD_LABEL_KEYS.last90Days);
      const comparison = frozenRange(
        new Date(from.getTime() - LAST_90_DAYS_COUNT * DAY_MS),
        new Date(from.getTime() - 1),
        REPORT_PERIOD_LABEL_KEYS.previous90Days,
      );
      return Object.freeze({
        preset: input.preset,
        current,
        comparison,
        granularity: granularityFor(current.from, current.to),
      });
    }

    case "quarter": {
      assertIntInRange(input.quarter, 1, 4, "quarter");
      assertIntInRange(input.year, MIN_YEAR, MAX_YEAR, "year");
      const firstMonth = (input.quarter - 1) * 3;
      const lastMonth = firstMonth + 2;
      const current = frozenRange(
        startOfUtcMonth(input.year, firstMonth),
        endOfUtcMonth(input.year, lastMonth),
        REPORT_PERIOD_LABEL_KEYS.quarter,
      );
      const comparison = frozenRange(
        startOfUtcMonth(input.year - 1, firstMonth),
        endOfUtcMonth(input.year - 1, lastMonth),
        REPORT_PERIOD_LABEL_KEYS.previousYearQuarter,
      );
      return Object.freeze({
        preset: input.preset,
        current,
        comparison,
        granularity: granularityFor(current.from, current.to),
      });
    }

    case "month": {
      assertIntInRange(input.month, 1, 12, "month");
      assertIntInRange(input.year, MIN_YEAR, MAX_YEAR, "year");
      const monthIndex = input.month - 1;
      const current = frozenRange(
        startOfUtcMonth(input.year, monthIndex),
        endOfUtcMonth(input.year, monthIndex),
        REPORT_PERIOD_LABEL_KEYS.month,
      );
      const comparison = frozenRange(
        startOfUtcMonth(input.year - 1, monthIndex),
        endOfUtcMonth(input.year - 1, monthIndex),
        REPORT_PERIOD_LABEL_KEYS.previousYearMonth,
      );
      return Object.freeze({
        preset: input.preset,
        current,
        comparison,
        granularity: granularityFor(current.from, current.to),
      });
    }

    case "custom": {
      assertValidDate(input.from, "from");
      assertValidDate(input.to, "to");
      const duration = input.to.getTime() - input.from.getTime();
      if (duration <= 0) {
        throw new RangeError("report-period: custom exige to > from");
      }
      const current = frozenRange(
        new Date(input.from.getTime()),
        new Date(input.to.getTime()),
        REPORT_PERIOD_LABEL_KEYS.custom,
      );
      const comparison = frozenRange(
        new Date(input.from.getTime() - duration - 1),
        new Date(input.from.getTime() - 1),
        REPORT_PERIOD_LABEL_KEYS.previousPeriod,
      );
      return Object.freeze({
        preset: input.preset,
        current,
        comparison,
        granularity: granularityFor(current.from, current.to),
      });
    }
  }
}
