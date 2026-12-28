import { describe, expect, it, vi } from "vitest";
import { AdminReportsService } from "@/application/admin/admin-reports.service";
import type {
  AbcQueryInput,
  ReportExportQueryInput,
  ReportPeriodContractInput,
  ReportQueryInput,
} from "@/application/contracts/admin-reports.contracts";
import type {
  ReportAbcEntityRow,
  ReportCouponPerformance,
  ReportProductSalesRow,
  ReportSalesTotals,
  ReportSubscriptionsSnapshot,
} from "@/domain/admin/report-types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AdminReportsRepositoryPort } from "@/domain/ports/admin-reports.ports";

const NOW = new Date("2026-12-28T12:00:00.000Z");

function makeActor(
  role: "ADMIN" | "EDITOR" | "STUDENT",
  id: string,
  twoFactorVerified = true,
): AuthenticatedActor {
  return {
    sessionId: "sessao-teste",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: twoFactorVerified ? NOW : null,
    user: {
      id,
      name: "Usuário Teste",
      email: `${id}@juliapontes.test`,
      passwordHash: null,
      emailVerifiedAt: NOW,
      role,
      preferredLocale: "pt",
      phone: null,
      birthDate: null,
      guardianName: null,
      guardianEmail: null,
      guardianConsentAt: null,
      acceptedTermsAt: NOW,
      marketingConsentAt: null,
      anonymizedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
  };
}

const ADMIN = makeActor("ADMIN", "admin-1");
const ADMIN_NO_2FA = makeActor("ADMIN", "admin-1", false);
const EDITOR = makeActor("EDITOR", "editor-1");
const STUDENT = makeActor("STUDENT", "student-1");

const EMPTY_TOTALS: ReportSalesTotals = {
  grossRevenueCents: 0,
  discountsCents: 0,
  paidOrdersCount: 0,
  refundsCents: 0,
  chargebacksCents: 0,
  createdOrdersCount: 0,
  paidCreatedOrdersCount: 0,
  failedOrdersCount: 0,
  pendingOrdersCount: 0,
  abandonedPendingCount: 0,
};

const EMPTY_SNAPSHOT: ReportSubscriptionsSnapshot = {
  activeCount: 0,
  mrrCents: 0,
  trialingCount: 0,
  pastDueCount: 0,
  cancelAtPeriodEndCount: 0,
  newCount: 0,
  canceledCount: 0,
  canceledMrrCents: 0,
  activeAtStartCount: 0,
  mrrAtStartCents: 0,
};

const EMPTY_COUPON_PERF: ReportCouponPerformance = {
  totals: {
    ordersWithCouponCount: 0,
    couponDiscountCents: 0,
    couponRevenueCents: 0,
    totalPaidRevenueCents: 0,
  },
  coupons: [],
  campaigns: [],
};

function makeRepo(overrides: Partial<AdminReportsRepositoryPort> = {}) {
  const repo = {
    getSalesTotals: vi.fn(async () => EMPTY_TOTALS),
    getRevenueSeries: vi.fn(async () => []),
    getSalesByProduct: vi.fn(async () => [] as readonly ReportProductSalesRow[]),
    getSubscriptionsSnapshot: vi.fn(async () => EMPTY_SNAPSHOT),
    getSubscriptionCohorts: vi.fn(async () => []),
    getAbcEntities: vi.fn(async () => [] as readonly ReportAbcEntityRow[]),
    getCouponPerformance: vi.fn(async () => EMPTY_COUPON_PERF),
    ...overrides,
  };
  return repo;
}

function makeService(repo: ReturnType<typeof makeRepo>) {
  return new AdminReportsService({
    repo: repo as unknown as AdminReportsRepositoryPort,
    clock: { now: () => NOW },
  });
}

function query(
  period: ReportPeriodContractInput = { preset: "current_month" },
  granularity?: "day" | "week" | "month",
): ReportQueryInput {
  return { period, ...(granularity ? { granularity } : {}) };
}

const iso = (value: Date): string => value.toISOString();

describe("AdminReportsService — relatórios comerciais (ADR-0015)", () => {
  it("exige reports:view_commercial (401/403/TWO_FACTOR_REQUIRED) em todos os métodos", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    const abcQuery: AbcQueryInput = { dimension: "product", period: { preset: "current_month" } };
    const exportQuery: ReportExportQueryInput = {
      kind: "sales",
      format: "csv",
      period: { preset: "current_month" },
    };

    const calls: Array<(actor: AuthenticatedActor | null) => Promise<{ ok: boolean; error?: { code: string; httpStatus: number } }>> = [
      (actor) => service.getOverview(actor, query()),
      (actor) => service.getSalesByProduct(actor, query()),
      (actor) => service.getSubscriptionsReport(actor, query()),
      (actor) => service.getAbcCurve(actor, abcQuery),
      (actor) => service.getCouponsReport(actor, query()),
      (actor) => service.exportCsv(actor, exportQuery),
    ];

    for (const call of calls) {
      const anonymous = await call(null);
      expect(anonymous.ok).toBe(false);
      expect(anonymous.error?.code).toBe("UNAUTHORIZED");
      expect(anonymous.error?.httpStatus).toBe(401);

      const student = await call(STUDENT);
      expect(student.ok).toBe(false);
      expect(student.error?.code).toBe("FORBIDDEN");
      expect(student.error?.httpStatus).toBe(403);

      const editor = await call(EDITOR);
      expect(editor.ok).toBe(false);
      expect(editor.error?.code).toBe("FORBIDDEN");

      const no2fa = await call(ADMIN_NO_2FA);
      expect(no2fa.ok).toBe(false);
      expect(no2fa.error?.code).toBe("TWO_FACTOR_REQUIRED");
      expect(no2fa.error?.httpStatus).toBe(403);
    }

    expect(repo.getSalesTotals).not.toHaveBeenCalled();
    expect(repo.getRevenueSeries).not.toHaveBeenCalled();
    expect(repo.getSalesByProduct).not.toHaveBeenCalled();
    expect(repo.getSubscriptionsSnapshot).not.toHaveBeenCalled();
    expect(repo.getAbcEntities).not.toHaveBeenCalled();
    expect(repo.getCouponPerformance).not.toHaveBeenCalled();
  });

  it("overview: resolve current_month × mês anterior, calcula Δ% e devolve a série", async () => {
    const currentTotals: ReportSalesTotals = {
      grossRevenueCents: 150_000,
      discountsCents: 5_000,
      paidOrdersCount: 3,
      refundsCents: 10_000,
      chargebacksCents: 2_000,
      createdOrdersCount: 6,
      paidCreatedOrdersCount: 3,
      failedOrdersCount: 1,
      pendingOrdersCount: 2,
      abandonedPendingCount: 1,
    };
    const previousTotals: ReportSalesTotals = {
      grossRevenueCents: 100_000,
      discountsCents: 4_000,
      paidOrdersCount: 2,
      refundsCents: 0,
      chargebacksCents: 0,
      createdOrdersCount: 4,
      paidCreatedOrdersCount: 2,
      failedOrdersCount: 1,
      pendingOrdersCount: 1,
      abandonedPendingCount: 0,
    };
    const repo = makeRepo({
      getSalesTotals: vi
        .fn()
        .mockResolvedValueOnce(currentTotals)
        .mockResolvedValueOnce(previousTotals),
      getRevenueSeries: vi.fn(async () => [
        { bucket: "2026-12-01", revenueCents: 150_000, paidOrdersCount: 3 },
      ]),
    });
    const res = await makeService(repo).getOverview(ADMIN, query());
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.period).toEqual({
      from: "2026-12-01T00:00:00.000Z",
      to: "2026-12-28T12:00:00.000Z",
      labelKey: "adminStudio.reports.period.currentMonth",
    });
    expect(res.data.comparison).toEqual({
      from: "2026-11-01T00:00:00.000Z",
      to: "2026-11-28T12:00:00.000Z",
      labelKey: "adminStudio.reports.period.previousMonth",
    });
    expect(res.data.granularity).toBe("day");
    expect(res.data.series).toEqual([
      { bucket: "2026-12-01", revenueCents: 150_000, paidOrdersCount: 3 },
    ]);
    expect(res.data.metrics.grossRevenueCents).toEqual({ value: 150_000, previous: 100_000, deltaPct: 50 });
    expect(res.data.metrics.netRevenueCents).toEqual({ value: 138_000, previous: 100_000, deltaPct: 38 });
    expect(res.data.metrics.paidOrdersCount).toEqual({ value: 3, previous: 2, deltaPct: 50 });
    expect(res.data.metrics.averageTicketCents).toEqual({ value: 50_000, previous: 50_000, deltaPct: 0 });
    expect(res.data.metrics.discountsCents).toEqual({ value: 5_000, previous: 4_000, deltaPct: 25 });
    expect(res.data.metrics.refundsCents).toEqual({ value: 10_000, previous: 0, deltaPct: null });
    expect(res.data.metrics.chargebacksCents).toEqual({ value: 2_000, previous: 0, deltaPct: null });
    expect(res.data.metrics.createdOrdersCount).toEqual({ value: 6, previous: 4, deltaPct: 50 });
    expect(res.data.metrics.paidCreatedOrdersCount).toEqual({ value: 3, previous: 2, deltaPct: 50 });
    expect(res.data.metrics.conversionRatePct).toEqual({ value: 50, previous: 50, deltaPct: 0 });
    expect(res.data.metrics.failedOrdersCount).toEqual({ value: 1, previous: 1, deltaPct: 0 });
    expect(res.data.metrics.pendingOrdersCount).toEqual({ value: 2, previous: 1, deltaPct: 100 });
    expect(res.data.metrics.abandonedPendingCount).toEqual({ value: 1, previous: 0, deltaPct: null });

    expect(repo.getSalesTotals).toHaveBeenNthCalledWith(
      1,
      { from: new Date("2026-12-01T00:00:00.000Z"), to: new Date("2026-12-28T12:00:00.000Z") },
      NOW,
    );
    expect(repo.getSalesTotals).toHaveBeenNthCalledWith(
      2,
      { from: new Date("2026-11-01T00:00:00.000Z"), to: new Date("2026-11-28T12:00:00.000Z") },
      NOW,
    );
    expect(repo.getRevenueSeries).toHaveBeenCalledWith(
      { from: new Date("2026-12-01T00:00:00.000Z"), to: new Date("2026-12-28T12:00:00.000Z") },
      "day",
    );
  });

  it("overview: aplica override de granularidade e deriva week em last_90_days", async () => {
    const repo = makeRepo();
    const service = makeService(repo);

    const auto = await service.getOverview(ADMIN, query({ preset: "last_90_days" }));
    expect(auto.ok && auto.data.granularity).toBe("week");
    expect(repo.getRevenueSeries).toHaveBeenLastCalledWith(expect.any(Object), "week");

    const override = await service.getOverview(ADMIN, query({ preset: "last_90_days" }, "month"));
    expect(override.ok && override.data.granularity).toBe("month");
    expect(repo.getRevenueSeries).toHaveBeenLastCalledWith(expect.any(Object), "month");
  });

  it("sales: une produtos do período atual e da comparação com Δ% por produto", async () => {
    const repo = makeRepo({
      getSalesByProduct: vi
        .fn()
        .mockResolvedValueOnce([
          { productId: "p1", titlePt: "Curso A", titleIt: "Corso A", revenueCents: 120_000, unitsSold: 3, ordersCount: 2 },
          { productId: "p2", titlePt: "Curso B", titleIt: null, revenueCents: 30_000, unitsSold: 1, ordersCount: 1 },
        ])
        .mockResolvedValueOnce([
          { productId: "p1", titlePt: "Curso A", titleIt: "Corso A", revenueCents: 80_000, unitsSold: 2, ordersCount: 2 },
          { productId: "p3", titlePt: "Curso C", titleIt: "Corso C", revenueCents: 10_000, unitsSold: 1, ordersCount: 1 },
        ]),
    });
    const res = await makeService(repo).getSalesByProduct(ADMIN, query());
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.metrics.productRevenueCents).toEqual({
      value: 150_000,
      previous: 90_000,
      deltaPct: 66.67,
    });
    expect(res.data.metrics.unitsSold).toEqual({ value: 4, previous: 3, deltaPct: 33.33 });
    expect(res.data.products).toEqual([
      {
        productId: "p1",
        titlePt: "Curso A",
        titleIt: "Corso A",
        revenueCents: 120_000,
        unitsSold: 3,
        ordersCount: 2,
        sharePct: 80,
        previousRevenueCents: 80_000,
        deltaPct: 50,
      },
      {
        productId: "p2",
        titlePt: "Curso B",
        titleIt: null,
        revenueCents: 30_000,
        unitsSold: 1,
        ordersCount: 1,
        sharePct: 20,
        previousRevenueCents: 0,
        deltaPct: null,
      },
      {
        productId: "p3",
        titlePt: "Curso C",
        titleIt: "Corso C",
        revenueCents: 0,
        unitsSold: 0,
        ordersCount: 0,
        sharePct: 0,
        previousRevenueCents: 10_000,
        deltaPct: -100,
      },
    ]);
  });

  it("subscriptions: calcula MRR/ARR, churn de clientes e de receita e retenção por coorte", async () => {
    const current: ReportSubscriptionsSnapshot = {
      activeCount: 2,
      mrrCents: 19_970,
      trialingCount: 1,
      pastDueCount: 0,
      cancelAtPeriodEndCount: 1,
      newCount: 1,
      canceledCount: 1,
      canceledMrrCents: 9_970,
      activeAtStartCount: 3,
      mrrAtStartCents: 29_940,
    };
    const previous: ReportSubscriptionsSnapshot = {
      activeCount: 3,
      mrrCents: 29_940,
      trialingCount: 0,
      pastDueCount: 1,
      cancelAtPeriodEndCount: 0,
      newCount: 2,
      canceledCount: 0,
      canceledMrrCents: 0,
      activeAtStartCount: 2,
      mrrAtStartCents: 19_940,
    };
    const repo = makeRepo({
      getSubscriptionsSnapshot: vi.fn().mockResolvedValueOnce(current).mockResolvedValueOnce(previous),
      getSubscriptionCohorts: vi.fn(async () => [
        { month: "2026-11", total: 3, active: 2 },
        { month: "2026-12", total: 1, active: 1 },
      ]),
    });
    const res = await makeService(repo).getSubscriptionsReport(ADMIN, query());
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.metrics.mrrCents).toEqual({ value: 19_970, previous: 29_940, deltaPct: -33.3 });
    expect(res.data.metrics.arrCents).toEqual({ value: 239_640, previous: 359_280, deltaPct: -33.3 });
    expect(res.data.metrics.activeSubscriptionsCount).toEqual({ value: 2, previous: 3, deltaPct: -33.33 });
    expect(res.data.metrics.trialingSubscriptionsCount).toEqual({ value: 1, previous: 0, deltaPct: null });
    expect(res.data.metrics.pastDueSubscriptionsCount).toEqual({ value: 0, previous: 1, deltaPct: -100 });
    expect(res.data.metrics.cancelAtPeriodEndCount).toEqual({ value: 1, previous: 0, deltaPct: null });
    expect(res.data.metrics.newSubscriptionsCount).toEqual({ value: 1, previous: 2, deltaPct: -50 });
    expect(res.data.metrics.canceledSubscriptionsCount).toEqual({ value: 1, previous: 0, deltaPct: null });
    expect(res.data.metrics.churnRatePct).toEqual({ value: 33.33, previous: 0, deltaPct: null });
    expect(res.data.metrics.canceledMrrCents).toEqual({ value: 9_970, previous: 0, deltaPct: null });
    expect(res.data.metrics.revenueChurnRatePct).toEqual({ value: 33.3, previous: 0, deltaPct: null });
    expect(res.data.cohorts).toEqual([
      { month: "2026-11", total: 3, active: 2, retentionPct: 66.67 },
      { month: "2026-12", total: 1, active: 1, retentionPct: 100 },
    ]);
  });

  it("abc: classifica produtos, usa título como nome e compara receita com o período anterior", async () => {
    const currentRows: ReportAbcEntityRow[] = [
      { entityId: "p1", revenueCents: 80_000, ordersCount: 3, name: null, email: null, titlePt: "Curso A", titleIt: "Corso A" },
      { entityId: "p2", revenueCents: 15_000, ordersCount: 1, name: null, email: null, titlePt: "Curso B", titleIt: null },
      { entityId: "p3", revenueCents: 5_000, ordersCount: 1, name: null, email: null, titlePt: null, titleIt: "Corso C" },
    ];
    const previousRows: ReportAbcEntityRow[] = [
      { entityId: "p1", revenueCents: 50_000, ordersCount: 2, name: null, email: null, titlePt: "Curso A", titleIt: "Corso A" },
      { entityId: "p4", revenueCents: 20_000, ordersCount: 1, name: null, email: null, titlePt: "Curso D", titleIt: "Corso D" },
    ];
    const repo = makeRepo({
      getAbcEntities: vi.fn().mockResolvedValueOnce(currentRows).mockResolvedValueOnce(previousRows),
    });
    const res = await makeService(repo).getAbcCurve(ADMIN, {
      dimension: "product",
      period: { preset: "current_month" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(repo.getAbcEntities).toHaveBeenNthCalledWith(1, "product", {
      from: new Date("2026-12-01T00:00:00.000Z"),
      to: new Date("2026-12-28T12:00:00.000Z"),
    });
    expect(res.data.dimension).toBe("product");
    expect(res.data.metrics.totalRevenueCents).toEqual({ value: 100_000, previous: 70_000, deltaPct: 42.86 });
    expect(res.data.metrics.entitiesCount).toEqual({ value: 3, previous: 2, deltaPct: 50 });
    expect(res.data.classes).toEqual([
      { abcClass: "A", entitiesCount: 1, revenueCents: 80_000, sharePct: 80 },
      { abcClass: "B", entitiesCount: 1, revenueCents: 15_000, sharePct: 15 },
      { abcClass: "C", entitiesCount: 1, revenueCents: 5_000, sharePct: 5 },
    ]);
    expect(res.data.items).toEqual([
      {
        rank: 1,
        entityId: "p1",
        name: "Curso A",
        email: null,
        titlePt: "Curso A",
        titleIt: "Corso A",
        revenueCents: 80_000,
        ordersCount: 3,
        sharePct: 80,
        cumulativePct: 80,
        abcClass: "A",
        previousRevenueCents: 50_000,
        deltaPct: 60,
      },
      {
        rank: 2,
        entityId: "p2",
        name: "Curso B",
        email: null,
        titlePt: "Curso B",
        titleIt: null,
        revenueCents: 15_000,
        ordersCount: 1,
        sharePct: 15,
        cumulativePct: 95,
        abcClass: "B",
        previousRevenueCents: 0,
        deltaPct: null,
      },
      {
        rank: 3,
        entityId: "p3",
        name: "Corso C",
        email: null,
        titlePt: null,
        titleIt: "Corso C",
        revenueCents: 5_000,
        ordersCount: 1,
        sharePct: 5,
        cumulativePct: 100,
        abcClass: "C",
        previousRevenueCents: 0,
        deltaPct: null,
      },
    ]);
  });

  it("abc: dimensão cliente usa nome/e-mail da conta", async () => {
    const rows: ReportAbcEntityRow[] = [
      { entityId: "u1", revenueCents: 90_000, ordersCount: 2, name: "Maria Aluna", email: "maria@x.test", titlePt: null, titleIt: null },
      { entityId: "u2", revenueCents: 10_000, ordersCount: 1, name: "João Aluno", email: "joao@x.test", titlePt: null, titleIt: null },
    ];
    const repo = makeRepo({ getAbcEntities: vi.fn().mockResolvedValueOnce(rows).mockResolvedValueOnce([]) });
    const res = await makeService(repo).getAbcCurve(ADMIN, {
      dimension: "customer",
      period: { preset: "previous_month" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.items[0]).toMatchObject({
      entityId: "u1",
      name: "Maria Aluna",
      email: "maria@x.test",
      abcClass: "A",
      titlePt: null,
    });
    expect(res.data.metrics.totalRevenueCents).toEqual({ value: 100_000, previous: 0, deltaPct: null });
  });

  it("coupons: agrega cupons e campanhas com união atual ∪ comparação e share de receita", async () => {
    const current: ReportCouponPerformance = {
      totals: {
        ordersWithCouponCount: 2,
        couponDiscountCents: 3_000,
        couponRevenueCents: 60_000,
        totalPaidRevenueCents: 150_000,
      },
      coupons: [{ couponId: "c1", code: "BEMVINDO", ordersCount: 2, discountCents: 3_000, revenueCents: 60_000 }],
      campaigns: [{ campaignId: "k1", name: "Black", ordersCount: 1, discountCents: 1_000, revenueCents: 30_000 }],
    };
    const previous: ReportCouponPerformance = {
      totals: {
        ordersWithCouponCount: 1,
        couponDiscountCents: 1_000,
        couponRevenueCents: 20_000,
        totalPaidRevenueCents: 100_000,
      },
      coupons: [
        { couponId: "c1", code: "BEMVINDO", ordersCount: 1, discountCents: 1_000, revenueCents: 20_000 },
        { couponId: "c2", code: "ANTIGO", ordersCount: 1, discountCents: 500, revenueCents: 5_000 },
      ],
      campaigns: [{ campaignId: "k1", name: "Black", ordersCount: 1, discountCents: 1_000, revenueCents: 20_000 }],
    };
    const repo = makeRepo({
      getCouponPerformance: vi.fn().mockResolvedValueOnce(current).mockResolvedValueOnce(previous),
    });
    const res = await makeService(repo).getCouponsReport(ADMIN, query());
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.metrics.couponOrdersCount).toEqual({ value: 2, previous: 1, deltaPct: 100 });
    expect(res.data.metrics.couponDiscountCents).toEqual({ value: 3_000, previous: 1_000, deltaPct: 200 });
    expect(res.data.metrics.couponRevenueCents).toEqual({ value: 60_000, previous: 20_000, deltaPct: 200 });
    expect(res.data.metrics.couponRevenueSharePct).toEqual({ value: 40, previous: 20, deltaPct: 100 });
    expect(res.data.coupons).toEqual([
      {
        couponId: "c1",
        code: "BEMVINDO",
        ordersCount: 2,
        discountCents: 3_000,
        revenueCents: 60_000,
        averageTicketCents: 30_000,
        previousRevenueCents: 20_000,
        deltaPct: 200,
      },
      {
        couponId: "c2",
        code: "ANTIGO",
        ordersCount: 0,
        discountCents: 0,
        revenueCents: 0,
        averageTicketCents: 0,
        previousRevenueCents: 5_000,
        deltaPct: -100,
      },
    ]);
    expect(res.data.campaigns).toEqual([
      {
        campaignId: "k1",
        name: "Black",
        ordersCount: 1,
        discountCents: 1_000,
        revenueCents: 30_000,
        averageTicketCents: 30_000,
        previousRevenueCents: 20_000,
        deltaPct: 50,
      },
    ]);
  });

  it("exportCsv: gera arquivo com nome seguro, contentType e cabeçalhos/linhas de cada kind", async () => {
    const repo = makeRepo({
      getSalesByProduct: vi
        .fn()
        .mockResolvedValueOnce([
          { productId: "p1", titlePt: "=SUM(A1)", titleIt: "Corso A", revenueCents: 80_000, unitsSold: 2, ordersCount: 1 },
        ])
        .mockResolvedValueOnce([]),
      getRevenueSeries: vi.fn(async () => [
        { bucket: "2026-12-01", revenueCents: 80_000, paidOrdersCount: 1 },
      ]),
      getSubscriptionsSnapshot: vi
        .fn()
        .mockResolvedValueOnce({ ...EMPTY_SNAPSHOT, activeCount: 2, mrrCents: 19_970 })
        .mockResolvedValueOnce(EMPTY_SNAPSHOT)
        .mockResolvedValue(EMPTY_SNAPSHOT),
      getSubscriptionCohorts: vi.fn(async () => [{ month: "2026-12", total: 2, active: 2 }]),
      getAbcEntities: vi
        .fn()
        .mockResolvedValueOnce([
          { entityId: "u1", revenueCents: 80_000, ordersCount: 1, name: 'Ana "A", Ltda', email: "ana@x.test", titlePt: null, titleIt: null },
        ])
        .mockResolvedValueOnce([])
        .mockResolvedValue([
          { entityId: "p1", revenueCents: 80_000, ordersCount: 1, name: null, email: null, titlePt: "Curso A", titleIt: "Corso A" },
        ]),
    });
    const service = makeService(repo);
    const base = { format: "csv" as const, period: { preset: "current_month" as const } };

    const sales = await service.exportCsv(ADMIN, { ...base, kind: "sales" });
    expect(sales.ok).toBe(true);
    if (sales.ok) {
      expect(sales.data.filename).toBe("relatorio-sales-20261201-20261228.csv");
      expect(sales.data.contentType).toBe("text/csv; charset=utf-8");
      expect(sales.data.csv).toBe(
        "product_id,title_pt,title_it,revenue_cents,units_sold,orders_count,share_pct,previous_revenue_cents,delta_pct\r\n" +
          "p1,'=SUM(A1),Corso A,80000,2,1,100,0,\r\n",
      );
    }

    const overview = await service.exportCsv(ADMIN, { ...base, kind: "overview" });
    expect(overview.ok && overview.data.filename).toBe("relatorio-overview-20261201-20261228.csv");
    if (overview.ok) {
      expect(overview.data.csv).toBe(
        "bucket,revenue_cents,paid_orders_count\r\n2026-12-01,80000,1\r\n",
      );
    }

    const subscriptions = await service.exportCsv(ADMIN, { ...base, kind: "subscriptions" });
    if (subscriptions.ok) {
      expect(subscriptions.data.filename).toBe("relatorio-subscriptions-20261201-20261228.csv");
      expect(subscriptions.data.csv).toBe(
        "metric,value,previous,delta_pct\r\n" +
          "mrr_cents,19970,0,\r\n" +
          "arr_cents,239640,0,\r\n" +
          "active_subscriptions_count,2,0,\r\n" +
          "trialing_subscriptions_count,0,0,\r\n" +
          "past_due_subscriptions_count,0,0,\r\n" +
          "cancel_at_period_end_count,0,0,\r\n" +
          "new_subscriptions_count,0,0,\r\n" +
          "canceled_subscriptions_count,0,0,\r\n" +
          "churn_rate_pct,0,0,\r\n" +
          "canceled_mrr_cents,0,0,\r\n" +
          "revenue_churn_rate_pct,0,0,\r\n",
      );
    }

    const cohorts = await service.exportCsv(ADMIN, { ...base, kind: "subscriptions-cohorts" });
    expect(cohorts.ok && cohorts.data.filename).toBe(
      "relatorio-subscriptions-cohorts-20261201-20261228.csv",
    );
    if (cohorts.ok) {
      expect(cohorts.data.csv).toBe("month,total,active,retention_pct\r\n2026-12,2,2,100\r\n");
    }

    const abcCustomer = await service.exportCsv(ADMIN, { ...base, kind: "abc-customer" });
    expect(abcCustomer.ok && abcCustomer.data.filename).toBe(
      "relatorio-abc-customer-20261201-20261228.csv",
    );
    if (abcCustomer.ok) {
      expect(abcCustomer.data.csv).toBe(
        "rank,user_id,name,email,revenue_cents,orders_count,share_pct,cumulative_pct,abc_class,previous_revenue_cents,delta_pct\r\n" +
          '1,u1,"Ana ""A"", Ltda",ana@x.test,80000,1,100,100,A,0,\r\n',
      );
    }

    const abcProduct = await service.exportCsv(ADMIN, { ...base, kind: "abc-product" });
    expect(abcProduct.ok && abcProduct.data.filename).toBe(
      "relatorio-abc-product-20261201-20261228.csv",
    );
    if (abcProduct.ok) {
      expect(abcProduct.data.csv.split("\r\n")[0]).toBe(
        "rank,product_id,title_pt,title_it,revenue_cents,orders_count,share_pct,cumulative_pct,abc_class,previous_revenue_cents,delta_pct",
      );
    }

    const coupons = await service.exportCsv(ADMIN, { ...base, kind: "coupons" });
    expect(coupons.ok && coupons.data.filename).toBe(
      "relatorio-coupons-20261201-20261228.csv",
    );
    if (coupons.ok) {
      expect(coupons.data.csv).toBe(
        "coupon_id,code,orders_count,discount_cents,revenue_cents,average_ticket_cents,previous_revenue_cents,delta_pct\r\n",
      );
    }
  });

  it("não engole erros do repositório (propaga para o envelope 500 do withRouteHandler)", async () => {
    const repo = makeRepo({
      getSalesTotals: vi.fn(async () => {
        throw new Error("db down");
      }),
    });
    await expect(makeService(repo).getOverview(ADMIN, query())).rejects.toThrow("db down");
  });
});
