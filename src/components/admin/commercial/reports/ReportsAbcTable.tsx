"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { SegmentedControl } from "@/components/admin/ui";
import type { AbcClass } from "@/domain/admin/abc-curve";
import type { AdminReportAbc, ReportAbcDimension } from "@/domain/admin/report-types";
import { formatBrlCents } from "@/domain/billing/pricing";
import type { SupportedLocale } from "@/domain/identity/types";
import { formatReportDateRange, formatReportDeltaView, formatReportMetricValue } from "./report-ui";

export interface ReportsAbcTableProps {
  readonly locale: SupportedLocale;
  readonly data: AdminReportAbc;
  readonly onDimensionChange: (next: ReportAbcDimension) => void;
  readonly exportUrl: string;
}

const EXPORT_LINK_CLASSES =
  "inline-flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-1.5 text-meta font-medium text-[var(--admin-text)] transition-colors hover:bg-[var(--admin-surface-muted)]";

function classBadgeClasses(abcClass: AbcClass): string {
  if (abcClass === "A") return "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]";
  if (abcClass === "B") return "bg-[var(--admin-accent-soft,var(--admin-surface-muted))] text-[var(--admin-accent)]";
  return "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]";
}

function itemName(item: AdminReportAbc["items"][number], locale: SupportedLocale): string {
  if (item.name.trim().length > 0) return item.name;
  const preferIt = locale === "it";
  return (preferIt ? item.titleIt : item.titlePt) ?? (preferIt ? item.titlePt : item.titleIt) ?? item.entityId;
}

/**
 * Tabela da Curva ABC (R10 clientes / R11 produtos): resumo por classe (A/B/C), seletor de
 * dimensão, ranking com participação, acumulado, classe colorida, valor anterior e Δ%,
 * além do link de export CSV da dimensão ativa.
 *
 * @param props Locale, resposta da Curva ABC, troca de dimensão e URL de export CSV.
 * @returns Seção com seletor de dimensão, chips de resumo e tabela acessível.
 * @throws Nunca lança.
 * @example
 * <ReportsAbcTable locale="pt" data={abc} onDimensionChange={setDimension}
 *   exportUrl={buildReportExportUrl(dimension === "customer" ? "abc-customer" : "abc-product", selection)} />
 */
export function ReportsAbcTable({
  locale,
  data,
  onDimensionChange,
  exportUrl,
}: ReportsAbcTableProps) {
  const t = useTranslations();

  return (
    <section className="jp-bento-card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-[var(--admin-border)] px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-meta font-semibold text-[var(--admin-text)]">
              {t("adminStudio.reports.abcTitle")}
            </h3>
            <p className="text-meta tabular-nums text-[var(--admin-text-muted)]">
              {formatReportDateRange(data.period.from, data.period.to, locale)}
            </p>
          </div>
          <a href={exportUrl} className={EXPORT_LINK_CLASSES} download>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("adminStudio.reports.exportCsv")}</span>
          </a>
        </div>
        <SegmentedControl<ReportAbcDimension>
          label={t("adminStudio.reports.abcDimensionLabel")}
          value={data.dimension}
          onChange={onDimensionChange}
          options={[
            { value: "customer", label: t("adminStudio.reports.abcDimension.customer") },
            { value: "product", label: t("adminStudio.reports.abcDimension.product") },
          ]}
        />
        <ul className="flex flex-wrap gap-2">
          {data.classes.map((summary) => (
            <li
              key={summary.abcClass}
              className="inline-flex items-center gap-2 rounded-pill border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2.5 py-1 text-meta"
            >
              <span className={`rounded-pill px-1.5 py-0.5 font-semibold ${classBadgeClasses(summary.abcClass)}`}>
                {t(`adminStudio.reports.abcClasses.${summary.abcClass}`)}
              </span>
              <span className="text-[var(--admin-text-muted)]">
                {t("adminStudio.reports.abcSummary", {
                  count: summary.entitiesCount,
                  share: formatReportMetricValue(summary.sharePct, "percent", locale),
                })}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {data.items.length === 0 ? (
        <p className="px-4 py-5 text-meta text-[var(--admin-text-muted)] sm:px-5">
          {t("adminStudio.reports.emptySection")}
        </p>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label={t("adminStudio.reports.abcTitle")}
          className="jp-table-wrap rounded-none border-0"
        >
          <table className="text-left text-meta">
            <caption className="visually-hidden">{t("adminStudio.reports.abcTitle")}</caption>
            <thead className="text-[var(--color-secondary)]">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.reports.table.rank")}</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  {t(data.dimension === "customer" ? "adminStudio.reports.table.customer" : "adminStudio.reports.table.product")}
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.revenue")}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.orders")}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.share")}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.cumulative")}</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.reports.table.abcClass")}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.previous")}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.delta")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-hairline)]">
              {data.items.map((item) => {
                const delta = formatReportDeltaView(item.deltaPct, locale);
                return (
                  <tr key={item.entityId}>
                    <td className="px-4 py-3 tabular-nums text-[var(--color-secondary)]">{item.rank}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[var(--color-primary)]">{itemName(item, locale)}</p>
                      {item.email ? (
                        <p className="text-[var(--color-secondary)]">{item.email}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-primary)]">
                      {formatBrlCents(item.revenueCents, locale)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-secondary)]">
                      {item.ordersCount}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-secondary)]">
                      {formatReportMetricValue(item.sharePct, "percent", locale)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-secondary)]">
                      {formatReportMetricValue(item.cumulativePct, "percent", locale)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-pill px-2.5 py-0.5 text-meta font-semibold ${classBadgeClasses(item.abcClass)}`}
                      >
                        {t(`adminStudio.reports.abcClasses.${item.abcClass}`)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-secondary)]">
                      {formatBrlCents(item.previousRevenueCents, locale)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-primary)]">
                      {delta.label}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
