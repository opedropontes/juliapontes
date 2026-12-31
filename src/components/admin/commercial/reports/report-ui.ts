import type { ReportExportKind } from "@/application/contracts/admin-reports.contracts";
import type { ReportGranularity, ReportPeriodPreset } from "@/domain/admin/report-period";
import type { ReportMetricValue } from "@/domain/admin/report-metrics";
import type { AdminReportSeriesPoint, ReportAbcDimension } from "@/domain/admin/report-types";
import { formatBrlCents } from "@/domain/billing/pricing";
import type { SupportedLocale } from "@/domain/identity/types";

/**
 * Seleção de período da barra de relatórios da UI (preset + parâmetros do preset).
 * `from`/`to` chegam no formato do `<input type="date">` (`YYYY-MM-DD`) e são convertidos
 * para intervalo UTC de dia inteiro nas queries da API.
 */
export interface ReportPeriodSelection {
  readonly preset: ReportPeriodPreset;
  readonly quarter?: number;
  readonly year?: number;
  readonly month?: number;
  readonly from?: string;
  readonly to?: string;
}

/** Formato de exibição de uma métrica nos cards KPI. */
export type ReportMetricFormat = "currency" | "number" | "percent";

/** Tom semântico do Δ% (usado em cor + seta, nunca só cor). */
export type ReportDeltaTone = "positive" | "negative" | "neutral";

function intlLocale(locale: SupportedLocale): string {
  return locale === "it" ? "it-IT" : "pt-BR";
}

/**
 * Converte a seleção de período da UI nos parâmetros de query aceitos pela API de relatórios
 * (`preset`, `quarter`/`year`, `month`/`year` ou `from`/`to` em ISO 8601 UTC).
 *
 * @param selection Seleção atual do usuário (preset + parâmetros).
 * @returns Objeto `string` → `string` sem chaves vazias/indefinidas.
 * @throws Nunca lança.
 * @example
 * reportPeriodQueryParams({ preset: "quarter", quarter: 2, year: 2026 });
 * // => { preset: "quarter", quarter: "2", year: "2026" }
 */
export function reportPeriodQueryParams(
  selection: ReportPeriodSelection,
): Record<string, string> {
  switch (selection.preset) {
    case "quarter":
      return {
        preset: "quarter",
        quarter: String(selection.quarter ?? 1),
        year: String(selection.year ?? new Date().getUTCFullYear()),
      };
    case "month":
      return {
        preset: "month",
        month: String(selection.month ?? 1),
        year: String(selection.year ?? new Date().getUTCFullYear()),
      };
    case "custom":
      return {
        preset: "custom",
        from: `${selection.from ?? ""}T00:00:00.000Z`,
        to: `${selection.to ?? ""}T23:59:59.999Z`,
      };
    default:
      return { preset: selection.preset };
  }
}

/**
 * Informa se a seleção de período pode ser consultada na API (presets fixos sempre válidos;
 * `custom` exige `from`/`to` preenchidos e `to >= from`).
 *
 * @param selection Seleção de período da UI.
 * @returns `true` quando a seleção é consultável.
 * @throws Nunca lança.
 * @example
 * isReportPeriodSelectionValid({ preset: "custom", from: "2026-12-10", to: "2026-12-01" }); // => false
 */
export function isReportPeriodSelectionValid(selection: ReportPeriodSelection): boolean {
  if (selection.preset !== "custom") return true;
  if (!selection.from || !selection.to) return false;
  return Date.parse(selection.to) >= Date.parse(selection.from);
}

/**
 * Monta a URL de um endpoint de relatório com o período (e granularidade opcional) da seleção.
 *
 * @param path Caminho do endpoint (ex.: `/api/admin/reports/overview`).
 * @param selection Seleção de período atual.
 * @param granularity Granularidade escolhida (`""` = automática do servidor).
 * @param extra Parâmetros adicionais (ex.: `{ dimension: "product" }`).
 * @returns URL relativa com query string escapada.
 * @throws Nunca lança.
 * @example
 * buildReportApiUrl("/api/admin/reports/overview", { preset: "current_month" }, ""); // => "/api/admin/reports/overview?preset=current_month"
 */
export function buildReportApiUrl(
  path: string,
  selection: ReportPeriodSelection,
  granularity: ReportGranularity | "" = "",
  extra: Readonly<Record<string, string>> = {},
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...extra, ...reportPeriodQueryParams(selection) })) {
    if (value.length > 0) params.set(key, value);
  }
  if (granularity !== "") params.set("granularity", granularity);
  return `${path}?${params.toString()}`;
}

/**
 * Monta o link direto de export CSV (`GET /api/admin/reports/export`) para o período atual.
 *
 * @param kind Conjunto exportável (`overview`, `sales`, `subscriptions`, `abc-customer`…).
 * @param selection Seleção de período atual.
 * @param granularity Granularidade opcional (`""` = automática).
 * @returns URL relativa que baixa o CSV com `Content-Disposition: attachment`.
 * @throws Nunca lança.
 * @example
 * buildReportExportUrl("sales", { preset: "previous_month" });
 * // => "/api/admin/reports/export?kind=sales&format=csv&preset=previous_month"
 */
export function buildReportExportUrl(
  kind: ReportExportKind,
  selection: ReportPeriodSelection,
  granularity: ReportGranularity | "" = "",
): string {
  return buildReportApiUrl("/api/admin/reports/export", selection, granularity, {
    kind,
    format: "csv",
  });
}

/**
 * Monta as quatro URLs consumidas pelo painel de relatórios em uma única passada.
 *
 * @param selection Seleção de período atual.
 * @param granularity Granularidade opcional (`""` = automática).
 * @param dimension Dimensão da Curva ABC (`customer` | `product`).
 * @returns URLs de `overview`, `sales`, `subscriptions` e `abc`.
 * @throws Nunca lança.
 * @example
 * const urls = buildReportRequestUrls({ preset: "current_month" }, "", "customer");
 * // urls.abc => "/api/admin/reports/abc?dimension=customer&preset=current_month"
 */
export function buildReportRequestUrls(
  selection: ReportPeriodSelection,
  granularity: ReportGranularity | "",
  dimension: ReportAbcDimension,
): Record<"overview" | "sales" | "subscriptions" | "abc", string> {
  return {
    overview: buildReportApiUrl("/api/admin/reports/overview", selection, granularity),
    sales: buildReportApiUrl("/api/admin/reports/sales", selection, granularity),
    subscriptions: buildReportApiUrl("/api/admin/reports/subscriptions", selection, granularity),
    abc: buildReportApiUrl("/api/admin/reports/abc", selection, "", { dimension }),
  };
}

/**
 * Formata a variação percentual (Δ%) exibida nos cards e tabelas: `—` quando não há
 * período anterior (`null`/`undefined`/`NaN`) e sinal explícito (`+`/`-`) nos demais.
 *
 * @param deltaPct Variação percentual retornada pela API (ex.: `12.5` = +12,5%).
 * @param locale Locale da interface.
 * @returns Texto formatado (`"+12,5%"`, `"-4,2%"`, `"—"`).
 * @throws Nunca lança.
 * @example
 * formatDeltaPct(12.5, "pt"); // => "+12,5%"
 */
export function formatDeltaPct(
  deltaPct: number | null | undefined,
  locale: SupportedLocale,
): string {
  if (deltaPct === null || deltaPct === undefined || !Number.isFinite(deltaPct)) return "—";
  return new Intl.NumberFormat(intlLocale(locale), {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(deltaPct / 100);
}

/**
 * Classifica o tom semântico do Δ% para cor e seta (sinais não dependem só da cor).
 *
 * @param deltaPct Variação percentual (ou `null`).
 * @returns `positive`, `negative` ou `neutral`.
 * @throws Nunca lança.
 * @example
 * reportDeltaTone(-3); // => "negative"
 */
export function reportDeltaTone(deltaPct: number | null | undefined): ReportDeltaTone {
  if (deltaPct === null || deltaPct === undefined || !Number.isFinite(deltaPct) || deltaPct === 0) {
    return "neutral";
  }
  return deltaPct > 0 ? "positive" : "negative";
}

/**
 * Formata o valor de uma métrica conforme o tipo (moeda BRL, número inteiro ou percentual).
 *
 * @param value Valor numérico da API (centavos quando `currency`; pontos percentuais quando `percent`).
 * @param format Formato desejado.
 * @param locale Locale da interface.
 * @returns Texto formatado para exibição.
 * @throws Nunca lança.
 * @example
 * formatReportMetricValue(123450, "currency", "pt"); // => "R$ 1.234,50"
 */
export function formatReportMetricValue(
  value: number,
  format: ReportMetricFormat,
  locale: SupportedLocale,
): string {
  if (format === "currency") return formatBrlCents(value, locale);
  if (format === "percent") {
    return new Intl.NumberFormat(intlLocale(locale), {
      style: "percent",
      maximumFractionDigits: 1,
    }).format(value / 100);
  }
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 0 }).format(value);
}

/**
 * Formata o intervalo fechado `[from, to]` (ISO UTC) em datas curtas do locale.
 *
 * @param fromIso Início do período em ISO 8601.
 * @param toIso Fim do período em ISO 8601.
 * @param locale Locale da interface.
 * @returns Intervalo no formato `dd/mm/aaaa – dd/mm/aaaa`.
 * @throws Nunca lança para datas ISO válidas.
 * @example
 * formatReportDateRange("2026-12-01T00:00:00.000Z", "2026-12-28T23:59:59.999Z", "pt");
 * // => "01/12/2026 – 28/12/2026"
 */
export function formatReportDateRange(
  fromIso: string,
  toIso: string,
  locale: SupportedLocale,
): string {
  const formatter = new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: "short",
    timeZone: "UTC",
  });
  return `${formatter.format(new Date(fromIso))} – ${formatter.format(new Date(toIso))}`;
}

/**
 * Formata o rótulo curto de um bucket da série (`YYYY-MM-DD`) conforme a granularidade.
 *
 * @param bucket Data do bucket em `YYYY-MM-DD` (UTC).
 * @param granularity Granularidade (`day`, `week` ou `month`).
 * @param locale Locale da interface.
 * @returns `dd/mm` para dia/semana e `mm/aaaa` para mês.
 * @throws Nunca lança para buckets válidos.
 * @example
 * formatReportBucket("2026-12-01", "month", "pt"); // => "12/2026"
 */
export function formatReportBucket(
  bucket: string,
  granularity: ReportGranularity,
  locale: SupportedLocale,
): string {
  const date = new Date(`${bucket}T00:00:00.000Z`);
  const options: Intl.DateTimeFormatOptions =
    granularity === "month"
      ? { month: "2-digit", year: "numeric", timeZone: "UTC" }
      : { day: "2-digit", month: "2-digit", timeZone: "UTC" };
  return new Intl.DateTimeFormat(intlLocale(locale), options).format(date);
}

/** Ponto da série com a altura normalizada (0–100) para o gráfico de barras. */
export interface ReportSeriesBar extends AdminReportSeriesPoint {
  readonly heightPct: number;
}

/**
 * Normaliza a série temporal em alturas percentuais (0–100) relativas à maior receita.
 *
 * @param series Pontos da série retornados pela API.
 * @returns A mesma série com `heightPct` (inteiro 0–100).
 * @throws Nunca lança.
 * @example
 * normalizeSeriesBars([{ bucket: "2026-12-01", revenueCents: 5000, paidOrdersCount: 1 }])[0].heightPct; // => 100
 */
export function normalizeSeriesBars(
  series: readonly AdminReportSeriesPoint[],
): readonly ReportSeriesBar[] {
  const max = series.reduce((acc, point) => Math.max(acc, point.revenueCents), 0);
  return series.map((point) => ({
    ...point,
    heightPct: max > 0 ? Math.round((point.revenueCents / max) * 100) : 0,
  }));
}

/** Rótulo e tom prontos para um Δ% (evita repetir a lógica em cada tabela). */
export interface ReportDeltaView {
  readonly label: string;
  readonly tone: ReportDeltaTone;
}

/**
 * Monta o texto e o tom do Δ% de uma métrica ou linha de tabela.
 *
 * @param deltaPct Variação percentual (ou `null`).
 * @param locale Locale da interface.
 * @returns `{ label, tone }` prontos para renderização.
 * @throws Nunca lança.
 * @example
 * formatReportDeltaView(12.5, "pt"); // => { label: "+12,5%", tone: "positive" }
 */
export function formatReportDeltaView(
  deltaPct: number | null | undefined,
  locale: SupportedLocale,
): ReportDeltaView {
  return { label: formatDeltaPct(deltaPct, locale), tone: reportDeltaTone(deltaPct) };
}

/**
 * Classes de cor do badge de Δ% conforme o tom semântico (o sinal nunca depende só da cor:
 * a seta e o percentual assinado acompanham o badge).
 *
 * @param tone Tom retornado por `reportDeltaTone`/`formatReportDeltaView`.
 * @returns Utilitários Tailwind com os tokens do Estúdio para fundo e texto do badge.
 * @throws Nunca lança.
 * @example
 * reportDeltaToneClass("positive"); // "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
 */
export function reportDeltaToneClass(tone: ReportDeltaTone): string {
  if (tone === "positive") return "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]";
  if (tone === "negative") return "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]";
  return "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]";
}

/**
 * Seta do badge de Δ% por tom (`▲` sobe, `▼` desce, `•` estável ou sem base anterior).
 *
 * @param tone Tom retornado por `reportDeltaTone`/`formatReportDeltaView`.
 * @returns Glifo decorativo (`aria-hidden` no consumidor) da seta correspondente.
 * @throws Nunca lança.
 * @example
 * reportDeltaToneArrow("negative"); // "▼"
 */
export function reportDeltaToneArrow(tone: ReportDeltaTone): string {
  if (tone === "positive") return "▲";
  if (tone === "negative") return "▼";
  return "•";
}

/** Formata `ReportMetricValue` mantendo o formato pedido (re-export de conveniência). */
export function metricPreviousLabel(
  metric: ReportMetricValue,
  format: ReportMetricFormat,
  locale: SupportedLocale,
): string {
  return formatReportMetricValue(metric.previous, format, locale);
}
