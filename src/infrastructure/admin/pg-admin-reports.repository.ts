import { and, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import type { ReportGranularity } from "@/domain/admin/report-period";
import type {
  ReportAbcDimension,
  ReportAbcEntityRow,
  ReportCampaignRow,
  ReportCouponPerformance,
  ReportCouponRow,
  ReportCouponTotals,
  ReportProductSalesRow,
  ReportRange,
  ReportSalesTotals,
  ReportSeriesPoint,
  ReportSubscriptionCohortRow,
  ReportSubscriptionsSnapshot,
} from "@/domain/admin/report-types";
import type { AdminReportsRepositoryPort } from "@/domain/ports/admin-reports.ports";
import { getDb } from "@/infrastructure/db/client";
import {
  coupons,
  offerCampaigns,
  orderItems,
  orders,
  products,
  productTranslations,
  subscriptions,
  users,
} from "@/infrastructure/db/schema";

const ABANDONED_PENDING_MS = 24 * 60 * 60 * 1000;

/**
 * Converte agregados `bigint`/`numeric` do PostgreSQL (que o driver `pg` devolve como string)
 * em número seguro; qualquer valor ausente/inválido vira `0`.
 *
 * @param value Valor bruto da linha SQL.
 * @returns Inteiro (truncado) ou `0`.
 * @throws Nunca lança.
 * @example
 * toInt("272000"); // 272000
 */
function toInt(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

/**
 * Repositório de leitura dos relatórios comerciais (ADR-0015 §1): agregações SQL calculadas
 * sob demanda sobre `orders`, `order_items`, `subscriptions`, `products`, `product_translations`,
 * `users`, `coupons` e `offer_campaigns` — sem tabela de agregados.
 *
 * Todas as datas são comparadas em UTC com intervalo fechado (`>= from AND <= to`) e todos os
 * parâmetros são vinculados (`$n`); apenas os literais de granularidade/mês são fixos de um
 * enum validado.
 */
export class PgAdminReportsRepository implements AdminReportsRepositoryPort {
  constructor(private readonly databaseUrl: string) {}

  private db() {
    return getDb(this.databaseUrl).db;
  }

  /**
   * R1 + R4: totais de pedidos do intervalo. Pedidos pagos/reembolsados/chargebacks são
   * filtrados por `paid_at` (momento do pagamento); criados/pendentes/falhos por `created_at`.
   * Pendente "abandonado" = PENDING criado no intervalo há mais de 24 h em relação a `now`.
   *
   * @param range Intervalo fechado UTC.
   * @param now Instante de referência para o corte de 24 h.
   * @returns Totais em centavos e contagens.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const totals = await repo.getSalesTotals({ from: new Date("2030-03-01"), to: new Date("2030-03-15") }, new Date());
   */
  async getSalesTotals(range: ReportRange, now: Date): Promise<ReportSalesTotals> {
    const paidInRange = sql`${orders.paidAt} >= ${range.from} AND ${orders.paidAt} <= ${range.to}`;
    const createdInRange = sql`${orders.createdAt} >= ${range.from} AND ${orders.createdAt} <= ${range.to}`;
    const abandonedBefore = new Date(now.getTime() - ABANDONED_PENDING_MS);

    const rows = await this.db()
      .select({
        grossRevenueCents: sql<string>`COALESCE(SUM(${orders.totalCents}) FILTER (WHERE ${orders.status} = 'PAID' AND ${paidInRange}), 0)::bigint`,
        discountsCents: sql<string>`COALESCE(SUM(${orders.discountCents}) FILTER (WHERE ${orders.status} = 'PAID' AND ${paidInRange}), 0)::bigint`,
        paidOrdersCount: sql<number>`COUNT(*) FILTER (WHERE ${orders.status} = 'PAID' AND ${paidInRange})::int`,
        refundsCents: sql<string>`COALESCE(SUM(${orders.totalCents}) FILTER (WHERE ${orders.status} = 'REFUNDED' AND ${paidInRange}), 0)::bigint`,
        chargebacksCents: sql<string>`COALESCE(SUM(${orders.totalCents}) FILTER (WHERE ${orders.status} = 'CHARGEBACK' AND ${paidInRange}), 0)::bigint`,
        createdOrdersCount: sql<number>`COUNT(*) FILTER (WHERE ${createdInRange})::int`,
        paidCreatedOrdersCount: sql<number>`COUNT(*) FILTER (WHERE ${orders.status} = 'PAID' AND ${createdInRange})::int`,
        failedOrdersCount: sql<number>`COUNT(*) FILTER (WHERE ${orders.status} = 'FAILED' AND ${createdInRange})::int`,
        pendingOrdersCount: sql<number>`COUNT(*) FILTER (WHERE ${orders.status} = 'PENDING' AND ${createdInRange})::int`,
        abandonedPendingCount: sql<number>`COUNT(*) FILTER (WHERE ${orders.status} = 'PENDING' AND ${createdInRange} AND ${orders.createdAt} <= ${abandonedBefore})::int`,
      })
      .from(orders)
      .where(
        or(
          and(gte(orders.paidAt, range.from), lte(orders.paidAt, range.to)),
          and(gte(orders.createdAt, range.from), lte(orders.createdAt, range.to)),
        ),
      );

    const row = rows[0];
    return Object.freeze({
      grossRevenueCents: toInt(row?.grossRevenueCents),
      discountsCents: toInt(row?.discountsCents),
      paidOrdersCount: toInt(row?.paidOrdersCount),
      refundsCents: toInt(row?.refundsCents),
      chargebacksCents: toInt(row?.chargebacksCents),
      createdOrdersCount: toInt(row?.createdOrdersCount),
      paidCreatedOrdersCount: toInt(row?.paidCreatedOrdersCount),
      failedOrdersCount: toInt(row?.failedOrdersCount),
      pendingOrdersCount: toInt(row?.pendingOrdersCount),
      abandonedPendingCount: toInt(row?.abandonedPendingCount),
    });
  }

  /**
   * R6: série temporal de receita/pedidos PAID agrupada por `date_trunc(granularity, paid_at)`
   * em UTC. A granularidade é um enum validado (`day` | `week` | `month`).
   *
   * @param range Intervalo fechado UTC.
   * @param granularity Bucket temporal.
   * @returns Pontos ordenados pelo início do bucket (`YYYY-MM-DD`).
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const series = await repo.getRevenueSeries({ from, to }, "day");
   */
  async getRevenueSeries(
    range: ReportRange,
    granularity: ReportGranularity,
  ): Promise<readonly ReportSeriesPoint[]> {
    const granularityLiteral = sql.raw(`'${granularity}'`);
    const bucketExpr = sql`date_trunc(${granularityLiteral}, ${orders.paidAt} AT TIME ZONE 'UTC')`;

    const rows = await this.db()
      .select({
        bucket: sql<string>`to_char(${bucketExpr}, 'YYYY-MM-DD')`,
        revenueCents: sql<string>`COALESCE(SUM(${orders.totalCents}), 0)::bigint`,
        paidOrdersCount: sql<number>`COUNT(*)::int`,
      })
      .from(orders)
      .where(
        and(
          eq(orders.status, "PAID"),
          gte(orders.paidAt, range.from),
          lte(orders.paidAt, range.to),
        ),
      )
      .groupBy(bucketExpr)
      .orderBy(bucketExpr);

    return Object.freeze(
      rows.map((row) =>
        Object.freeze({
          bucket: row.bucket,
          revenueCents: toInt(row.revenueCents),
          paidOrdersCount: toInt(row.paidOrdersCount),
        }),
      ),
    );
  }

  /**
   * R2: receita por produto (itens de pedidos PAID por `paid_at`, `unit_price_cents × quantity`)
   * com títulos PT/IT carregados em lote (sem 1+N).
   *
   * @param range Intervalo fechado UTC.
   * @returns Produtos ordenados por receita decrescente (desempate por id).
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const rows = await repo.getSalesByProduct({ from, to });
   */
  async getSalesByProduct(range: ReportRange): Promise<readonly ReportProductSalesRow[]> {
    const rows = await this.db()
      .select({
        productId: orderItems.productId,
        revenueCents: sql<string>`COALESCE(SUM(${orderItems.unitPriceCents} * ${orderItems.quantity}), 0)::bigint`,
        unitsSold: sql<number>`COALESCE(SUM(${orderItems.quantity}), 0)::int`,
        ordersCount: sql<number>`COUNT(DISTINCT ${orderItems.orderId})::int`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(
        and(
          eq(orders.status, "PAID"),
          gte(orders.paidAt, range.from),
          lte(orders.paidAt, range.to),
        ),
      )
      .groupBy(orderItems.productId);

    if (rows.length === 0) return Object.freeze([]);

    const productIds = rows.map((row) => row.productId);
    const translations = await this.db()
      .select({
        productId: productTranslations.productId,
        locale: productTranslations.locale,
        title: productTranslations.title,
      })
      .from(productTranslations)
      .where(inArray(productTranslations.productId, productIds));
    const titles = new Map<string, string>(
      translations.map((tr) => [`${tr.productId}:${tr.locale}`, tr.title] as const),
    );

    return Object.freeze(
      rows
        .map((row) =>
          Object.freeze({
            productId: row.productId,
            titlePt: titles.get(`${row.productId}:pt`) ?? null,
            titleIt: titles.get(`${row.productId}:it`) ?? null,
            revenueCents: toInt(row.revenueCents),
            unitsSold: toInt(row.unitsSold),
            ordersCount: toInt(row.ordersCount),
          }),
        )
        .sort((a, b) => b.revenueCents - a.revenueCents || a.productId.localeCompare(b.productId)),
    );
  }

  /**
   * R7/R8: snapshot de assinaturas do intervalo. Não há histórico de status no schema:
   * a base "ativa em T" é reconstruída por `created_at <= T` e (`status = 'ACTIVE'` ou
   * `CANCELED`/`EXPIRED` com `updated_at > T`), e o cancelamento no período usa
   * `status = 'CANCELED' AND updated_at` no intervalo. MRR normaliza plano `ANNUAL` ÷ 12
   * (arredondado ao centavo) e ignora `ONE_TIME`.
   *
   * @param range Intervalo fechado UTC.
   * @returns Contagens, MRR, cancelamentos e base inicial do período.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const snapshot = await repo.getSubscriptionsSnapshot({ from, to });
   */
  async getSubscriptionsSnapshot(range: ReportRange): Promise<ReportSubscriptionsSnapshot> {
    const monthlyPrice = sql`CASE WHEN ${products.billingInterval} = 'ANNUAL' THEN ROUND(${products.priceCents} / 12.0) WHEN ${products.billingInterval} = 'MONTHLY' THEN ${products.priceCents} ELSE 0 END`;
    const activeAtTo = sql`(${subscriptions.createdAt} <= ${range.to} AND (${subscriptions.status} = 'ACTIVE' OR (${subscriptions.status} IN ('CANCELED', 'EXPIRED') AND ${subscriptions.updatedAt} > ${range.to})))`;
    const activeAtFrom = sql`(${subscriptions.createdAt} <= ${range.from} AND (${subscriptions.status} = 'ACTIVE' OR (${subscriptions.status} IN ('CANCELED', 'EXPIRED') AND ${subscriptions.updatedAt} > ${range.from})))`;
    const canceledInRange = sql`(${subscriptions.status} = 'CANCELED' AND ${subscriptions.updatedAt} >= ${range.from} AND ${subscriptions.updatedAt} <= ${range.to})`;
    const createdInRange = sql`(${subscriptions.createdAt} >= ${range.from} AND ${subscriptions.createdAt} <= ${range.to})`;

    const rows = await this.db()
      .select({
        activeCount: sql<number>`COUNT(*) FILTER (WHERE ${activeAtTo})::int`,
        mrrCents: sql<string>`COALESCE(SUM(${monthlyPrice}) FILTER (WHERE ${activeAtTo}), 0)::bigint`,
        trialingCount: sql<number>`COUNT(*) FILTER (WHERE ${subscriptions.status} = 'TRIALING' AND ${subscriptions.createdAt} <= ${range.to})::int`,
        pastDueCount: sql<number>`COUNT(*) FILTER (WHERE ${subscriptions.status} = 'PAST_DUE' AND ${subscriptions.createdAt} <= ${range.to})::int`,
        cancelAtPeriodEndCount: sql<number>`COUNT(*) FILTER (WHERE ${subscriptions.status} = 'ACTIVE' AND ${subscriptions.cancelAtPeriodEnd} AND ${subscriptions.createdAt} <= ${range.to})::int`,
        newCount: sql<number>`COUNT(*) FILTER (WHERE ${createdInRange})::int`,
        canceledCount: sql<number>`COUNT(*) FILTER (WHERE ${canceledInRange})::int`,
        canceledMrrCents: sql<string>`COALESCE(SUM(${monthlyPrice}) FILTER (WHERE ${canceledInRange}), 0)::bigint`,
        activeAtStartCount: sql<number>`COUNT(*) FILTER (WHERE ${activeAtFrom})::int`,
        mrrAtStartCents: sql<string>`COALESCE(SUM(${monthlyPrice}) FILTER (WHERE ${activeAtFrom}), 0)::bigint`,
      })
      .from(subscriptions)
      .innerJoin(products, eq(products.id, subscriptions.productId));

    const row = rows[0];
    return Object.freeze({
      activeCount: toInt(row?.activeCount),
      mrrCents: toInt(row?.mrrCents),
      trialingCount: toInt(row?.trialingCount),
      pastDueCount: toInt(row?.pastDueCount),
      cancelAtPeriodEndCount: toInt(row?.cancelAtPeriodEndCount),
      newCount: toInt(row?.newCount),
      canceledCount: toInt(row?.canceledCount),
      canceledMrrCents: toInt(row?.canceledMrrCents),
      activeAtStartCount: toInt(row?.activeAtStartCount),
      mrrAtStartCents: toInt(row?.mrrAtStartCents),
    });
  }

  /**
   * R8: retenção por coorte — agrupa as assinaturas pelo mês UTC de criação e conta quantas
   * continuam `ACTIVE` hoje (sem filtro de período; coortes são históricas).
   *
   * @returns Coortes (`YYYY-MM`) ordenadas por mês ascendente.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const cohorts = await repo.getSubscriptionCohorts();
   */
  async getSubscriptionCohorts(): Promise<readonly ReportSubscriptionCohortRow[]> {
    const monthExpr = sql`date_trunc('month', ${subscriptions.createdAt} AT TIME ZONE 'UTC')`;
    const rows = await this.db()
      .select({
        month: sql<string>`to_char(${monthExpr}, 'YYYY-MM')`,
        total: sql<number>`COUNT(*)::int`,
        active: sql<number>`COUNT(*) FILTER (WHERE ${subscriptions.status} = 'ACTIVE')::int`,
      })
      .from(subscriptions)
      .groupBy(monthExpr)
      .orderBy(monthExpr);

    return Object.freeze(
      rows.map((row) =>
        Object.freeze({
          month: row.month,
          total: toInt(row.total),
          active: toInt(row.active),
        }),
      ),
    );
  }

  /**
   * R10/R11: receita por entidade no intervalo. `customer` = pedidos PAID agrupados por
   * `user_id` (nome/e-mail da conta); `product` = itens de pedidos PAID agrupados por produto
   * (títulos PT/IT em lote).
   *
   * @param dimension Dimensão da Curva ABC.
   * @param range Intervalo fechado UTC.
   * @returns Entidades com receita, pedidos e dados de exibição.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const rows = await repo.getAbcEntities("customer", { from, to });
   */
  async getAbcEntities(
    dimension: ReportAbcDimension,
    range: ReportRange,
  ): Promise<readonly ReportAbcEntityRow[]> {
    if (dimension === "customer") {
      const rows = await this.db()
        .select({
          entityId: orders.userId,
          revenueCents: sql<string>`COALESCE(SUM(${orders.totalCents}), 0)::bigint`,
          ordersCount: sql<number>`COUNT(*)::int`,
          name: users.name,
          email: users.email,
        })
        .from(orders)
        .innerJoin(users, eq(users.id, orders.userId))
        .where(
          and(
            eq(orders.status, "PAID"),
            gte(orders.paidAt, range.from),
            lte(orders.paidAt, range.to),
          ),
        )
        .groupBy(orders.userId, users.name, users.email);

      return Object.freeze(
        rows.map((row) =>
          Object.freeze({
            entityId: row.entityId,
            revenueCents: toInt(row.revenueCents),
            ordersCount: toInt(row.ordersCount),
            name: row.name,
            email: row.email,
            titlePt: null,
            titleIt: null,
          }),
        ),
      );
    }

    const rows = await this.db()
      .select({
        entityId: orderItems.productId,
        revenueCents: sql<string>`COALESCE(SUM(${orderItems.unitPriceCents} * ${orderItems.quantity}), 0)::bigint`,
        ordersCount: sql<number>`COUNT(DISTINCT ${orderItems.orderId})::int`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(
        and(
          eq(orders.status, "PAID"),
          gte(orders.paidAt, range.from),
          lte(orders.paidAt, range.to),
        ),
      )
      .groupBy(orderItems.productId);

    if (rows.length === 0) return Object.freeze([]);

    const productIds = rows.map((row) => row.entityId);
    const translations = await this.db()
      .select({
        productId: productTranslations.productId,
        locale: productTranslations.locale,
        title: productTranslations.title,
      })
      .from(productTranslations)
      .where(inArray(productTranslations.productId, productIds));
    const titles = new Map<string, string>(
      translations.map((tr) => [`${tr.productId}:${tr.locale}`, tr.title] as const),
    );

    return Object.freeze(
      rows.map((row) =>
        Object.freeze({
          entityId: row.entityId,
          revenueCents: toInt(row.revenueCents),
          ordersCount: toInt(row.ordersCount),
          name: null,
          email: null,
          titlePt: titles.get(`${row.entityId}:pt`) ?? null,
          titleIt: titles.get(`${row.entityId}:it`) ?? null,
        }),
      ),
    );
  }

  /**
   * R5: desempenho de cupons e campanhas no intervalo — totais de pedidos PAID com cupom e
   * agrupamentos por `coupon_id` (código do cupom) e `campaign_id` (nome da campanha).
   *
   * @param range Intervalo fechado UTC.
   * @returns Totais + linhas por cupom e por campanha.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const perf = await repo.getCouponPerformance({ from, to });
   */
  async getCouponPerformance(range: ReportRange): Promise<ReportCouponPerformance> {
    const paidInRange = and(
      eq(orders.status, "PAID"),
      gte(orders.paidAt, range.from),
      lte(orders.paidAt, range.to),
    );
    const couponFilter = sql`${orders.couponId} IS NOT NULL`;

    const [totalsRows, couponRows, campaignRows] = await Promise.all([
      this.db()
        .select({
          ordersWithCouponCount: sql<number>`COUNT(*) FILTER (WHERE ${couponFilter})::int`,
          couponDiscountCents: sql<string>`COALESCE(SUM(${orders.discountCents}) FILTER (WHERE ${couponFilter}), 0)::bigint`,
          couponRevenueCents: sql<string>`COALESCE(SUM(${orders.totalCents}) FILTER (WHERE ${couponFilter}), 0)::bigint`,
          totalPaidRevenueCents: sql<string>`COALESCE(SUM(${orders.totalCents}), 0)::bigint`,
        })
        .from(orders)
        .where(paidInRange),
      this.db()
        .select({
          couponId: orders.couponId,
          code: coupons.code,
          ordersCount: sql<number>`COUNT(*)::int`,
          discountCents: sql<string>`COALESCE(SUM(${orders.discountCents}), 0)::bigint`,
          revenueCents: sql<string>`COALESCE(SUM(${orders.totalCents}), 0)::bigint`,
        })
        .from(orders)
        .innerJoin(coupons, eq(coupons.id, orders.couponId))
        .where(and(paidInRange, couponFilter))
        .groupBy(orders.couponId, coupons.code)
        .orderBy(sql`COALESCE(SUM(${orders.totalCents}), 0) DESC`, coupons.code),
      this.db()
        .select({
          campaignId: orders.campaignId,
          name: offerCampaigns.name,
          ordersCount: sql<number>`COUNT(*)::int`,
          discountCents: sql<string>`COALESCE(SUM(${orders.discountCents}), 0)::bigint`,
          revenueCents: sql<string>`COALESCE(SUM(${orders.totalCents}), 0)::bigint`,
        })
        .from(orders)
        .innerJoin(offerCampaigns, eq(offerCampaigns.id, orders.campaignId))
        .where(and(paidInRange, sql`${orders.campaignId} IS NOT NULL`))
        .groupBy(orders.campaignId, offerCampaigns.name)
        .orderBy(sql`COALESCE(SUM(${orders.totalCents}), 0) DESC`, offerCampaigns.name),
    ]);

    const totalsRow = totalsRows[0];
    const totals: ReportCouponTotals = Object.freeze({
      ordersWithCouponCount: toInt(totalsRow?.ordersWithCouponCount),
      couponDiscountCents: toInt(totalsRow?.couponDiscountCents),
      couponRevenueCents: toInt(totalsRow?.couponRevenueCents),
      totalPaidRevenueCents: toInt(totalsRow?.totalPaidRevenueCents),
    });

    const couponList: ReportCouponRow[] = couponRows
      .filter((row): row is typeof row & { couponId: string } => row.couponId !== null)
      .map((row) =>
        Object.freeze({
          couponId: row.couponId,
          code: row.code,
          ordersCount: toInt(row.ordersCount),
          discountCents: toInt(row.discountCents),
          revenueCents: toInt(row.revenueCents),
        }),
      );
    const campaignList: ReportCampaignRow[] = campaignRows
      .filter((row): row is typeof row & { campaignId: string } => row.campaignId !== null)
      .map((row) =>
        Object.freeze({
          campaignId: row.campaignId,
          name: row.name,
          ordersCount: toInt(row.ordersCount),
          discountCents: toInt(row.discountCents),
          revenueCents: toInt(row.revenueCents),
        }),
      );

    return Object.freeze({
      totals,
      coupons: Object.freeze(couponList),
      campaigns: Object.freeze(campaignList),
    });
  }
}
