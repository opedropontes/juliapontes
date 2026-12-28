import type {
  ReportAbcDimension,
  ReportAbcEntityRow,
  ReportCouponPerformance,
  ReportProductSalesRow,
  ReportRange,
  ReportSalesTotals,
  ReportSeriesPoint,
  ReportSubscriptionCohortRow,
  ReportSubscriptionsSnapshot,
} from "@/domain/admin/report-types";
import type { ReportGranularity } from "@/domain/admin/report-period";

/**
 * Porta hexagonal de leitura dos relatórios comerciais (ADR-0015 §1).
 * Implementada por `PgAdminReportsRepository` com SQL agregado (sem tabela de agregados);
 * o `AdminReportsService` chama cada método para o período atual e o de comparação.
 */
export interface AdminReportsRepositoryPort {
  /**
   * R1 + R4: totais de pedidos do intervalo (pagos por `paid_at`; criados por `created_at`).
   *
   * @param range Intervalo fechado UTC `[from, to]`.
   * @param now Instante de referência para classificar PENDING antigos (> 24 h) como abandonados.
   * @returns Totais em centavos e contagens.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const totals = await repo.getSalesTotals({ from, to }, new Date());
   */
  getSalesTotals(range: ReportRange, now: Date): Promise<ReportSalesTotals>;

  /**
   * R6: série temporal de receita/pedidos pagos agrupada por `date_trunc(granularity, paid_at)`.
   *
   * @param range Intervalo fechado UTC.
   * @param granularity Bucket temporal (`day` | `week` | `month`).
   * @returns Pontos ordenados por bucket ascendente (apenas buckets com receita/pedidos).
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const series = await repo.getRevenueSeries({ from, to }, "day");
   */
  getRevenueSeries(
    range: ReportRange,
    granularity: ReportGranularity,
  ): Promise<readonly ReportSeriesPoint[]>;

  /**
   * R2: receita por produto (itens de pedidos PAID por `paid_at`) com títulos PT/IT.
   *
   * @param range Intervalo fechado UTC.
   * @returns Linhas ordenadas por receita decrescente.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const rows = await repo.getSalesByProduct({ from, to });
   */
  getSalesByProduct(range: ReportRange): Promise<readonly ReportProductSalesRow[]>;

  /**
   * R7/R8: snapshot de assinaturas do intervalo (ativação histórica reconstruída por
   * `created_at`/`updated_at`; MRR normaliza plano ANNUAL ÷ 12).
   *
   * @param range Intervalo fechado UTC.
   * @returns Contagens, MRR, cancelamentos e base inicial.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const snapshot = await repo.getSubscriptionsSnapshot({ from, to });
   */
  getSubscriptionsSnapshot(range: ReportRange): Promise<ReportSubscriptionsSnapshot>;

  /**
   * R8: retenção por coorte (mês de criação da assinatura → total × ainda ACTIVE).
   *
   * @returns Coortes ordenadas por mês ascendente.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const cohorts = await repo.getSubscriptionCohorts();
   */
  getSubscriptionCohorts(): Promise<readonly ReportSubscriptionCohortRow[]>;

  /**
   * R10/R11: receita por entidade (cliente = pedidos PAID por usuário; produto = itens de
   * pedidos PAID) com nome/e-mail ou títulos PT/IT.
   *
   * @param dimension Dimensão da Curva ABC.
   * @param range Intervalo fechado UTC.
   * @returns Entidades com receita e contagem de pedidos.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const rows = await repo.getAbcEntities("product", { from, to });
   */
  getAbcEntities(
    dimension: ReportAbcDimension,
    range: ReportRange,
  ): Promise<readonly ReportAbcEntityRow[]>;

  /**
   * R5: desempenho de cupons e campanhas do intervalo (pedidos PAID com `coupon_id`/`campaign_id`).
   *
   * @param range Intervalo fechado UTC.
   * @returns Totais + linhas por cupom e por campanha.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const perf = await repo.getCouponPerformance({ from, to });
   */
  getCouponPerformance(range: ReportRange): Promise<ReportCouponPerformance>;
}
