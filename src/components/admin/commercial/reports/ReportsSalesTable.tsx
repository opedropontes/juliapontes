"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import type { AdminReportSalesProductRow } from "@/domain/admin/report-types";
import { formatBrlCents } from "@/domain/billing/pricing";
import type { SupportedLocale } from "@/domain/identity/types";
import { formatReportDeltaView, formatReportMetricValue } from "./report-ui";

export interface ReportsSalesTableProps {
  readonly locale: SupportedLocale;
  readonly products: readonly AdminReportSalesProductRow[];
  readonly exportUrl: string;
}

const EXPORT_LINK_CLASSES =
  "inline-flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-1.5 text-meta font-medium text-[var(--admin-text)] transition-colors hover:bg-[var(--admin-surface-muted)]";

function productTitle(product: AdminReportSalesProductRow, locale: SupportedLocale): string {
  const preferIt = locale === "it";
  return (preferIt ? product.titleIt : product.titlePt) ?? (preferIt ? product.titlePt : product.titleIt) ?? product.productId;
}

/**
 * Tabela "Receita por produto" (R2): ranking com receita, unidades, pedidos, participação,
 * valor do período anterior e Δ%, além do link de export CSV do conjunto `sales`.
 *
 * @param props Locale, produtos rankeados e URL de export CSV.
 * @returns Seção com título, link "Exportar CSV" e tabela acessível (vazia → estado vazio).
 * @throws Nunca lança.
 * @example
 * <ReportsSalesTable locale="pt" products={sales.products} exportUrl={buildReportExportUrl("sales", selection)} />
 */
export function ReportsSalesTable({ locale, products, exportUrl }: ReportsSalesTableProps) {
  const t = useTranslations();

  return (
    <section className="jp-bento-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--admin-border)] px-4 py-3 sm:px-5">
        <h3 className="text-meta font-semibold text-[var(--admin-text)]">
          {t("adminStudio.reports.salesTitle")}
        </h3>
        <a href={exportUrl} className={EXPORT_LINK_CLASSES} download>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("adminStudio.reports.exportCsv")}</span>
        </a>
      </div>
      {products.length === 0 ? (
        <p className="px-4 py-5 text-meta text-[var(--admin-text-muted)] sm:px-5">
          {t("adminStudio.reports.emptySection")}
        </p>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label={t("adminStudio.reports.salesTitle")}
          className="jp-table-wrap rounded-none border-0"
        >
          <table className="text-left text-meta">
            <caption className="visually-hidden">{t("adminStudio.reports.salesTitle")}</caption>
            <thead className="text-[var(--color-secondary)]">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.reports.table.rank")}</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.reports.table.product")}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.revenue")}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.units")}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.orders")}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.share")}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.previous")}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.reports.table.delta")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-hairline)]">
              {products.map((product, index) => {
                const delta = formatReportDeltaView(product.deltaPct, locale);
                return (
                  <tr key={product.productId}>
                    <td className="px-4 py-3 tabular-nums text-[var(--color-secondary)]">{index + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--color-primary)]">
                      {productTitle(product, locale)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-primary)]">
                      {formatBrlCents(product.revenueCents, locale)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-secondary)]">
                      {product.unitsSold}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-secondary)]">
                      {product.ordersCount}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-secondary)]">
                      {formatReportMetricValue(product.sharePct, "percent", locale)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--color-secondary)]">
                      {formatBrlCents(product.previousRevenueCents, locale)}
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
