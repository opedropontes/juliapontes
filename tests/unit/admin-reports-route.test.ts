import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  getOverview: vi.fn(),
  getSalesByProduct: vi.fn(),
  getSubscriptionsReport: vi.fn(),
  getAbcCurve: vi.fn(),
  getCouponsReport: vi.fn(),
  exportCsv: vi.fn(),
  listSubscriptions: vi.fn(),
  createAdminContainer: vi.fn(),
  actor: {
    sessionId: "01950000-0000-7000-8000-000000000010",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: new Date("2026-12-28T02:00:00.000Z"),
    user: {
      id: "01950000-0000-7000-8000-000000000011",
      name: "Júlia Pontes",
      email: "julia@juliapontes.test",
      role: "ADMIN",
      preferredLocale: "pt",
      anonymizedAt: null,
    },
  },
}));

vi.mock("@/infrastructure/bootstrap/admin.container", () => ({
  createAdminContainer: mocks.createAdminContainer,
}));

vi.mock("@/infrastructure/http/auth-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/http/auth-http")>();
  return {
    ...actual,
    getServerSessionActor: vi.fn(async () => ({ container: null, actor: mocks.actor })),
  };
});

import { GET as getAbc } from "@/app/api/admin/reports/abc/route";
import { GET as getCoupons } from "@/app/api/admin/reports/coupons/route";
import { GET as getExport } from "@/app/api/admin/reports/export/route";
import { GET as getOverview } from "@/app/api/admin/reports/overview/route";
import { GET as getSales } from "@/app/api/admin/reports/sales/route";
import { GET as getSubscriptions } from "@/app/api/admin/reports/subscriptions/route";
import { GET as listSubscriptionsRoute } from "@/app/api/admin/subscriptions/route";

const PERIOD_CURRENT_MONTH = {
  from: "2026-12-01T00:00:00.000Z",
  to: "2026-12-28T12:00:00.000Z",
  labelKey: "adminStudio.reports.period.currentMonth",
};
const PERIOD_PREVIOUS_MONTH = {
  from: "2026-11-01T00:00:00.000Z",
  to: "2026-11-28T12:00:00.000Z",
  labelKey: "adminStudio.reports.period.previousMonth",
};
const METRIC = { value: 1, previous: 0, deltaPct: null };

const overviewPayload = {
  period: PERIOD_CURRENT_MONTH,
  comparison: PERIOD_PREVIOUS_MONTH,
  granularity: "day",
  metrics: { grossRevenueCents: METRIC },
  series: [{ bucket: "2026-12-01", revenueCents: 100, paidOrdersCount: 1 }],
};

const pagedSubscriptions = {
  items: [
    {
      id: "01950800-0000-7000-8000-000000000001",
      userId: "01950800-0000-7000-8000-000000000002",
      userName: "Maria",
      userEmail: "maria@x.test",
      productId: "01950800-0000-7000-8000-000000000003",
      productTitlePt: "Clube Mensal",
      productTitleIt: "Club Mensile",
      status: "ACTIVE",
      priceCents: 9_970,
      billingInterval: "MONTHLY",
      currentPeriodStart: "2026-12-01T00:00:00.000Z",
      currentPeriodEnd: "2027-01-01T00:00:00.000Z",
      cancelAtPeriodEnd: false,
      createdAt: "2026-11-10T09:00:00.000Z",
      updatedAt: "2026-11-10T09:00:00.000Z",
    },
  ],
  total: 1,
  page: 1,
  pageSize: 20,
};

describe("Rotas /api/admin/reports/* e /api/admin/subscriptions (item 11 do PO — servidor)", () => {
  beforeEach(() => {
    mocks.getOverview.mockReset().mockResolvedValue(ok(overviewPayload));
    mocks.getSalesByProduct.mockReset().mockResolvedValue(ok({ period: PERIOD_CURRENT_MONTH, comparison: PERIOD_PREVIOUS_MONTH, metrics: {}, products: [] }));
    mocks.getSubscriptionsReport.mockReset().mockResolvedValue(ok({ period: PERIOD_CURRENT_MONTH, comparison: PERIOD_PREVIOUS_MONTH, metrics: {}, cohorts: [] }));
    mocks.getAbcCurve.mockReset().mockResolvedValue(ok({ dimension: "product", period: PERIOD_CURRENT_MONTH, comparison: PERIOD_PREVIOUS_MONTH, metrics: {}, classes: [], items: [] }));
    mocks.getCouponsReport.mockReset().mockResolvedValue(ok({ period: PERIOD_CURRENT_MONTH, comparison: PERIOD_PREVIOUS_MONTH, metrics: {}, coupons: [], campaigns: [] }));
    mocks.exportCsv.mockReset().mockResolvedValue(
      ok({
        filename: "relatorio-sales-20261201-20261228.csv",
        contentType: "text/csv; charset=utf-8",
        csv: "product_id,revenue_cents\r\np1,100\r\n",
      }),
    );
    mocks.listSubscriptions.mockReset().mockResolvedValue(ok(pagedSubscriptions));
    mocks.createAdminContainer.mockReset().mockReturnValue({
      ok: true,
      data: {
        adminService: { listSubscriptions: mocks.listSubscriptions },
        adminReportsService: {
          getOverview: mocks.getOverview,
          getSalesByProduct: mocks.getSalesByProduct,
          getSubscriptionsReport: mocks.getSubscriptionsReport,
          getAbcCurve: mocks.getAbcCurve,
          getCouponsReport: mocks.getCouponsReport,
          exportCsv: mocks.exportCsv,
        },
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("GET /reports/overview usa current_month por padrão e repassa preset/granularidade validados", async () => {
    const defaults = await getOverview(
      new NextRequest("http://localhost/api/admin/reports/overview"),
    );
    expect(defaults.status).toBe(200);
    expect(defaults.headers.get("cache-control")).toBe("no-store");
    expect(await defaults.json()).toEqual(overviewPayload);
    expect(mocks.getOverview).toHaveBeenLastCalledWith(mocks.actor, {
      period: { preset: "current_month" },
    });

    const quarter = await getOverview(
      new NextRequest(
        "http://localhost/api/admin/reports/overview?preset=quarter&quarter=1&year=2026&granularity=week",
      ),
    );
    expect(quarter.status).toBe(200);
    expect(mocks.getOverview).toHaveBeenLastCalledWith(mocks.actor, {
      period: { preset: "quarter", quarter: 1, year: 2026 },
      granularity: "week",
    });
  });

  it("GET /reports/overview rejeita query inválida com 400 antes de chamar o serviço", async () => {
    for (const url of [
      "http://localhost/api/admin/reports/overview?preset=quarter&quarter=9&year=2026",
      "http://localhost/api/admin/reports/overview?preset=month&month=13&year=2026",
      "http://localhost/api/admin/reports/overview?preset=custom&from=2026-12-10T00:00:00.000Z",
      "http://localhost/api/admin/reports/overview?granularity=fortnight",
      "http://localhost/api/admin/reports/overview?preset=weekly",
    ]) {
      const response = await getOverview(new NextRequest(url));
      expect(response.status, url).toBe(400);
      const body = (await response.json()) as { error: { code: string } };
      expect(body.error.code).toBe("VALIDATION_ERROR");
    }
    expect(mocks.getOverview).not.toHaveBeenCalled();
  });

  it("GET /reports/sales, /subscriptions e /coupons validam o período e chamam o método certo", async () => {
    const sales = await getSales(
      new NextRequest("http://localhost/api/admin/reports/sales?preset=last_90_days"),
    );
    expect(sales.status).toBe(200);
    expect(mocks.getSalesByProduct).toHaveBeenCalledWith(mocks.actor, {
      period: { preset: "last_90_days" },
    });

    const subscriptions = await getSubscriptions(
      new NextRequest("http://localhost/api/admin/reports/subscriptions?preset=month&month=2&year=2026"),
    );
    expect(subscriptions.status).toBe(200);
    expect(mocks.getSubscriptionsReport).toHaveBeenCalledWith(mocks.actor, {
      period: { preset: "month", month: 2, year: 2026 },
    });

    const coupons = await getCoupons(
      new NextRequest("http://localhost/api/admin/reports/coupons?preset=previous_month"),
    );
    expect(coupons.status).toBe(200);
    expect(mocks.getCouponsReport).toHaveBeenCalledWith(mocks.actor, {
      period: { preset: "previous_month" },
    });

    const bad = await getSales(
      new NextRequest("http://localhost/api/admin/reports/sales?preset=quarter&quarter=0&year=2026"),
    );
    expect(bad.status).toBe(400);
    expect(mocks.getSalesByProduct).toHaveBeenCalledTimes(1);
  });

  it("GET /reports/abc exige dimension válida e repassa o período custom", async () => {
    const response = await getAbc(
      new NextRequest(
        "http://localhost/api/admin/reports/abc?dimension=customer&preset=custom&from=2026-12-10T00:00:00.000Z&to=2026-12-20T23:59:59.999Z",
      ),
    );
    expect(response.status).toBe(200);
    expect(mocks.getAbcCurve).toHaveBeenCalledWith(mocks.actor, {
      dimension: "customer",
      period: {
        preset: "custom",
        from: "2026-12-10T00:00:00.000Z",
        to: "2026-12-20T23:59:59.999Z",
      },
    });

    const missing = await getAbc(new NextRequest("http://localhost/api/admin/reports/abc"));
    expect(missing.status).toBe(400);
    const invalid = await getAbc(
      new NextRequest("http://localhost/api/admin/reports/abc?dimension=order"),
    );
    expect(invalid.status).toBe(400);
    expect(mocks.getAbcCurve).toHaveBeenCalledTimes(1);
  });

  it("GET /reports/export devolve CSV com Content-Disposition, charset e nosniff", async () => {
    const response = await getExport(
      new NextRequest("http://localhost/api/admin/reports/export?kind=sales&format=csv&preset=current_month"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="relatorio-sales-20261201-20261228.csv"',
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe("product_id,revenue_cents\r\np1,100\r\n");
    expect(mocks.exportCsv).toHaveBeenCalledWith(mocks.actor, {
      kind: "sales",
      format: "csv",
      period: { preset: "current_month" },
    });

    const badKind = await getExport(
      new NextRequest("http://localhost/api/admin/reports/export?kind=orders"),
    );
    expect(badKind.status).toBe(400);
    const badFormat = await getExport(
      new NextRequest("http://localhost/api/admin/reports/export?kind=sales&format=json"),
    );
    expect(badFormat.status).toBe(400);
    const missingKind = await getExport(
      new NextRequest("http://localhost/api/admin/reports/export"),
    );
    expect(missingKind.status).toBe(400);
    expect(mocks.exportCsv).toHaveBeenCalledTimes(1);
  });

  it("GET /api/admin/subscriptions valida query (status/q/paginação) e repassa ao AdminService", async () => {
    const response = await listSubscriptionsRoute(
      new NextRequest(
        "http://localhost/api/admin/subscriptions?status=ACTIVE&q=maria&page=2&pageSize=5",
      ),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(pagedSubscriptions);
    expect(mocks.listSubscriptions).toHaveBeenCalledWith(mocks.actor, {
      search: "maria",
      status: "ACTIVE",
      page: 2,
      pageSize: 5,
    });

    const defaults = await listSubscriptionsRoute(
      new NextRequest("http://localhost/api/admin/subscriptions"),
    );
    expect(defaults.status).toBe(200);
    expect(mocks.listSubscriptions).toHaveBeenLastCalledWith(mocks.actor, {
      search: undefined,
      status: undefined,
      page: 1,
      pageSize: 20,
    });

    for (const query of ["status=DELETED", "pageSize=101", "page=0", `q=${"a".repeat(121)}`]) {
      const bad = await listSubscriptionsRoute(
        new NextRequest(`http://localhost/api/admin/subscriptions?${query}`),
      );
      expect(bad.status, query).toBe(400);
    }
  });

  it("propaga erros de permissão/2FA do serviço no envelope canônico", async () => {
    mocks.getOverview.mockResolvedValue(
      err(createAppError("TWO_FACTOR_REQUIRED", 403, "auth.errors.twoFactorRequired")),
    );
    const response = await getOverview(
      new NextRequest("http://localhost/api/admin/reports/overview"),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "TWO_FACTOR_REQUIRED", messageKey: "auth.errors.twoFactorRequired" },
    });

    mocks.listSubscriptions.mockResolvedValue(
      err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden")),
    );
    const forbidden = await listSubscriptionsRoute(
      new NextRequest("http://localhost/api/admin/subscriptions"),
    );
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toMatchObject({ error: { code: "FORBIDDEN" } });
  });
});
