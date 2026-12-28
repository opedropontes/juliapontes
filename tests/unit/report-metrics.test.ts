import { describe, expect, it } from "vitest";
import {
  averageCents,
  buildMetricValue,
  computeDeltaPct,
  pctOf,
} from "@/domain/admin/report-metrics";

describe("Métricas de relatório — Δ%, percentuais e ticket médio (ADR-0015 §2)", () => {
  it("computeDeltaPct: ((valor − anterior) / anterior) × 100 arredondado em 2 casas", () => {
    expect(computeDeltaPct(150, 100)).toBe(50);
    expect(computeDeltaPct(80, 100)).toBe(-20);
    expect(computeDeltaPct(0, 100)).toBe(-100);
    expect(computeDeltaPct(1, 3)).toBe(-66.67);
    expect(computeDeltaPct(224, 100)).toBe(124);
  });

  it("computeDeltaPct é null quando o período anterior é zero ou inválido", () => {
    expect(computeDeltaPct(50, 0)).toBeNull();
    expect(computeDeltaPct(0, 0)).toBeNull();
    expect(computeDeltaPct(50, -10)).toBeNull();
    expect(computeDeltaPct(Number.NaN, 10)).toBeNull();
    expect(computeDeltaPct(10, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("buildMetricValue devolve { value, previous, deltaPct } congelado", () => {
    const metric = buildMetricValue(150, 100);
    expect(metric).toEqual({ value: 150, previous: 100, deltaPct: 50 });
    expect(Object.isFrozen(metric)).toBe(true);
    expect(buildMetricValue(10, 0)).toEqual({ value: 10, previous: 0, deltaPct: null });
  });

  it("pctOf: percentual com 2 casas e 0 quando o denominador é zero/negativo", () => {
    expect(pctOf(25, 100)).toBe(25);
    expect(pctOf(1, 3)).toBe(33.33);
    expect(pctOf(999, 1000)).toBe(99.9);
    expect(pctOf(10, 0)).toBe(0);
    expect(pctOf(10, -5)).toBe(0);
    expect(pctOf(5, 7)).toBe(71.43);
  });

  it("averageCents: ticket médio inteiro em centavos e 0 quando não há itens", () => {
    expect(averageCents(1000, 3)).toBe(333);
    expect(averageCents(99_700, 5)).toBe(19_940);
    expect(averageCents(1000, 0)).toBe(0);
    expect(averageCents(0, 0)).toBe(0);
  });
});
