"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import type { AdminReportSubscriptions } from "@/domain/admin/report-types";
import type { SupportedLocale } from "@/domain/identity/types";
import { ReportsKpiCards, type ReportKpiCard } from "./ReportsKpiCards";
import { formatReportMetricValue } from "./report-ui";

export interface ReportsSubscriptionsSummaryProps {
  readonly locale: SupportedLocale;
  readonly data: AdminReportSubscriptions;
  readonly exportUrl: string;
}

const EXPORT_LINK_CLASSES =
  "inline-flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-1.5 text-meta font-medium text-[var(--admin-text)] transition-colors hover:bg-[var(--admin-surface-muted)]";

/**
 * Bloco de assinaturas recorrentes do relatório (R7/R8): KPIs de MRR/ARR/base/novas/canceladas/
 * churn com Δ% e tabela de retenção por coorte, com link de export CSV do conjunto.
 *
 * @param props Locale, resposta `/api/admin/reports/subscriptions` e URL de export CSV.
 * @returns Seção com cards KPI e tabela de coortes.
 * @throws Nunca lança.
 * @example
 * <ReportsSubscriptionsSummary locale="pt" data={subscriptions}
 *   exportUrl={buildReportExportUrl("subscriptions", selection)} />
 */
export function ReportsSubscriptionsSummary({
  locale,
  data,
  exportUrl,
}: ReportsSubscriptionsSummaryProps) {
  const t = useTranslations();

  const cards: ReportKpiCard[] = [
    {
      key: "mrrCents",
      label: t("adminStudio.reports.metrics.mrrCents"),
      metric: data.metrics.mrrCents,
      format: "currency",
    },
    {
      key: "arrCents",
      label: t("adminStudio.reports.metrics.arrCents"),
      metric: data.metrics.arrCents,
      format: "currency",
    },
    {
      key: "activeSubscriptionsCount",
      label: t("adminStudio.reports.metrics.activeSubscriptionsCount"),
      metric: data.metrics.activeSubscriptionsCount,
      format: "number",
    },
    {
      key: "newSubscriptionsCount",
      label: t("adminStudio.reports.metrics.newSubscriptionsCount"),
      metric: data.metrics.newSubscriptionsCount,
      format: "number",
    },
    {
      key: "canceledSubscriptionsCount",
      label: t("adminStudio.reports.metrics.canceledSubscriptionsCount"),
      metric: data.metrics.canceledSubscriptionsCount,
      format: "number",
    },
    {
      key: "churnRatePct",
      label: t("adminStudio.reports.metrics.churnRatePct"),
      metric: data.metrics.churnRatePct,
      format: "percent",
    },
    {
      key: "trialingSubscriptionsCount",
      label: t("adminStudio.reports.metrics.trialingSubscriptionsCount"),
      metric: data.metrics.trialingSubscriptionsCount,
      format: "number",
    },
    {
      key: "pastDueSubscriptionsCount",
      label: t("adminStudio.reports.metrics.pastDueSubscriptionsCount"),
      metric: data.metrics.pastDueSubscriptionsCount,
      format: "number",
    },
    {
      key: "cancelAtPeriodEndCount",
      label: t("adminStudio.reports.metrics.cancelAtPeriodEndCount"),
      metric: data.metrics.cancelAtPeriodEndCount,
      format: "number",
    },
    {
      key: "canceledMrrCents",
      label: t("adminStudio.reports.metrics.canceledMrrCents"),
      metric: data.metrics.canceledMrrCents,
      format: "currency",
    },
    {
      key: "revenueChurnRatePct",
      label: t("adminStudio.reports.metrics.revenueChurnRatePct"),
      metric: data.metrics.revenueChurnRatePct,
      format: "percent",
    },
  ];

  return (
    <section className="flex flex-col gap-3" aria-label={t("adminStudio.reports.subscriptionsTitle")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-body font-semibold text-[var(--admin-text)]">
          {t("adminStudio.reports.subscriptionsTitle")}
        </h3>
        <a href={exportUrl} className={EXPORT_LINK_CLASSES} download>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("adminStudio.reports.exportCsv")}</span>
        </a>
      </div>
      <ReportsKpiCards locale={locale} cards={cards} />
      <div className="jp-bento-card overflow-hidden">
        <h3 className="border-b border-[var(--admin-border)] px-4 py-3 text-body font-semibold text-[var(--admin-text)] sm:px-5">
          {t("adminStudio.reports.cohortsTitle")}
        </h3>
        {data.cohorts.length === 0 ? (
          <p className="px-4 py-5 text-meta text-[var(--admin-text-muted)] sm:px-5">
            {t("adminStudio.reports.emptySection")}
          </p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label={t("adminStudio.reports.cohortsTitle")}
            className="jp-table-wrap rounded-none border-0"
          >
            <table className="text-left text-meta">
              <caption className="visually-hidden">{t("adminStudio.reports.cohortsTitle")}</caption>
              <thead className="text-[var(--color-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.reports.cohortsMonth")}</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.cohortsTotal")}</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.cohortsActive")}</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.cohortsRetention")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)]">
                {data.cohorts.map((cohort) => (
                  <tr key={cohort.month}>
                    <td className="px-4 py-3 tabular-nums text-[var(--color-primary)]">{cohort.month}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-secondary)]">{cohort.total}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-secondary)]">{cohort.active}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-primary)]">
                      {formatReportMetricValue(cohort.retentionPct, "percent", locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
