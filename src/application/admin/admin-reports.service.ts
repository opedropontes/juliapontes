import type {
  AbcQueryInput,
  ReportExportKind,
  ReportExportQueryInput,
  ReportPeriodContractInput,
  ReportQueryInput,
} from "@/application/contracts/admin-reports.contracts";
import { buildAbcCurve } from "@/domain/admin/abc-curve";
import { toCsv, type ReportCsvColumn } from "@/domain/admin/report-csv";
import {
  averageCents,
  buildMetricValue,
  computeDeltaPct,
  pctOf,
} from "@/domain/admin/report-metrics";
import {
  resolveReportPeriods,
  type ReportGranularity,
  type ReportPeriodInput,
  type ReportPeriodRange,
} from "@/domain/admin/report-period";
import type {
  AdminReportAbc,
  AdminReportAbcItem,
  AdminReportCampaignRow,
  AdminReportCoupons,
  AdminReportCouponRow,
  AdminReportCsv,
  AdminReportOverview,
  AdminReportSales,
  AdminReportSalesProductRow,
  AdminReportSubscriptions,
  ReportAbcDimension,
  ReportAbcEntityRow,
  ReportCouponPerformance,
  ReportPeriodRangeView,
  ReportProductSalesRow,
  ReportRange,
  ReportSalesTotals,
  ReportSubscriptionsSnapshot,
} from "@/domain/admin/report-types";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AdminReportsRepositoryPort } from "@/domain/ports/admin-reports.ports";
import type { ClockPort } from "@/domain/ports/health-check.port";
import { ok, type AppError, type Result } from "@/domain/shared/result";

export interface AdminReportsServiceDeps {
  readonly repo: AdminReportsRepositoryPort;
  readonly clock: ClockPort;
}

interface ResolvedReportQuery {
  readonly period: ReportPeriodRangeView;
  readonly comparison: ReportPeriodRangeView;
  readonly currentRange: ReportRange;
  readonly comparisonRange: ReportRange;
  readonly granularity: ReportGranularity;
}

interface SubscriptionMetricCsvRow {
  readonly metric: string;
  readonly value: number;
  readonly previous: number;
  readonly deltaPct: number | null;
}

const SUBSCRIPTION_METRIC_ORDER: readonly (keyof AdminReportSubscriptions["metrics"])[] =
  Object.freeze([
    "mrrCents",
    "arrCents",
    "activeSubscriptionsCount",
    "trialingSubscriptionsCount",
    "pastDueSubscriptionsCount",
    "cancelAtPeriodEndCount",
    "newSubscriptionsCount",
    "canceledSubscriptionsCount",
    "churnRatePct",
    "canceledMrrCents",
    "revenueChurnRatePct",
  ]);

const SUBSCRIPTION_METRIC_CSV_NAMES: Readonly<
  Record<keyof AdminReportSubscriptions["metrics"], string>
> = Object.freeze({
  mrrCents: "mrr_cents",
  arrCents: "arr_cents",
  activeSubscriptionsCount: "active_subscriptions_count",
  trialingSubscriptionsCount: "trialing_subscriptions_count",
  pastDueSubscriptionsCount: "past_due_subscriptions_count",
  cancelAtPeriodEndCount: "cancel_at_period_end_count",
  newSubscriptionsCount: "new_subscriptions_count",
  canceledSubscriptionsCount: "canceled_subscriptions_count",
  churnRatePct: "churn_rate_pct",
  canceledMrrCents: "canceled_mrr_cents",
  revenueChurnRatePct: "revenue_churn_rate_pct",
});

const OVERVIEW_CSV_COLUMNS: readonly ReportCsvColumn<AdminReportOverview["series"][number]>[] = [
  { header: "bucket", value: (row) => row.bucket },
  { header: "revenue_cents", value: (row) => row.revenueCents },
  { header: "paid_orders_count", value: (row) => row.paidOrdersCount },
];

const SALES_CSV_COLUMNS: readonly ReportCsvColumn<AdminReportSalesProductRow>[] = [
  { header: "product_id", value: (row) => row.productId },
  { header: "title_pt", value: (row) => row.titlePt },
  { header: "title_it", value: (row) => row.titleIt },
  { header: "revenue_cents", value: (row) => row.revenueCents },
  { header: "units_sold", value: (row) => row.unitsSold },
  { header: "orders_count", value: (row) => row.ordersCount },
  { header: "share_pct", value: (row) => row.sharePct },
  { header: "previous_revenue_cents", value: (row) => row.previousRevenueCents },
  { header: "delta_pct", value: (row) => row.deltaPct },
];

const SUBSCRIPTION_METRICS_CSV_COLUMNS: readonly ReportCsvColumn<SubscriptionMetricCsvRow>[] = [
  { header: "metric", value: (row) => row.metric },
  { header: "value", value: (row) => row.value },
  { header: "previous", value: (row) => row.previous },
  { header: "delta_pct", value: (row) => row.deltaPct },
];

const COHORTS_CSV_COLUMNS: readonly ReportCsvColumn<AdminReportSubscriptions["cohorts"][number]>[] = [
  { header: "month", value: (row) => row.month },
  { header: "total", value: (row) => row.total },
  { header: "active", value: (row) => row.active },
  { header: "retention_pct", value: (row) => row.retentionPct },
];

const ABC_CUSTOMER_CSV_COLUMNS: readonly ReportCsvColumn<AdminReportAbcItem>[] = [
  { header: "rank", value: (row) => row.rank },
  { header: "user_id", value: (row) => row.entityId },
  { header: "name", value: (row) => row.name },
  { header: "email", value: (row) => row.email },
  { header: "revenue_cents", value: (row) => row.revenueCents },
  { header: "orders_count", value: (row) => row.ordersCount },
  { header: "share_pct", value: (row) => row.sharePct },
  { header: "cumulative_pct", value: (row) => row.cumulativePct },
  { header: "abc_class", value: (row) => row.abcClass },
  { header: "previous_revenue_cents", value: (row) => row.previousRevenueCents },
  { header: "delta_pct", value: (row) => row.deltaPct },
];

const ABC_PRODUCT_CSV_COLUMNS: readonly ReportCsvColumn<AdminReportAbcItem>[] = [
  { header: "rank", value: (row) => row.rank },
  { header: "product_id", value: (row) => row.entityId },
  { header: "title_pt", value: (row) => row.titlePt },
  { header: "title_it", value: (row) => row.titleIt },
  { header: "revenue_cents", value: (row) => row.revenueCents },
  { header: "orders_count", value: (row) => row.ordersCount },
  { header: "share_pct", value: (row) => row.sharePct },
  { header: "cumulative_pct", value: (row) => row.cumulativePct },
  { header: "abc_class", value: (row) => row.abcClass },
  { header: "previous_revenue_cents", value: (row) => row.previousRevenueCents },
  { header: "delta_pct", value: (row) => row.deltaPct },
];

const COUPONS_CSV_COLUMNS: readonly ReportCsvColumn<AdminReportCouponRow>[] = [
  { header: "coupon_id", value: (row) => row.couponId },
  { header: "code", value: (row) => row.code },
  { header: "orders_count", value: (row) => row.ordersCount },
  { header: "discount_cents", value: (row) => row.discountCents },
  { header: "revenue_cents", value: (row) => row.revenueCents },
  { header: "average_ticket_cents", value: (row) => row.averageTicketCents },
  { header: "previous_revenue_cents", value: (row) => row.previousRevenueCents },
  { header: "delta_pct", value: (row) => row.deltaPct },
];

function toPeriodInput(period: ReportPeriodContractInput): ReportPeriodInput {
  return period.preset === "custom"
    ? { preset: "custom", from: new Date(period.from), to: new Date(period.to) }
    : period;
}

function rangeView(range: ReportPeriodRange): ReportPeriodRangeView {
  return Object.freeze({
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    labelKey: range.labelKey,
  });
}

function resolveReportQuery(
  periodContract: ReportPeriodContractInput,
  granularityOverride: ReportGranularity | undefined,
  now: Date,
): ResolvedReportQuery {
  const resolution = resolveReportPeriods(toPeriodInput(periodContract), now);
  return {
    period: rangeView(resolution.current),
    comparison: rangeView(resolution.comparison),
    currentRange: { from: resolution.current.from, to: resolution.current.to },
    comparisonRange: { from: resolution.comparison.from, to: resolution.comparison.to },
    granularity: granularityOverride ?? resolution.granularity,
  };
}

function compactDate(date: Date): string {
  return date.toISOString().slice(0, 10).replaceAll("-", "");
}

function netRevenue(total: ReportSalesTotals): number {
  return total.grossRevenueCents - total.refundsCents - total.chargebacksCents;
}

function sumRevenue(rows: readonly { readonly revenueCents: number }[]): number {
  return rows.reduce((sum, row) => sum + Math.max(0, row.revenueCents), 0);
}

/**
 * Casos de uso dos relatórios comerciais do Estúdio Administrativo (item 11 do PO — ADR-0015).
 * Toda operação exige `reports:view_commercial` (somente `ADMIN` com 2FA verificado na sessão);
 * os agregados vêm do `AdminReportsRepositoryPort` e as comparações (`value × previous × Δ%`)
 * são calculadas aqui com as funções puras de `src/domain/admin/`.
 */
export class AdminReportsService {
  constructor(private readonly deps: AdminReportsServiceDeps) {}

  private authorize(
    actor: AuthenticatedActor | null,
  ): Result<AuthenticatedActor, AppError> {
    return assertPermission(actor, "reports:view_commercial");
  }

  private resolveNow(
    periodContract: ReportPeriodContractInput,
    granularityOverride: ReportGranularity | undefined,
  ): ResolvedReportQuery {
    return resolveReportQuery(periodContract, granularityOverride, this.deps.clock.now());
  }

  // ==========================================================================
  // Blocos de relatório (reutilizados pela API e pelo export CSV)
  // ==========================================================================

  private async buildOverview(
    resolved: ResolvedReportQuery,
    now: Date,
  ): Promise<AdminReportOverview> {
    const [current, previous, series] = await Promise.all([
      this.deps.repo.getSalesTotals(resolved.currentRange, now),
      this.deps.repo.getSalesTotals(resolved.comparisonRange, now),
      this.deps.repo.getRevenueSeries(resolved.currentRange, resolved.granularity),
    ]);

    return Object.freeze({
      period: resolved.period,
      comparison: resolved.comparison,
      granularity: resolved.granularity,
      metrics: Object.freeze({
        grossRevenueCents: buildMetricValue(current.grossRevenueCents, previous.grossRevenueCents),
        netRevenueCents: buildMetricValue(netRevenue(current), netRevenue(previous)),
        paidOrdersCount: buildMetricValue(current.paidOrdersCount, previous.paidOrdersCount),
        averageTicketCents: buildMetricValue(
          averageCents(current.grossRevenueCents, current.paidOrdersCount),
          averageCents(previous.grossRevenueCents, previous.paidOrdersCount),
        ),
        discountsCents: buildMetricValue(current.discountsCents, previous.discountsCents),
        refundsCents: buildMetricValue(current.refundsCents, previous.refundsCents),
        chargebacksCents: buildMetricValue(current.chargebacksCents, previous.chargebacksCents),
        createdOrdersCount: buildMetricValue(current.createdOrdersCount, previous.createdOrdersCount),
        paidCreatedOrdersCount: buildMetricValue(
          current.paidCreatedOrdersCount,
          previous.paidCreatedOrdersCount,
        ),
        conversionRatePct: buildMetricValue(
          pctOf(current.paidCreatedOrdersCount, current.createdOrdersCount),
          pctOf(previous.paidCreatedOrdersCount, previous.createdOrdersCount),
        ),
        failedOrdersCount: buildMetricValue(current.failedOrdersCount, previous.failedOrdersCount),
        pendingOrdersCount: buildMetricValue(current.pendingOrdersCount, previous.pendingOrdersCount),
        abandonedPendingCount: buildMetricValue(
          current.abandonedPendingCount,
          previous.abandonedPendingCount,
        ),
      }),
      series: Object.freeze(series.map((point) => Object.freeze({ ...point }))),
    });
  }

  private async buildSales(resolved: ResolvedReportQuery): Promise<AdminReportSales> {
    const [currentRows, previousRows] = await Promise.all([
      this.deps.repo.getSalesByProduct(resolved.currentRange),
      this.deps.repo.getSalesByProduct(resolved.comparisonRange),
    ]);
    const currentById = new Map(currentRows.map((row) => [row.productId, row] as const));
    const previousById = new Map(previousRows.map((row) => [row.productId, row] as const));
    const totalCurrent = sumRevenue(currentRows);
    const totalPrevious = sumRevenue(previousRows);

    const products = [...new Set([...currentById.keys(), ...previousById.keys()])].map(
      (productId): AdminReportSalesProductRow => {
        const current: ReportProductSalesRow | undefined = currentById.get(productId);
        const previous: ReportProductSalesRow | undefined = previousById.get(productId);
        const revenueCents = current?.revenueCents ?? 0;
        const previousRevenueCents = previous?.revenueCents ?? 0;
        return Object.freeze({
          productId,
          titlePt: current?.titlePt ?? previous?.titlePt ?? null,
          titleIt: current?.titleIt ?? previous?.titleIt ?? null,
          revenueCents,
          unitsSold: current?.unitsSold ?? 0,
          ordersCount: current?.ordersCount ?? 0,
          sharePct: pctOf(revenueCents, totalCurrent),
          previousRevenueCents,
          deltaPct: computeDeltaPct(revenueCents, previousRevenueCents),
        });
      },
    );
    products.sort(
      (a, b) =>
        b.revenueCents - a.revenueCents ||
        b.previousRevenueCents - a.previousRevenueCents ||
        a.productId.localeCompare(b.productId),
    );

    return Object.freeze({
      period: resolved.period,
      comparison: resolved.comparison,
      metrics: Object.freeze({
        productRevenueCents: buildMetricValue(totalCurrent, totalPrevious),
        unitsSold: buildMetricValue(
          currentRows.reduce((sum, row) => sum + row.unitsSold, 0),
          previousRows.reduce((sum, row) => sum + row.unitsSold, 0),
        ),
      }),
      products: Object.freeze(products),
    });
  }

  private async buildSubscriptions(
    resolved: ResolvedReportQuery,
  ): Promise<AdminReportSubscriptions> {
    const [current, previous, cohorts] = await Promise.all([
      this.deps.repo.getSubscriptionsSnapshot(resolved.currentRange),
      this.deps.repo.getSubscriptionsSnapshot(resolved.comparisonRange),
      this.deps.repo.getSubscriptionCohorts(),
    ]);
    const churn = (snapshot: ReportSubscriptionsSnapshot): number =>
      pctOf(snapshot.canceledCount, snapshot.activeAtStartCount);
    const revenueChurn = (snapshot: ReportSubscriptionsSnapshot): number =>
      pctOf(snapshot.canceledMrrCents, snapshot.mrrAtStartCents);

    return Object.freeze({
      period: resolved.period,
      comparison: resolved.comparison,
      metrics: Object.freeze({
        mrrCents: buildMetricValue(current.mrrCents, previous.mrrCents),
        arrCents: buildMetricValue(current.mrrCents * 12, previous.mrrCents * 12),
        activeSubscriptionsCount: buildMetricValue(current.activeCount, previous.activeCount),
        trialingSubscriptionsCount: buildMetricValue(current.trialingCount, previous.trialingCount),
        pastDueSubscriptionsCount: buildMetricValue(current.pastDueCount, previous.pastDueCount),
        cancelAtPeriodEndCount: buildMetricValue(
          current.cancelAtPeriodEndCount,
          previous.cancelAtPeriodEndCount,
        ),
        newSubscriptionsCount: buildMetricValue(current.newCount, previous.newCount),
        canceledSubscriptionsCount: buildMetricValue(current.canceledCount, previous.canceledCount),
        churnRatePct: buildMetricValue(churn(current), churn(previous)),
        canceledMrrCents: buildMetricValue(current.canceledMrrCents, previous.canceledMrrCents),
        revenueChurnRatePct: buildMetricValue(revenueChurn(current), revenueChurn(previous)),
      }),
      cohorts: Object.freeze(
        cohorts.map((cohort) =>
          Object.freeze({
            month: cohort.month,
            total: cohort.total,
            active: cohort.active,
            retentionPct: pctOf(cohort.active, cohort.total),
          }),
        ),
      ),
    });
  }

  private async buildAbc(
    dimension: ReportAbcDimension,
    resolved: ResolvedReportQuery,
  ): Promise<AdminReportAbc> {
    const [currentRows, previousRows] = await Promise.all([
      this.deps.repo.getAbcEntities(dimension, resolved.currentRange),
      this.deps.repo.getAbcEntities(dimension, resolved.comparisonRange),
    ]);
    const curve = buildAbcCurve(
      currentRows.map((row) => ({
        id: row.entityId,
        revenueCents: row.revenueCents,
        ordersCount: row.ordersCount,
      })),
    );
    const currentById = new Map(currentRows.map((row) => [row.entityId, row] as const));
    const previousById = new Map(previousRows.map((row) => [row.entityId, row.revenueCents] as const));
    const previousTotal = sumRevenue(previousRows);
    const previousEntities = previousRows.filter((row) => row.revenueCents > 0).length;

    const items = curve.items.map((item): AdminReportAbcItem => {
      const row: ReportAbcEntityRow | undefined = currentById.get(item.id);
      const previousRevenueCents = previousById.get(item.id) ?? 0;
      const isCustomer = dimension === "customer";
      const name = isCustomer
        ? (row?.name ?? row?.email ?? item.id)
        : (row?.titlePt ?? row?.titleIt ?? row?.name ?? item.id);
      return Object.freeze({
        rank: item.rank,
        entityId: item.id,
        name,
        email: isCustomer ? (row?.email ?? null) : null,
        titlePt: isCustomer ? null : (row?.titlePt ?? null),
        titleIt: isCustomer ? null : (row?.titleIt ?? null),
        revenueCents: item.revenueCents,
        ordersCount: item.ordersCount,
        sharePct: item.sharePct,
        cumulativePct: item.cumulativePct,
        abcClass: item.abcClass,
        previousRevenueCents,
        deltaPct: computeDeltaPct(item.revenueCents, previousRevenueCents),
      });
    });

    return Object.freeze({
      dimension,
      period: resolved.period,
      comparison: resolved.comparison,
      metrics: Object.freeze({
        totalRevenueCents: buildMetricValue(curve.totalRevenueCents, previousTotal),
        entitiesCount: buildMetricValue(curve.items.length, previousEntities),
      }),
      classes: curve.classes,
      items: Object.freeze(items),
    });
  }

  private async buildCoupons(resolved: ResolvedReportQuery): Promise<AdminReportCoupons> {
    const [current, previous] = await Promise.all([
      this.deps.repo.getCouponPerformance(resolved.currentRange),
      this.deps.repo.getCouponPerformance(resolved.comparisonRange),
    ]);

    const currentCoupons = new Map(current.coupons.map((row) => [row.couponId, row] as const));
    const previousCoupons = new Map(previous.coupons.map((row) => [row.couponId, row] as const));
    const coupons = [...new Set([...currentCoupons.keys(), ...previousCoupons.keys()])].map(
      (couponId): AdminReportCouponRow => {
        const cur = currentCoupons.get(couponId);
        const prev = previousCoupons.get(couponId);
        const revenueCents = cur?.revenueCents ?? 0;
        const previousRevenueCents = prev?.revenueCents ?? 0;
        const ordersCount = cur?.ordersCount ?? 0;
        return Object.freeze({
          couponId,
          code: cur?.code ?? prev?.code ?? couponId,
          ordersCount,
          discountCents: cur?.discountCents ?? 0,
          revenueCents,
          averageTicketCents: averageCents(revenueCents, ordersCount),
          previousRevenueCents,
          deltaPct: computeDeltaPct(revenueCents, previousRevenueCents),
        });
      },
    );
    coupons.sort(
      (a, b) =>
        b.revenueCents - a.revenueCents ||
        b.previousRevenueCents - a.previousRevenueCents ||
        a.code.localeCompare(b.code),
    );

    const currentCampaigns = new Map(current.campaigns.map((row) => [row.campaignId, row] as const));
    const previousCampaigns = new Map(previous.campaigns.map((row) => [row.campaignId, row] as const));
    const campaigns = [...new Set([...currentCampaigns.keys(), ...previousCampaigns.keys()])].map(
      (campaignId): AdminReportCampaignRow => {
        const cur = currentCampaigns.get(campaignId);
        const prev = previousCampaigns.get(campaignId);
        const revenueCents = cur?.revenueCents ?? 0;
        const previousRevenueCents = prev?.revenueCents ?? 0;
        const ordersCount = cur?.ordersCount ?? 0;
        return Object.freeze({
          campaignId,
          name: cur?.name ?? prev?.name ?? campaignId,
          ordersCount,
          discountCents: cur?.discountCents ?? 0,
          revenueCents,
          averageTicketCents: averageCents(revenueCents, ordersCount),
          previousRevenueCents,
          deltaPct: computeDeltaPct(revenueCents, previousRevenueCents),
        });
      },
    );
    campaigns.sort(
      (a, b) =>
        b.revenueCents - a.revenueCents ||
        b.previousRevenueCents - a.previousRevenueCents ||
        a.name.localeCompare(b.name),
    );

    const share = (perf: ReportCouponPerformance): number =>
      pctOf(perf.totals.couponRevenueCents, perf.totals.totalPaidRevenueCents);

    return Object.freeze({
      period: resolved.period,
      comparison: resolved.comparison,
      metrics: Object.freeze({
        couponOrdersCount: buildMetricValue(
          current.totals.ordersWithCouponCount,
          previous.totals.ordersWithCouponCount,
        ),
        couponDiscountCents: buildMetricValue(
          current.totals.couponDiscountCents,
          previous.totals.couponDiscountCents,
        ),
        couponRevenueCents: buildMetricValue(
          current.totals.couponRevenueCents,
          previous.totals.couponRevenueCents,
        ),
        couponRevenueSharePct: buildMetricValue(share(current), share(previous)),
      }),
      coupons: Object.freeze(coupons),
      campaigns: Object.freeze(campaigns),
    });
  }

  // ==========================================================================
  // API pública
  // ==========================================================================

  /**
   * R1 + R4 + R6 — resumo de vendas, conversão do checkout e série temporal com comparação
   * automática contra o período equivalente anterior.
   *
   * @param actor Ator autenticado; exige `reports:view_commercial` (ADMIN + 2FA).
   * @param query Período (padrão `current_month`) e granularidade opcional da série.
   * @returns Resumo com métricas `{ value, previous, deltaPct }` e série de receita.
   * @throws Nunca lança — RBAC/2FA retornam `err`; erros de banco propagam para o wrapper 500.
   * @example
   * const res = await reportsService.getOverview(admin2fa, { period: { preset: "current_month" } });
   * const grossRevenueCents = res.ok ? res.data.metrics.grossRevenueCents.value : 0;
   */
  async getOverview(
    actor: AuthenticatedActor | null,
    query: ReportQueryInput,
  ): Promise<Result<AdminReportOverview, AppError>> {
    const auth = this.authorize(actor);
    if (!auth.ok) return auth;
    const now = this.deps.clock.now();
    const resolved = this.resolveNow(query.period, query.granularity);
    return ok(await this.buildOverview(resolved, now));
  }

  /**
   * R2 — receita por produto no período, unindo o período atual e o de comparação (produtos que
   * zeraram aparecem com receita 0 e Δ −100%).
   *
   * @param actor Ator autenticado; exige `reports:view_commercial` (ADMIN + 2FA).
   * @param query Período do relatório.
   * @returns Linhas por produto com receita, unidades, participação, receita anterior e Δ%.
   * @throws Nunca lança — RBAC/2FA retornam `err`.
   * @example
   * const res = await reportsService.getSalesByProduct(admin2fa, { period: { preset: "previous_month" } });
   */
  async getSalesByProduct(
    actor: AuthenticatedActor | null,
    query: ReportQueryInput,
  ): Promise<Result<AdminReportSales, AppError>> {
    const auth = this.authorize(actor);
    if (!auth.ok) return auth;
    return ok(await this.buildSales(this.resolveNow(query.period, query.granularity)));
  }

  /**
   * R7 + R8 — assinaturas recorrentes: MRR/ARR, base ativa, novas/canceladas, churn de clientes
   * e de receita, cancelamento agendado, inadimplência e retenção por coorte.
   *
   * @param actor Ator autenticado; exige `reports:view_commercial` (ADMIN + 2FA).
   * @param query Período do relatório.
   * @returns Métricas comparadas de assinaturas e coortes de retenção.
   * @throws Nunca lança — RBAC/2FA retornam `err`.
   * @example
   * const res = await reportsService.getSubscriptionsReport(admin2fa, { period: { preset: "last_90_days" } });
   */
  async getSubscriptionsReport(
    actor: AuthenticatedActor | null,
    query: ReportQueryInput,
  ): Promise<Result<AdminReportSubscriptions, AppError>> {
    const auth = this.authorize(actor);
    if (!auth.ok) return auth;
    return ok(await this.buildSubscriptions(this.resolveNow(query.period, query.granularity)));
  }

  /**
   * R10/R11 — Curva ABC de clientes ou produtos (A ≤ 80% / B ≤ 95% / C) com receita do período
   * anterior e Δ% por entidade.
   *
   * @param actor Ator autenticado; exige `reports:view_commercial` (ADMIN + 2FA).
   * @param query Dimensão (`customer` | `product`) e período.
   * @returns Itens classificados e resumo por classe.
   * @throws Nunca lança — RBAC/2FA retornam `err`.
   * @example
   * const res = await reportsService.getAbcCurve(admin2fa, { dimension: "product", period: { preset: "current_month" } });
   */
  async getAbcCurve(
    actor: AuthenticatedActor | null,
    query: AbcQueryInput,
  ): Promise<Result<AdminReportAbc, AppError>> {
    const auth = this.authorize(actor);
    if (!auth.ok) return auth;
    const resolved = this.resolveNow(query.period, undefined);
    return ok(await this.buildAbc(query.dimension, resolved));
  }

  /**
   * R5 — desempenho de cupons e campanhas (pedidos pagos com cupom/campanha, descontos,
   * receita atribuída e participação na receita total).
   *
   * @param actor Ator autenticado; exige `reports:view_commercial` (ADMIN + 2FA).
   * @param query Período do relatório.
   * @returns Métricas de cupons + linhas por cupom e por campanha.
   * @throws Nunca lança — RBAC/2FA retornam `err`.
   * @example
   * const res = await reportsService.getCouponsReport(admin2fa, { period: { preset: "quarter", quarter: 4, year: 2026 } });
   */
  async getCouponsReport(
    actor: AuthenticatedActor | null,
    query: ReportQueryInput,
  ): Promise<Result<AdminReportCoupons, AppError>> {
    const auth = this.authorize(actor);
    if (!auth.ok) return auth;
    return ok(await this.buildCoupons(this.resolveNow(query.period, query.granularity)));
  }

  /**
   * Export CSV (`text/csv; charset=utf-8`) de um relatório, com nome de arquivo ASCII seguro
   * (`relatorio-<kind>-<AAAAMMDD>-<AAAAMMDD>.csv`) e escaping RFC 4180 + anti-fórmula.
   *
   * @param actor Ator autenticado; exige `reports:view_commercial` (ADMIN + 2FA).
   * @param query `kind` do conjunto exportável, período, granularidade e `format: "csv"`.
   * @returns Conteúdo CSV, `contentType` e `filename` prontos para `Content-Disposition`.
   * @throws Nunca lança — RBAC/2FA retornam `err`.
   * @example
   * const res = await reportsService.exportCsv(admin2fa, { kind: "abc-product", format: "csv", period: { preset: "current_month" } });
   */
  async exportCsv(
    actor: AuthenticatedActor | null,
    query: ReportExportQueryInput,
  ): Promise<Result<AdminReportCsv, AppError>> {
    const auth = this.authorize(actor);
    if (!auth.ok) return auth;
    const resolved = this.resolveNow(query.period, query.granularity);
    const csv = await this.buildCsv(query.kind, resolved);
    const filename = `relatorio-${query.kind}-${compactDate(resolved.currentRange.from)}-${compactDate(resolved.currentRange.to)}.csv`;
    return ok(
      Object.freeze({
        filename,
        contentType: "text/csv; charset=utf-8" as const,
        csv,
      }),
    );
  }

  private async buildCsv(
    kind: ReportExportKind,
    resolved: ResolvedReportQuery,
  ): Promise<string> {
    switch (kind) {
      case "overview": {
        const report = await this.buildOverview(resolved, this.deps.clock.now());
        return toCsv(OVERVIEW_CSV_COLUMNS, report.series);
      }
      case "sales": {
        const report = await this.buildSales(resolved);
        return toCsv(SALES_CSV_COLUMNS, report.products);
      }
      case "subscriptions": {
        const report = await this.buildSubscriptions(resolved);
        const rows: SubscriptionMetricCsvRow[] = SUBSCRIPTION_METRIC_ORDER.map((key) => {
          const metric = report.metrics[key];
          return {
            metric: SUBSCRIPTION_METRIC_CSV_NAMES[key],
            value: metric.value,
            previous: metric.previous,
            deltaPct: metric.deltaPct,
          };
        });
        return toCsv(SUBSCRIPTION_METRICS_CSV_COLUMNS, rows);
      }
      case "subscriptions-cohorts": {
        const report = await this.buildSubscriptions(resolved);
        return toCsv(COHORTS_CSV_COLUMNS, report.cohorts);
      }
      case "abc-customer": {
        const report = await this.buildAbc("customer", resolved);
        return toCsv(ABC_CUSTOMER_CSV_COLUMNS, report.items);
      }
      case "abc-product": {
        const report = await this.buildAbc("product", resolved);
        return toCsv(ABC_PRODUCT_CSV_COLUMNS, report.items);
      }
      case "coupons": {
        const report = await this.buildCoupons(resolved);
        return toCsv(COUPONS_CSV_COLUMNS, report.coupons);
      }
    }
  }
}
