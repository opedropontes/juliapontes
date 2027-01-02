"use client";

import { useTranslations } from "next-intl";
import type { ReportGranularity } from "@/domain/admin/report-period";
import type { AdminReportSeriesPoint } from "@/domain/admin/report-types";
import { formatBrlCents } from "@/domain/billing/pricing";
import type { SupportedLocale } from "@/domain/identity/types";
import { formatReportBucket, normalizeSeriesBars } from "./report-ui";

export interface ReportsRevenueChartProps {
  readonly locale: SupportedLocale;
  readonly granularity: ReportGranularity;
  readonly title: string;
  readonly series: readonly AdminReportSeriesPoint[];
}

/**
 * Gráfico de barras inline (CSS puro) da série temporal de receita por bucket (`day`/`week`/`month`),
 * com rótulo acessível por barra e fallback de estado vazio.
 *
 * @param props Locale, granularidade, título traduzido e pontos da série.
 * @returns Seção com `<ol>` de barras normalizadas pela maior receita.
 * @throws Nunca lança.
 * @example
 * <ReportsRevenueChart locale="pt" granularity="day" title={t("adminStudio.reports.seriesTitle")}
 *   series={overview.series} />
 */
export function ReportsRevenueChart({
  locale,
  granularity,
  title,
  series,
}: ReportsRevenueChartProps) {
  const t = useTranslations();
  const bars = normalizeSeriesBars(series);

  return (
    <section className="jp-bento-card flex flex-col gap-3 p-4 sm:p-5" aria-label={title}>
      <h3 className="text-body font-semibold text-[var(--admin-text)]">{title}</h3>
      {bars.length === 0 ? (
        <p className="text-meta text-[var(--admin-text-muted)]">
          {t("adminStudio.reports.emptySection")}
        </p>
      ) : (
        <ol className="flex h-40 items-end gap-1 overflow-x-auto pb-1">
          {bars.map((bar) => {
            const bucketLabel = formatReportBucket(bar.bucket, granularity, locale);
            const valueLabel = formatBrlCents(bar.revenueCents, locale);
            return (
              <li
                key={bar.bucket}
                className="flex h-full min-w-[18px] flex-1 flex-col items-center justify-end gap-1"
                aria-label={`${bucketLabel}: ${valueLabel} (${bar.paidOrdersCount})`}
                title={`${bucketLabel}: ${valueLabel}`}
              >
                <div
                  aria-hidden="true"
                  className="w-full rounded-control bg-[var(--admin-accent)]"
                  style={{ height: `${Math.max(bar.heightPct, bar.revenueCents > 0 ? 2 : 0)}%` }}
                />
                <span aria-hidden="true" className="whitespace-nowrap text-meta tabular-nums text-[var(--admin-text-muted)]">
                  {bucketLabel}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
