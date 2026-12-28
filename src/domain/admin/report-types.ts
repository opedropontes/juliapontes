import type { AbcClass, AbcClassSummary } from "./abc-curve";
import type { ReportGranularity } from "./report-period";
import type { ReportMetricValue } from "./report-metrics";

/**
 * Tipos de domínio dos relatórios comerciais (ADR-0015): linhas brutas agregadas pelo
 * repositório (`PgAdminReportsRepository`) e as respostas imutáveis consumidas pela API/UI.
 */

/** Dimensão da Curva ABC (`customer` = clientes; `product` = produtos). */
export type ReportAbcDimension = "customer" | "product";

/** Intervalo fechado UTC usado nas agregações SQL (`>= from AND <= to`). */
export interface ReportRange {
  readonly from: Date;
  readonly to: Date;
}

/** Rótulo e limites do período serializados na resposta (datas ISO 8601 UTC). */
export interface ReportPeriodRangeView {
  readonly from: string;
  readonly to: string;
  readonly labelKey: string;
}

// ============================================================================
// Linhas brutas agregadas pelo repositório
// ============================================================================

/** R1/R4 — totais de pedidos de um intervalo (pedidos pagos por `paid_at`; criados por `created_at`). */
export interface ReportSalesTotals {
  readonly grossRevenueCents: number;
  readonly discountsCents: number;
  readonly paidOrdersCount: number;
  readonly refundsCents: number;
  readonly chargebacksCents: number;
  readonly createdOrdersCount: number;
  readonly paidCreatedOrdersCount: number;
  readonly failedOrdersCount: number;
  readonly pendingOrdersCount: number;
  readonly abandonedPendingCount: number;
}

/** R6 — ponto da série temporal (bucket = início do período em UTC, `YYYY-MM-DD`). */
export interface ReportSeriesPoint {
  readonly bucket: string;
  readonly revenueCents: number;
  readonly paidOrdersCount: number;
}

/** R2 — receita por produto em um intervalo (itens de pedidos PAID: `unit_price_cents × quantity`). */
export interface ReportProductSalesRow {
  readonly productId: string;
  readonly titlePt: string | null;
  readonly titleIt: string | null;
  readonly revenueCents: number;
  readonly unitsSold: number;
  readonly ordersCount: number;
}

/** R7/R8 — snapshot de assinaturas de um intervalo. */
export interface ReportSubscriptionsSnapshot {
  readonly activeCount: number;
  readonly mrrCents: number;
  readonly trialingCount: number;
  readonly pastDueCount: number;
  readonly cancelAtPeriodEndCount: number;
  readonly newCount: number;
  readonly canceledCount: number;
  readonly canceledMrrCents: number;
  readonly activeAtStartCount: number;
  readonly mrrAtStartCents: number;
}

/** Retenção por coorte (mês de criação da assinatura → total × ainda ativas). */
export interface ReportSubscriptionCohortRow {
  readonly month: string;
  readonly total: number;
  readonly active: number;
}

/** R10/R11 — receita por entidade (cliente ou produto) em um intervalo. */
export interface ReportAbcEntityRow {
  readonly entityId: string;
  readonly revenueCents: number;
  readonly ordersCount: number;
  readonly name: string | null;
  readonly email: string | null;
  readonly titlePt: string | null;
  readonly titleIt: string | null;
}

/** R5 — totais de cupons/campanhas de um intervalo. */
export interface ReportCouponTotals {
  readonly ordersWithCouponCount: number;
  readonly couponDiscountCents: number;
  readonly couponRevenueCents: number;
  readonly totalPaidRevenueCents: number;
}

/** R5 — desempenho por cupom em um intervalo. */
export interface ReportCouponRow {
  readonly couponId: string;
  readonly code: string;
  readonly ordersCount: number;
  readonly discountCents: number;
  readonly revenueCents: number;
}

/** R5 — desempenho por campanha em um intervalo. */
export interface ReportCampaignRow {
  readonly campaignId: string;
  readonly name: string;
  readonly ordersCount: number;
  readonly discountCents: number;
  readonly revenueCents: number;
}

/** R5 — bloco completo de cupons/campanhas de um intervalo. */
export interface ReportCouponPerformance {
  readonly totals: ReportCouponTotals;
  readonly coupons: readonly ReportCouponRow[];
  readonly campaigns: readonly ReportCampaignRow[];
}

// ============================================================================
// Respostas da API (imutáveis)
// ============================================================================

/** Ponto da série temporal na resposta HTTP. */
export interface AdminReportSeriesPoint {
  readonly bucket: string;
  readonly revenueCents: number;
  readonly paidOrdersCount: number;
}

/** Envelope comum: período atual, comparação e granularidade da série. */
export interface AdminReportEnvelope {
  readonly period: ReportPeriodRangeView;
  readonly comparison: ReportPeriodRangeView;
  readonly granularity: ReportGranularity;
}

/**
 * `GET /api/admin/reports/overview` — R1 (resumo de vendas) + R4 (conversão do checkout) +
 * R6 (série temporal).
 */
export interface AdminReportOverview extends AdminReportEnvelope {
  readonly metrics: {
    readonly grossRevenueCents: ReportMetricValue;
    readonly netRevenueCents: ReportMetricValue;
    readonly paidOrdersCount: ReportMetricValue;
    readonly averageTicketCents: ReportMetricValue;
    readonly discountsCents: ReportMetricValue;
    readonly refundsCents: ReportMetricValue;
    readonly chargebacksCents: ReportMetricValue;
    readonly createdOrdersCount: ReportMetricValue;
    readonly paidCreatedOrdersCount: ReportMetricValue;
    readonly conversionRatePct: ReportMetricValue;
    readonly failedOrdersCount: ReportMetricValue;
    readonly pendingOrdersCount: ReportMetricValue;
    readonly abandonedPendingCount: ReportMetricValue;
  };
  readonly series: readonly AdminReportSeriesPoint[];
}

/** Linha de receita por produto (`GET /api/admin/reports/sales` — R2). */
export interface AdminReportSalesProductRow {
  readonly productId: string;
  readonly titlePt: string | null;
  readonly titleIt: string | null;
  readonly revenueCents: number;
  readonly unitsSold: number;
  readonly ordersCount: number;
  readonly sharePct: number;
  readonly previousRevenueCents: number;
  readonly deltaPct: number | null;
}

/** `GET /api/admin/reports/sales` — R2 (receita por produto, união atual ∪ comparação). */
export interface AdminReportSales {
  readonly period: ReportPeriodRangeView;
  readonly comparison: ReportPeriodRangeView;
  readonly metrics: {
    readonly productRevenueCents: ReportMetricValue;
    readonly unitsSold: ReportMetricValue;
  };
  readonly products: readonly AdminReportSalesProductRow[];
}

/** Coorte de retenção na resposta HTTP. */
export interface AdminReportSubscriptionCohort {
  readonly month: string;
  readonly total: number;
  readonly active: number;
  readonly retentionPct: number;
}

/** `GET /api/admin/reports/subscriptions` — R7 (MRR/ARR/base/novas/canceladas) + R8 (churn/coortes). */
export interface AdminReportSubscriptions {
  readonly period: ReportPeriodRangeView;
  readonly comparison: ReportPeriodRangeView;
  readonly metrics: {
    readonly mrrCents: ReportMetricValue;
    readonly arrCents: ReportMetricValue;
    readonly activeSubscriptionsCount: ReportMetricValue;
    readonly trialingSubscriptionsCount: ReportMetricValue;
    readonly pastDueSubscriptionsCount: ReportMetricValue;
    readonly cancelAtPeriodEndCount: ReportMetricValue;
    readonly newSubscriptionsCount: ReportMetricValue;
    readonly canceledSubscriptionsCount: ReportMetricValue;
    readonly churnRatePct: ReportMetricValue;
    readonly canceledMrrCents: ReportMetricValue;
    readonly revenueChurnRatePct: ReportMetricValue;
  };
  readonly cohorts: readonly AdminReportSubscriptionCohort[];
}

/** Item classificado da Curva ABC na resposta HTTP. */
export interface AdminReportAbcItem {
  readonly rank: number;
  readonly entityId: string;
  readonly name: string;
  readonly email: string | null;
  readonly titlePt: string | null;
  readonly titleIt: string | null;
  readonly revenueCents: number;
  readonly ordersCount: number;
  readonly sharePct: number;
  readonly cumulativePct: number;
  readonly abcClass: AbcClass;
  readonly previousRevenueCents: number;
  readonly deltaPct: number | null;
}

/** `GET /api/admin/reports/abc` — R10 (clientes) / R11 (produtos). */
export interface AdminReportAbc {
  readonly dimension: ReportAbcDimension;
  readonly period: ReportPeriodRangeView;
  readonly comparison: ReportPeriodRangeView;
  readonly metrics: {
    readonly totalRevenueCents: ReportMetricValue;
    readonly entitiesCount: ReportMetricValue;
  };
  readonly classes: readonly AbcClassSummary[];
  readonly items: readonly AdminReportAbcItem[];
}

/** Linha de cupom na resposta HTTP (`GET /api/admin/reports/coupons` — R5). */
export interface AdminReportCouponRow {
  readonly couponId: string;
  readonly code: string;
  readonly ordersCount: number;
  readonly discountCents: number;
  readonly revenueCents: number;
  readonly averageTicketCents: number;
  readonly previousRevenueCents: number;
  readonly deltaPct: number | null;
}

/** Linha de campanha na resposta HTTP (`GET /api/admin/reports/coupons` — R5). */
export interface AdminReportCampaignRow {
  readonly campaignId: string;
  readonly name: string;
  readonly ordersCount: number;
  readonly discountCents: number;
  readonly revenueCents: number;
  readonly averageTicketCents: number;
  readonly previousRevenueCents: number;
  readonly deltaPct: number | null;
}

/** `GET /api/admin/reports/coupons` — R5 (cupons/campanhas). */
export interface AdminReportCoupons {
  readonly period: ReportPeriodRangeView;
  readonly comparison: ReportPeriodRangeView;
  readonly metrics: {
    readonly couponOrdersCount: ReportMetricValue;
    readonly couponDiscountCents: ReportMetricValue;
    readonly couponRevenueCents: ReportMetricValue;
    readonly couponRevenueSharePct: ReportMetricValue;
  };
  readonly coupons: readonly AdminReportCouponRow[];
  readonly campaigns: readonly AdminReportCampaignRow[];
}

/** Resultado do export CSV (`filename` seguro ASCII + conteúdo `text/csv; charset=utf-8`). */
export interface AdminReportCsv {
  readonly filename: string;
  readonly contentType: "text/csv; charset=utf-8";
  readonly csv: string;
}
