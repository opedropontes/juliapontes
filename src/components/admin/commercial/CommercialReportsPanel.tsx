"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { adminApiFetch } from "@/components/admin/ui";
import type { ReportGranularity } from "@/domain/admin/report-period";
import type {
  AdminReportAbc,
  AdminReportOverview,
  AdminReportSales,
  AdminReportSubscriptions,
  ReportAbcDimension,
} from "@/domain/admin/report-types";
import type { SupportedLocale } from "@/domain/identity/types";
import {
  buildReportExportUrl,
  buildReportRequestUrls,
  isReportPeriodSelectionValid,
  reportPeriodQueryParams,
  type ReportPeriodSelection,
} from "./reports/report-ui";
import { ReportsAbcTable } from "./reports/ReportsAbcTable";
import { ReportsKpiCards, type ReportKpiCard } from "./reports/ReportsKpiCards";
import { ReportsPeriodBar } from "./reports/ReportsPeriodBar";
import { ReportsRevenueChart } from "./reports/ReportsRevenueChart";
import { ReportsSalesTable } from "./reports/ReportsSalesTable";
import { ReportsSubscriptionsSummary } from "./reports/ReportsSubscriptionsSummary";

export interface CommercialReportsPanelProps {
  readonly locale: SupportedLocale;
}

interface ReportBundle {
  readonly overview: AdminReportOverview;
  readonly sales: AdminReportSales;
  readonly subscriptions: AdminReportSubscriptions;
  readonly abc: AdminReportAbc;
}

function overviewCards(
  overview: AdminReportOverview,
  t: (key: string) => string,
): readonly ReportKpiCard[] {
  return [
    {
      key: "grossRevenueCents",
      label: t("adminStudio.reports.metrics.grossRevenueCents"),
      metric: overview.metrics.grossRevenueCents,
      format: "currency",
    },
    {
      key: "netRevenueCents",
      label: t("adminStudio.reports.metrics.netRevenueCents"),
      metric: overview.metrics.netRevenueCents,
      format: "currency",
    },
    {
      key: "paidOrdersCount",
      label: t("adminStudio.reports.metrics.paidOrdersCount"),
      metric: overview.metrics.paidOrdersCount,
      format: "number",
    },
    {
      key: "averageTicketCents",
      label: t("adminStudio.reports.metrics.averageTicketCents"),
      metric: overview.metrics.averageTicketCents,
      format: "currency",
    },
    {
      key: "conversionRatePct",
      label: t("adminStudio.reports.metrics.conversionRatePct"),
      metric: overview.metrics.conversionRatePct,
      format: "percent",
    },
    {
      key: "discountsCents",
      label: t("adminStudio.reports.metrics.discountsCents"),
      metric: overview.metrics.discountsCents,
      format: "currency",
    },
  ];
}

/**
 * Painel de `/admin/relatorios` (Estúdio, grupo Visão geral): barra de período com presets e
 * comparação automática (Δ%), cards KPI de vendas (R1/R4), série temporal (R6), receita por
 * produto (R2), Curva ABC clientes/produtos (R10/R11), resumo de assinaturas (R7/R8) e
 * export CSV de cada conjunto.
 *
 * Consome as rotas privadas `/api/admin/reports/{overview,sales,subscriptions,abc,export}`
 * (permissão `reports:view_commercial` — ADMIN com 2FA).
 *
 * @param props Locale da interface.
 * @returns Painel completo com período, KPIs, gráficos, tabelas e links de export CSV.
 * @throws Nunca lança — falhas de API viram estado de erro com botão "Tentar novamente".
 * @example
 * <CommercialReportsPanel locale="pt" />
 */
export function CommercialReportsPanel({ locale }: CommercialReportsPanelProps) {
  const t = useTranslations();

  const [selection, setSelection] = useState<ReportPeriodSelection>({ preset: "current_month" });
  const [granularity, setGranularity] = useState<ReportGranularity | "">("");
  const [dimension, setDimension] = useState<ReportAbcDimension>("customer");
  const [reloadTick, setReloadTick] = useState(0);
  const [result, setResult] = useState<{
    readonly key: string;
    readonly data: ReportBundle | null;
    readonly error: boolean;
  } | null>(null);

  const validSelection = isReportPeriodSelectionValid(selection);
  const requestKey = `${JSON.stringify(reportPeriodQueryParams(selection))}|${granularity}|${dimension}|${reloadTick}`;
  const loading = validSelection && (result === null || result.key !== requestKey);
  const data = result?.data ?? null;
  const error = result?.error ?? false;

  useEffect(() => {
    if (!validSelection) return;
    const controller = new AbortController();
    const urls = buildReportRequestUrls(selection, granularity, dimension);
    const options = { cache: "no-store" as const, signal: controller.signal };
    void Promise.all([
      adminApiFetch<AdminReportOverview>(urls.overview, options),
      adminApiFetch<AdminReportSales>(urls.sales, options),
      adminApiFetch<AdminReportSubscriptions>(urls.subscriptions, options),
      adminApiFetch<AdminReportAbc>(urls.abc, options),
    ]).then(([overview, sales, subscriptions, abc]) => {
      if (controller.signal.aborted) return;
      if (
        !overview.ok ||
        !sales.ok ||
        !subscriptions.ok ||
        !abc.ok ||
        !overview.data ||
        !sales.data ||
        !subscriptions.data ||
        !abc.data
      ) {
        setResult({ key: requestKey, data: null, error: true });
        return;
      }
      setResult({
        key: requestKey,
        data: {
          overview: overview.data,
          sales: sales.data,
          subscriptions: subscriptions.data,
          abc: abc.data,
        },
        error: false,
      });
    });
    return () => controller.abort();
  }, [selection, granularity, dimension, requestKey, validSelection]);

  const period = data?.overview.period ?? null;
  const comparison = data?.overview.comparison ?? null;

  return (
    <section className="flex flex-col gap-4" aria-label={t("adminStudio.reports.title")}>
      <header className="flex flex-col gap-1">
        <h2 className="text-reading font-semibold text-[var(--admin-text)]">
          {t("adminStudio.reports.title")}
        </h2>
        <p className="text-meta text-[var(--admin-text-muted)]">{t("adminStudio.reports.subtitle")}</p>
      </header>

      <ReportsPeriodBar
        locale={locale}
        selection={selection}
        onChange={setSelection}
        granularity={granularity}
        onGranularityChange={setGranularity}
        period={period}
        comparison={comparison}
        invalidRange={!validSelection}
      />

      {loading ? (
        <p role="status" className="text-meta text-[var(--admin-text-muted)]">
          {t("adminStudio.reports.loading")}
        </p>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-[var(--admin-alert)]/40 bg-[var(--admin-alert-soft)] px-4 py-3 text-meta text-[var(--admin-alert)]"
        >
          <span>{t("adminStudio.reports.loadError")}</span>
          <button
            type="button"
            onClick={() => setReloadTick((tick) => tick + 1)}
            className="inline-flex min-h-control-md items-center rounded-control border border-[var(--admin-alert)]/50 bg-[var(--admin-surface)] px-3 py-1.5 font-medium text-[var(--admin-alert)]"
          >
            {t("adminStudio.reports.retry")}
          </button>
        </div>
      ) : null}

      {data ? (
        <>
          <section className="flex flex-col gap-3" aria-label={t("adminStudio.reports.overviewTitle")}>
            <h3 className="text-body font-semibold text-[var(--admin-text)]">
              {t("adminStudio.reports.overviewTitle")}
            </h3>
            <ReportsKpiCards locale={locale} cards={overviewCards(data.overview, t)} />
          </section>

          <ReportsRevenueChart
            locale={locale}
            granularity={data.overview.granularity}
            title={t("adminStudio.reports.seriesTitle")}
            series={data.overview.series}
          />

          <ReportsSalesTable
            locale={locale}
            products={data.sales.products}
            exportUrl={buildReportExportUrl("sales", selection, granularity)}
          />

          <ReportsAbcTable
            locale={locale}
            data={data.abc}
            onDimensionChange={setDimension}
            exportUrl={buildReportExportUrl(
              dimension === "customer" ? "abc-customer" : "abc-product",
              selection,
            )}
          />

          <ReportsSubscriptionsSummary
            locale={locale}
            data={data.subscriptions}
            exportUrl={buildReportExportUrl("subscriptions", selection, granularity)}
          />
        </>
      ) : null}
    </section>
  );
}
