import { describe, expect, it } from "vitest";
import {
  abcQuerySchema,
  adminSubscriptionsListQuerySchema,
  parseReportQueryFromSearchParams,
  reportExportKindSchema,
  reportExportQuerySchema,
  reportPeriodSchema,
  reportQuerySchema,
} from "@/application/contracts/admin-reports.contracts";

function params(record: Record<string, string>) {
  const sp = new URLSearchParams(record);
  return { get: (name: string) => sp.get(name) };
}

describe("Contratos Zod dos relatórios comerciais (ADR-0015 §2)", () => {
  it("reportPeriodSchema aceita os 6 presets e coage quarter/month/year de query string", () => {
    expect(reportPeriodSchema.safeParse({ preset: "current_month" }).success).toBe(true);
    expect(reportPeriodSchema.safeParse({ preset: "previous_month" }).success).toBe(true);
    expect(reportPeriodSchema.safeParse({ preset: "last_90_days" }).success).toBe(true);

    const quarter = reportPeriodSchema.safeParse({ preset: "quarter", quarter: "3", year: "2026" });
    expect(quarter.success && quarter.data).toEqual({ preset: "quarter", quarter: 3, year: 2026 });

    const month = reportPeriodSchema.safeParse({ preset: "month", month: 2, year: 2026 });
    expect(month.success && month.data).toEqual({ preset: "month", month: 2, year: 2026 });

    const custom = reportPeriodSchema.safeParse({
      preset: "custom",
      from: "2026-12-10T00:00:00.000Z",
      to: "2026-12-20T23:59:59.999Z",
    });
    expect(custom.success).toBe(true);
  });

  it("reportPeriodSchema rejeita preset desconhecido, faixas inválidas e chaves extras", () => {
    expect(reportPeriodSchema.safeParse({ preset: "last_7_days" }).success).toBe(false);
    expect(reportPeriodSchema.safeParse({}).success).toBe(false);
    expect(reportPeriodSchema.safeParse({ preset: "quarter", quarter: 0, year: 2026 }).success).toBe(false);
    expect(reportPeriodSchema.safeParse({ preset: "quarter", quarter: 5, year: 2026 }).success).toBe(false);
    expect(reportPeriodSchema.safeParse({ preset: "quarter", quarter: 1, year: 1999 }).success).toBe(false);
    expect(reportPeriodSchema.safeParse({ preset: "month", month: 13, year: 2026 }).success).toBe(false);
    expect(reportPeriodSchema.safeParse({ preset: "month", month: 1, year: 2101 }).success).toBe(false);
    expect(reportPeriodSchema.safeParse({ preset: "current_month", year: 2026 }).success).toBe(false);
    expect(
      reportPeriodSchema.safeParse({ preset: "previous_month", from: "2026-12-01T00:00:00.000Z" }).success,
    ).toBe(false);
    expect(
      reportPeriodSchema.safeParse({ preset: "quarter", quarter: 1, year: 2026, extra: true }).success,
    ).toBe(false);
  });

  it("custom exige datetimes ISO válidos e to estritamente depois de from", () => {
    expect(
      reportPeriodSchema.safeParse({ preset: "custom", from: "2026-12-10", to: "2026-12-20" }).success,
    ).toBe(false);
    expect(
      reportPeriodSchema.safeParse({
        preset: "custom",
        from: "2026-12-20T00:00:00.000Z",
        to: "2026-12-10T00:00:00.000Z",
      }).success,
    ).toBe(false);
    expect(
      reportPeriodSchema.safeParse({
        preset: "custom",
        from: "2026-12-10T00:00:00.000Z",
        to: "2026-12-10T00:00:00.000Z",
      }).success,
    ).toBe(false);
    expect(
      reportPeriodSchema.safeParse({
        preset: "custom",
        from: "2026-12-10T00:00:00.000Z",
        to: "2026-12-11T00:00:00.000Z",
        extra: 1,
      }).success,
    ).toBe(false);
  });

  it("reportQuerySchema tem current_month como padrão e valida granularidade/estrito", () => {
    const defaults = reportQuerySchema.parse({});
    expect(defaults).toEqual({ period: { preset: "current_month" } });

    const full = reportQuerySchema.safeParse({
      period: { preset: "month", month: 2, year: 2026 },
      granularity: "week",
    });
    expect(full.success).toBe(true);
    expect(reportQuerySchema.safeParse({ period: { preset: "current_month" }, granularity: "year" }).success).toBe(false);
    expect(reportQuerySchema.safeParse({ period: { preset: "current_month" }, extra: 1 }).success).toBe(false);
  });

  it("abcQuerySchema exige dimension válida e usa current_month como padrão", () => {
    const parsed = abcQuerySchema.parse({ dimension: "product" });
    expect(parsed).toEqual({ dimension: "product", period: { preset: "current_month" } });
    expect(abcQuerySchema.safeParse({}).success).toBe(false);
    expect(abcQuerySchema.safeParse({ dimension: "order" }).success).toBe(false);
    expect(abcQuerySchema.safeParse({ dimension: "customer", extra: true }).success).toBe(false);
  });

  it("reportExportQuerySchema aceita só CSV, valida kinds e usa current_month como padrão", () => {
    expect(reportExportKindSchema.options).toEqual([
      "overview",
      "sales",
      "subscriptions",
      "subscriptions-cohorts",
      "abc-customer",
      "abc-product",
      "coupons",
    ]);
    expect(reportExportQuerySchema.parse({ kind: "abc-product" })).toEqual({
      kind: "abc-product",
      format: "csv",
      period: { preset: "current_month" },
    });
    expect(
      reportExportQuerySchema.safeParse({
        kind: "sales",
        format: "csv",
        period: { preset: "last_90_days" },
        granularity: "month",
      }).success,
    ).toBe(true);
    expect(reportExportQuerySchema.safeParse({ kind: "abc-product", format: "json" }).success).toBe(false);
    expect(reportExportQuerySchema.safeParse({ format: "csv" }).success).toBe(false);
    expect(reportExportQuerySchema.safeParse({ kind: "abc-product", extra: 1 }).success).toBe(false);
  });

  it("parseReportQueryFromSearchParams monta o período a partir da query string", () => {
    const empty = parseReportQueryFromSearchParams(params({}));
    expect(empty.success && empty.data).toEqual({ period: { preset: "current_month" } });

    const quarter = parseReportQueryFromSearchParams(
      params({ preset: "quarter", quarter: "2", year: "2026", granularity: "day" }),
    );
    expect(quarter.success && quarter.data).toEqual({
      period: { preset: "quarter", quarter: 2, year: 2026 },
      granularity: "day",
    });

    const month = parseReportQueryFromSearchParams(params({ preset: "month", month: "2", year: "2026" }));
    expect(month.success && month.data.period).toEqual({ preset: "month", month: 2, year: 2026 });

    const custom = parseReportQueryFromSearchParams(
      params({
        preset: "custom",
        from: "2026-12-10T00:00:00.000Z",
        to: "2026-12-20T23:59:59.999Z",
      }),
    );
    expect(custom.success).toBe(true);

    expect(parseReportQueryFromSearchParams(params({ preset: "quarter", quarter: "9", year: "2026" })).success).toBe(false);
    expect(parseReportQueryFromSearchParams(params({ preset: "quarter" })).success).toBe(false);
    expect(parseReportQueryFromSearchParams(params({ preset: "custom", from: "2026-12-10T00:00:00.000Z" })).success).toBe(false);
    expect(parseReportQueryFromSearchParams(params({ granularity: "fortnight" })).success).toBe(false);
    expect(parseReportQueryFromSearchParams(params({ preset: "weekly" })).success).toBe(false);
  });

  it("adminSubscriptionsListQuerySchema valida status, busca e paginação", () => {
    expect(adminSubscriptionsListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    const withStatus = adminSubscriptionsListQuerySchema.parse({
      status: "CANCELED",
      q: " maria ",
      page: "3",
      pageSize: "50",
    });
    expect(withStatus).toEqual({ status: "CANCELED", q: "maria", page: 3, pageSize: 50 });
    expect(adminSubscriptionsListQuerySchema.safeParse({ status: "DELETED" }).success).toBe(false);
    expect(adminSubscriptionsListQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(adminSubscriptionsListQuerySchema.safeParse({ q: "a".repeat(121) }).success).toBe(false);
    expect(adminSubscriptionsListQuerySchema.safeParse({ extra: 1 }).success).toBe(false);
  });
});
