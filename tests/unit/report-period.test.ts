import { describe, expect, it } from "vitest";
import {
  REPORT_PERIOD_LABEL_KEYS,
  resolveReportPeriods,
  type ReportPeriodInput,
} from "@/domain/admin/report-period";

const NOW = new Date("2026-12-28T12:00:00.000Z");
const iso = (date: Date): string => date.toISOString();

function resolve(input: ReportPeriodInput, now: Date = NOW) {
  return resolveReportPeriods(input, now);
}

describe("resolveReportPeriods — períodos comparados (ADR-0015)", () => {
  it("current_month (padrão): 1º dia do mês → agora × mesmo trecho do mês anterior", () => {
    const res = resolve({ preset: "current_month" });
    expect(res.preset).toBe("current_month");
    expect(iso(res.current.from)).toBe("2026-12-01T00:00:00.000Z");
    expect(iso(res.current.to)).toBe("2026-12-28T12:00:00.000Z");
    expect(res.current.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.currentMonth);
    expect(iso(res.comparison.from)).toBe("2026-11-01T00:00:00.000Z");
    expect(iso(res.comparison.to)).toBe("2026-11-28T12:00:00.000Z");
    expect(res.comparison.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.previousMonth);
    expect(res.granularity).toBe("day");
  });

  it("previous_month: mês anterior fechado × mês retrasado fechado", () => {
    const res = resolve({ preset: "previous_month" });
    expect(iso(res.current.from)).toBe("2026-11-01T00:00:00.000Z");
    expect(iso(res.current.to)).toBe("2026-11-30T23:59:59.999Z");
    expect(iso(res.comparison.from)).toBe("2026-10-01T00:00:00.000Z");
    expect(iso(res.comparison.to)).toBe("2026-10-31T23:59:59.999Z");
    expect(res.current.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.previousMonth);
    expect(res.comparison.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.twoMonthsAgo);
    expect(res.granularity).toBe("day");
  });

  it("last_90_days: janela de 90 dias × 90 dias imediatamente anteriores", () => {
    const res = resolve({ preset: "last_90_days" });
    expect(iso(res.current.from)).toBe("2026-09-29T12:00:00.000Z");
    expect(iso(res.current.to)).toBe("2026-12-28T12:00:00.000Z");
    expect(iso(res.comparison.from)).toBe("2026-07-01T12:00:00.000Z");
    expect(iso(res.comparison.to)).toBe("2026-09-29T11:59:59.999Z");
    expect(res.current.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.last90Days);
    expect(res.comparison.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.previous90Days);
    expect(res.granularity).toBe("week");
  });

  it("quarter: trimestre informado × mesmo trimestre do ano anterior", () => {
    const q1 = resolve({ preset: "quarter", quarter: 1, year: 2026 });
    expect(iso(q1.current.from)).toBe("2026-01-01T00:00:00.000Z");
    expect(iso(q1.current.to)).toBe("2026-03-31T23:59:59.999Z");
    expect(iso(q1.comparison.from)).toBe("2025-01-01T00:00:00.000Z");
    expect(iso(q1.comparison.to)).toBe("2025-03-31T23:59:59.999Z");
    expect(q1.current.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.quarter);
    expect(q1.comparison.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.previousYearQuarter);
    expect(q1.granularity).toBe("week");

    const q4 = resolve({ preset: "quarter", quarter: 4, year: 2026 });
    expect(iso(q4.current.from)).toBe("2026-10-01T00:00:00.000Z");
    expect(iso(q4.current.to)).toBe("2026-12-31T23:59:59.999Z");
    expect(iso(q4.comparison.from)).toBe("2025-10-01T00:00:00.000Z");
    expect(iso(q4.comparison.to)).toBe("2025-12-31T23:59:59.999Z");
  });

  it("month: mês informado × mesmo mês do ano anterior (fevereiro e bissexto)", () => {
    const feb = resolve({ preset: "month", month: 2, year: 2026 });
    expect(iso(feb.current.from)).toBe("2026-02-01T00:00:00.000Z");
    expect(iso(feb.current.to)).toBe("2026-02-28T23:59:59.999Z");
    expect(iso(feb.comparison.from)).toBe("2025-02-01T00:00:00.000Z");
    expect(iso(feb.comparison.to)).toBe("2025-02-28T23:59:59.999Z");
    expect(feb.current.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.month);
    expect(feb.comparison.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.previousYearMonth);
    expect(feb.granularity).toBe("day");

    const leap = resolve({ preset: "month", month: 2, year: 2024 });
    expect(iso(leap.current.to)).toBe("2024-02-29T23:59:59.999Z");
    expect(iso(leap.comparison.to)).toBe("2023-02-28T23:59:59.999Z");
  });

  it("custom: intervalo informado × período imediatamente anterior de mesma duração", () => {
    const res = resolve({
      preset: "custom",
      from: new Date("2026-12-10T00:00:00.000Z"),
      to: new Date("2026-12-20T23:59:59.999Z"),
    });
    expect(iso(res.current.from)).toBe("2026-12-10T00:00:00.000Z");
    expect(iso(res.current.to)).toBe("2026-12-20T23:59:59.999Z");
    expect(iso(res.comparison.from)).toBe("2026-11-29T00:00:00.000Z");
    expect(iso(res.comparison.to)).toBe("2026-12-09T23:59:59.999Z");
    expect(res.current.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.custom);
    expect(res.comparison.labelKey).toBe(REPORT_PERIOD_LABEL_KEYS.previousPeriod);
    expect(res.granularity).toBe("day");
  });

  it("clamp: dia 31 cuja comparação tem menos dias cai no último dia do mês anterior", () => {
    const res = resolve({ preset: "current_month" }, new Date("2026-03-31T12:00:00.000Z"));
    expect(iso(res.current.from)).toBe("2026-03-01T00:00:00.000Z");
    expect(iso(res.current.to)).toBe("2026-03-31T12:00:00.000Z");
    expect(iso(res.comparison.from)).toBe("2026-02-01T00:00:00.000Z");
    expect(iso(res.comparison.to)).toBe("2026-02-28T12:00:00.000Z");
  });

  it("virada de ano: janeiro compara com dezembro do ano anterior", () => {
    const jan = new Date("2026-01-15T00:00:00.000Z");
    const cur = resolve({ preset: "current_month" }, jan);
    expect(iso(cur.current.from)).toBe("2026-01-01T00:00:00.000Z");
    expect(iso(cur.comparison.from)).toBe("2025-12-01T00:00:00.000Z");
    expect(iso(cur.comparison.to)).toBe("2025-12-15T00:00:00.000Z");

    const prev = resolve({ preset: "previous_month" }, jan);
    expect(iso(prev.current.from)).toBe("2025-12-01T00:00:00.000Z");
    expect(iso(prev.current.to)).toBe("2025-12-31T23:59:59.999Z");
    expect(iso(prev.comparison.from)).toBe("2025-11-01T00:00:00.000Z");
    expect(iso(prev.comparison.to)).toBe("2025-11-30T23:59:59.999Z");
  });

  it("granularidade derivada: day ≤ 62 dias, week ≤ 180, month acima", () => {
    const custom = (from: string, to: string) =>
      resolve({ preset: "custom", from: new Date(from), to: new Date(to) });

    expect(
      custom("2026-01-01T00:00:00.000Z", "2026-03-03T23:59:59.999Z").granularity,
    ).toBe("day"); // 62 dias
    expect(
      custom("2026-01-01T00:00:00.000Z", "2026-03-04T23:59:59.999Z").granularity,
    ).toBe("week"); // 63 dias
    expect(
      custom("2026-01-01T00:00:00.000Z", "2026-06-29T23:59:59.999Z").granularity,
    ).toBe("week"); // 180 dias
    expect(
      custom("2026-01-01T00:00:00.000Z", "2026-06-30T23:59:59.999Z").granularity,
    ).toBe("month"); // 181 dias
  });

  it("rejeita custom com to ≤ from, trimestre/mês fora da faixa e datas inválidas", () => {
    expect(() =>
      resolve({
        preset: "custom",
        from: new Date("2026-12-20T00:00:00.000Z"),
        to: new Date("2026-12-10T00:00:00.000Z"),
      }),
    ).toThrow(RangeError);
    expect(() =>
      resolve({ preset: "custom", from: new Date("2026-12-10T00:00:00.000Z"), to: new Date("2026-12-10T00:00:00.000Z") }),
    ).toThrow(RangeError);
    expect(() => resolve({ preset: "quarter", quarter: 0, year: 2026 })).toThrow(RangeError);
    expect(() => resolve({ preset: "quarter", quarter: 5, year: 2026 })).toThrow(RangeError);
    expect(() => resolve({ preset: "month", month: 13, year: 2026 })).toThrow(RangeError);
    expect(() => resolve({ preset: "month", month: 2, year: 1999 })).toThrow(RangeError);
    expect(() =>
      resolve({ preset: "custom", from: new Date("inválida"), to: new Date("2026-12-10T00:00:00.000Z") }),
    ).toThrow(RangeError);
  });
});
