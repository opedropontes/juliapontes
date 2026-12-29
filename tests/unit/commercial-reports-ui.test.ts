import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type {
  AdminReportAbc,
  AdminReportSales,
  AdminReportSubscriptions,
} from "@/domain/admin/report-types";
import type { AdminPagedResult, AdminSubscriptionRecord } from "@/domain/admin/types";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string, values?: Record<string, unknown>) => {
    const full = namespace ? `${namespace}.${key}` : key;
    return values ? `${full} ${JSON.stringify(values)}` : full;
  },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: unknown }) => children ?? null,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt",
}));

import {
  buildReportApiUrl,
  buildReportExportUrl,
  buildReportRequestUrls,
  formatDeltaPct,
  formatReportBucket,
  formatReportDateRange,
  formatReportMetricValue,
  isReportPeriodSelectionValid,
  normalizeSeriesBars,
  reportDeltaTone,
  reportPeriodQueryParams,
} from "@/components/admin/commercial/reports/report-ui";
import { ReportsPeriodBar } from "@/components/admin/commercial/reports/ReportsPeriodBar";
import { ReportsKpiCards } from "@/components/admin/commercial/reports/ReportsKpiCards";
import { ReportsRevenueChart } from "@/components/admin/commercial/reports/ReportsRevenueChart";
import { ReportsAbcTable } from "@/components/admin/commercial/reports/ReportsAbcTable";
import { ReportsSalesTable } from "@/components/admin/commercial/reports/ReportsSalesTable";
import { ReportsSubscriptionsSummary } from "@/components/admin/commercial/reports/ReportsSubscriptionsSummary";
import { CommercialSubscriptionsPanel } from "@/components/admin/commercial/CommercialSubscriptionsPanel";
import { CommercialReportsPanel } from "@/components/admin/commercial/CommercialReportsPanel";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const COMMERCIAL_DIR = join(REPO_ROOT, "src/components/admin/commercial");

function readSrc(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

function renderComponent<P extends object>(Component: (props: P) => unknown, props: P): string {
  return renderToStaticMarkup(createElement(Component as unknown as ComponentType<P>, props));
}

describe("Relatórios comerciais — parâmetros de período (UI)", () => {
  it("monta a query de cada preset no formato aceito pela API", () => {
    expect(reportPeriodQueryParams({ preset: "current_month" })).toEqual({ preset: "current_month" });
    expect(reportPeriodQueryParams({ preset: "previous_month" })).toEqual({ preset: "previous_month" });
    expect(reportPeriodQueryParams({ preset: "last_90_days" })).toEqual({ preset: "last_90_days" });
    expect(reportPeriodQueryParams({ preset: "quarter", quarter: 2, year: 2026 })).toEqual({
      preset: "quarter",
      quarter: "2",
      year: "2026",
    });
    expect(reportPeriodQueryParams({ preset: "month", month: 7, year: 2025 })).toEqual({
      preset: "month",
      month: "7",
      year: "2025",
    });
  });

  it("converte datas do input date em intervalo UTC de dia inteiro", () => {
    expect(
      reportPeriodQueryParams({ preset: "custom", from: "2026-12-01", to: "2026-12-10" }),
    ).toEqual({
      preset: "custom",
      from: "2026-12-01T00:00:00.000Z",
      to: "2026-12-10T23:59:59.999Z",
    });
  });

  it("valida o período personalizado (to >= from, ambos preenchidos)", () => {
    expect(isReportPeriodSelectionValid({ preset: "current_month" })).toBe(true);
    expect(isReportPeriodSelectionValid({ preset: "quarter", quarter: 1, year: 2026 })).toBe(true);
    expect(isReportPeriodSelectionValid({ preset: "custom", from: "2026-12-01", to: "2026-12-10" })).toBe(true);
    expect(isReportPeriodSelectionValid({ preset: "custom", from: "2026-12-10", to: "2026-12-10" })).toBe(true);
    expect(isReportPeriodSelectionValid({ preset: "custom", from: "2026-12-10", to: "2026-12-01" })).toBe(false);
    expect(isReportPeriodSelectionValid({ preset: "custom", from: "2026-12-01" })).toBe(false);
    expect(isReportPeriodSelectionValid({ preset: "custom", from: "", to: "2026-12-10" })).toBe(false);
  });

  it("inclui granularidade opcional e monta as URLs dos quatro relatórios", () => {
    const selection = { preset: "last_90_days" as const };
    expect(buildReportApiUrl("/api/admin/reports/overview", selection, "week")).toBe(
      "/api/admin/reports/overview?preset=last_90_days&granularity=week",
    );
    const urls = buildReportRequestUrls(selection, "", "product");
    expect(urls.overview).toBe("/api/admin/reports/overview?preset=last_90_days");
    expect(urls.sales).toBe("/api/admin/reports/sales?preset=last_90_days");
    expect(urls.subscriptions).toBe("/api/admin/reports/subscriptions?preset=last_90_days");
    expect(urls.abc).toBe("/api/admin/reports/abc?dimension=product&preset=last_90_days");
  });

  it("monta o link de export CSV com os mesmos parâmetros do relatório", () => {
    expect(
      buildReportExportUrl("sales", { preset: "quarter", quarter: 4, year: 2026 }, "month"),
    ).toBe("/api/admin/reports/export?kind=sales&format=csv&preset=quarter&quarter=4&year=2026&granularity=month");
  });
});

describe("Relatórios comerciais — formatação Δ% e valores", () => {
  it("exibe — quando não há período anterior (deltaPct null) e sinal nos demais", () => {
    expect(formatDeltaPct(null, "pt")).toBe("—");
    expect(formatDeltaPct(undefined, "pt")).toBe("—");
    expect(formatDeltaPct(Number.NaN, "pt")).toBe("—");
    expect(formatDeltaPct(12.5, "pt")?.replace(/\u00a0/gu, " ")).toMatch(/^\+12,5\s?%$/u);
    expect(formatDeltaPct(-4.2, "pt")?.replace(/\u00a0/gu, " ")).toMatch(/^-4,2\s?%$/u);
  });

  it("classifica o tom do Δ (positivo, negativo, neutro)", () => {
    expect(reportDeltaTone(10)).toBe("positive");
    expect(reportDeltaTone(-1)).toBe("negative");
    expect(reportDeltaTone(0)).toBe("neutral");
    expect(reportDeltaTone(null)).toBe("neutral");
  });

  it("formata métricas em BRL, número e percentual", () => {
    expect(formatReportMetricValue(123450, "currency", "pt").replace(/\u00a0/gu, " ")).toContain("1.234,50");
    expect(formatReportMetricValue(1500, "number", "pt")).toBe("1.500");
    expect(formatReportMetricValue(37.5, "percent", "pt").replace(/\u00a0/gu, " ")).toMatch(/37,5\s?%$/u);
  });

  it("formata intervalo de datas e buckets em UTC", () => {
    expect(
      formatReportDateRange("2026-12-01T00:00:00.000Z", "2026-12-28T23:59:59.999Z", "pt"),
    ).toBe("01/12/2026 – 28/12/2026");
    expect(formatReportBucket("2026-12-01", "day", "pt")).toBe("01/12");
    expect(formatReportBucket("2026-12-01", "week", "pt")).toBe("01/12");
    expect(formatReportBucket("2026-12-01", "month", "pt")).toBe("12/2026");
  });

  it("normaliza as barras da série pela maior receita (0 quando tudo zerado)", () => {
    expect(
      normalizeSeriesBars([
        { bucket: "2026-12-01", revenueCents: 5000, paidOrdersCount: 1 },
        { bucket: "2026-12-02", revenueCents: 10000, paidOrdersCount: 2 },
      ]).map((bar) => bar.heightPct),
    ).toEqual([50, 100]);
    expect(
      normalizeSeriesBars([{ bucket: "2026-12-01", revenueCents: 0, paidOrdersCount: 0 }])[0]?.heightPct,
    ).toBe(0);
    expect(normalizeSeriesBars([])).toEqual([]);
  });
});

describe("Relatórios comerciais — componentes de UI", () => {
  const period = {
    from: "2026-12-01T00:00:00.000Z",
    to: "2026-12-28T23:59:59.999Z",
    labelKey: "adminStudio.reports.period.currentMonth",
  };
  const comparison = {
    from: "2026-11-01T00:00:00.000Z",
    to: "2026-11-28T23:59:59.999Z",
    labelKey: "adminStudio.reports.period.previousMonth",
  };

  it("ReportsPeriodBar renderiza os presets, o período resolvido e a comparação", () => {
    const html = renderComponent(ReportsPeriodBar, {
      locale: "pt",
      selection: { preset: "current_month" },
      onChange: () => undefined,
      granularity: "",
      onGranularityChange: () => undefined,
      period,
      comparison,
      invalidRange: false,
    });
    expect(html).toContain("adminStudio.reports.presets.currentMonth");
    expect(html).toContain("adminStudio.reports.presets.custom");
    expect(html).toContain("01/12/2026 – 28/12/2026");
    expect(html).toContain("adminStudio.reports.period.previousMonth");
    expect(html).toContain('role="radiogroup"');
  });

  it("ReportsPeriodBar avisa faixa inválida com role=alert", () => {
    const html = renderComponent(ReportsPeriodBar, {
      locale: "pt",
      selection: { preset: "custom", from: "2026-12-10", to: "2026-12-01" },
      onChange: () => undefined,
      granularity: "",
      onGranularityChange: () => undefined,
      period: null,
      comparison: null,
      invalidRange: true,
    });
    expect(html).toContain('role="alert"');
    expect(html).toContain("adminStudio.reports.errors.invalidRange");
  });

  it("ReportsKpiCards mostra valor atual, comparado e Δ% (— quando null)", () => {
    const html = renderComponent(ReportsKpiCards, {
      locale: "pt",
      cards: [
        {
          key: "grossRevenueCents",
          label: "adminStudio.reports.metrics.grossRevenueCents",
          format: "currency",
          metric: { value: 100000, previous: 50000, deltaPct: 100 },
        },
        {
          key: "conversionRatePct",
          label: "adminStudio.reports.metrics.conversionRatePct",
          format: "percent",
          metric: { value: 25, previous: 0, deltaPct: null },
        },
      ],
    });
    expect(html).toContain("adminStudio.reports.metrics.grossRevenueCents");
    expect(html).toContain("1.000,00");
    expect(html).toContain("+100");
    expect(html).toContain("—");
    expect(html).toContain('aria-live="polite"');
  });

  it("ReportsRevenueChart desenha uma barra por bucket com rótulo acessível", () => {
    const html = renderComponent(ReportsRevenueChart, {
      locale: "pt",
      granularity: "day",
      title: "adminStudio.reports.seriesTitle",
      series: [
        { bucket: "2026-12-01", revenueCents: 5000, paidOrdersCount: 1 },
        { bucket: "2026-12-02", revenueCents: 10000, paidOrdersCount: 2 },
      ],
    });
    expect(html).toContain("01/12");
    expect(html).toContain("02/12");
    expect(html).toContain("adminStudio.reports.seriesTitle");
    expect(html.match(/<li/gu)?.length).toBe(2);
  });

  it("ReportsAbcTable lista itens com classe, acumulado e Δ, e o seletor de dimensão", () => {
    const abc: AdminReportAbc = {
      dimension: "customer",
      period,
      comparison,
      metrics: {
        totalRevenueCents: { value: 100000, previous: 0, deltaPct: null },
        entitiesCount: { value: 1, previous: 0, deltaPct: null },
      },
      classes: [
        { abcClass: "A", entitiesCount: 1, revenueCents: 100000, sharePct: 100 },
        { abcClass: "B", entitiesCount: 0, revenueCents: 0, sharePct: 0 },
        { abcClass: "C", entitiesCount: 0, revenueCents: 0, sharePct: 0 },
      ],
      items: [
        {
          rank: 1,
          entityId: "user-1",
          name: "Maria Silva",
          email: "maria@juliapontes.test",
          titlePt: null,
          titleIt: null,
          revenueCents: 100000,
          ordersCount: 2,
          sharePct: 100,
          cumulativePct: 100,
          abcClass: "A",
          previousRevenueCents: 50000,
          deltaPct: 100,
        },
      ],
    };
    const html = renderComponent(ReportsAbcTable, {
      locale: "pt",
      data: abc,
      onDimensionChange: () => undefined,
      exportUrl: "/api/admin/reports/export?kind=abc-customer&format=csv&preset=current_month",
    });
    expect(html).toContain("Maria Silva");
    expect(html).toContain("adminStudio.reports.abcClasses.A");
    expect(html).toContain("adminStudio.reports.abcDimension.product");
    expect(html).toContain("01/12/2026 – 28/12/2026");
    expect(html).toContain("export?kind=abc-customer");
  });

  it("CommercialReportsPanel inicia no preset mês atual com status de carregamento", () => {
    const html = renderComponent(CommercialReportsPanel, { locale: "pt" });
    expect(html).toContain("adminStudio.reports.title");
    expect(html).toContain('role="status"');
    expect(html).toContain("adminStudio.reports.presets.currentMonth");
  });

  it("CommercialSubscriptionsPanel renderiza assinaturas com status e paginação", () => {
    const record: AdminSubscriptionRecord = {
      id: "sub-1",
      userId: "user-1",
      userName: "Maria Silva",
      userEmail: "maria@juliapontes.test",
      productId: "prod-1",
      productTitlePt: "Curso de Italiano",
      productTitleIt: "Corso di Italiano",
      status: "ACTIVE",
      priceCents: 19700,
      billingInterval: "MONTHLY",
      currentPeriodStart: "2026-12-01T00:00:00.000Z",
      currentPeriodEnd: "2026-12-31T23:59:59.000Z",
      cancelAtPeriodEnd: false,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    const initial: AdminPagedResult<AdminSubscriptionRecord> = {
      items: [record],
      total: 1,
      page: 1,
      pageSize: 20,
    };
    const html = renderComponent(CommercialSubscriptionsPanel, { locale: "pt", initialPage: initial });
    expect(html).toContain("Maria Silva");
    expect(html).toContain("Curso de Italiano");
    expect(html).toContain("adminStudio.subscriptions.status.ACTIVE");
    expect(html).toContain("adminStudio.subscriptions.table.subscriber");
  });
});

describe("Relatórios comerciais — guardas de estrutura e contrato", () => {
  it("a rota canônica /admin/relatorios renderiza o CommercialReportsPanel (e o orquestrador antigo saiu)", () => {
    const source = readSrc("src/app/[locale]/admin/relatorios/page.tsx");
    expect(source).toContain('currentSection="reports"');
    expect(source).toContain("@/components/admin/commercial/CommercialReportsPanel");
    expect(source).toContain("reports:view_commercial");
    expect(existsSync(join(REPO_ROOT, "src/components/admin/AdminCommercialClient.tsx"))).toBe(false);
  });

  it("a página /admin/comercial/assinaturas pré-carrega a primeira página de assinaturas", () => {
    const source = readSrc("src/app/[locale]/admin/comercial/assinaturas/page.tsx");
    expect(source).toContain("listSubscriptions");
    expect(source).toContain("initialPage=");
  });

  it("CommercialReportsPanel consome todos os endpoints da parte 1 e o export CSV", () => {
    const source = readSrc("src/components/admin/commercial/CommercialReportsPanel.tsx");
    expect(source).toContain("buildReportRequestUrls");
    expect(source).toContain("buildReportExportUrl");
    expect(source).toContain("adminApiFetch");
    const helper = readSrc("src/components/admin/commercial/reports/report-ui.ts");
    expect(helper).toContain("/api/admin/reports/overview");
    expect(helper).toContain("/api/admin/reports/sales");
    expect(helper).toContain("/api/admin/reports/subscriptions");
    expect(helper).toContain("/api/admin/reports/abc");
    expect(helper).toContain("/api/admin/reports/export");
  });

  it("os novos painéis existem e respeitam o orçamento de 800 linhas", () => {
    const files = [
      "CommercialReportsPanel.tsx",
      "CommercialSubscriptionsPanel.tsx",
      "reports/ReportsPeriodBar.tsx",
      "reports/ReportsKpiCards.tsx",
      "reports/ReportsRevenueChart.tsx",
      "reports/ReportsSalesTable.tsx",
      "reports/ReportsAbcTable.tsx",
      "reports/ReportsSubscriptionsSummary.tsx",
    ];
    for (const file of files) {
      const abs = join(COMMERCIAL_DIR, file);
      expect(existsSync(abs), `${file} deve existir`).toBe(true);
      const lines = readFileSync(abs, "utf8").split("\n").length;
      expect(lines, `${file} passou de 800 linhas`).toBeLessThanOrEqual(800);
    }
  });

  it("ReportsSalesTable/ReportsSubscriptionsSummary renderizam os dados de vendas e assinaturas", () => {
    const period = {
      from: "2026-12-01T00:00:00.000Z",
      to: "2026-12-28T23:59:59.999Z",
      labelKey: "adminStudio.reports.period.currentMonth",
    };
    const comparison = {
      from: "2026-11-01T00:00:00.000Z",
      to: "2026-11-28T23:59:59.999Z",
      labelKey: "adminStudio.reports.period.previousMonth",
    };
    const sales: AdminReportSales = {
      period,
      comparison,
      metrics: {
        productRevenueCents: { value: 19700, previous: 0, deltaPct: null },
        unitsSold: { value: 1, previous: 0, deltaPct: null },
      },
      products: [
        {
          productId: "prod-1",
          titlePt: "Curso de Italiano",
          titleIt: "Corso di Italiano",
          revenueCents: 19700,
          unitsSold: 1,
          ordersCount: 1,
          sharePct: 100,
          previousRevenueCents: 0,
          deltaPct: null,
        },
      ],
    };
    const subs: AdminReportSubscriptions = {
      period,
      comparison,
      metrics: {
        mrrCents: { value: 19700, previous: 0, deltaPct: null },
        arrCents: { value: 236400, previous: 0, deltaPct: null },
        activeSubscriptionsCount: { value: 1, previous: 0, deltaPct: null },
        trialingSubscriptionsCount: { value: 0, previous: 0, deltaPct: null },
        pastDueSubscriptionsCount: { value: 0, previous: 0, deltaPct: null },
        cancelAtPeriodEndCount: { value: 0, previous: 0, deltaPct: null },
        newSubscriptionsCount: { value: 1, previous: 0, deltaPct: null },
        canceledSubscriptionsCount: { value: 0, previous: 0, deltaPct: null },
        churnRatePct: { value: 0, previous: 0, deltaPct: null },
        canceledMrrCents: { value: 0, previous: 0, deltaPct: null },
        revenueChurnRatePct: { value: 0, previous: 0, deltaPct: null },
      },
      cohorts: [{ month: "2026-12", total: 1, active: 1, retentionPct: 100 }],
    };
    const salesHtml = renderComponent(ReportsSalesTable, {
      locale: "pt",
      products: sales.products,
      exportUrl: "/api/admin/reports/export?kind=sales&format=csv&preset=current_month",
    });
    expect(salesHtml).toContain("Curso de Italiano");
    expect(salesHtml).toContain("100");
    expect(salesHtml).toContain("export?kind=sales");

    const subsHtml = renderComponent(ReportsSubscriptionsSummary, {
      locale: "pt",
      data: subs,
      exportUrl: "/api/admin/reports/export?kind=subscriptions&format=csv&preset=current_month",
    });
    expect(subsHtml).toContain("adminStudio.reports.metrics.mrrCents");
    expect(subsHtml).toContain("2026-12");
    expect(subsHtml).toContain("100");
    expect(subsHtml).toContain("export?kind=subscriptions");
  });
});
