import { describe, expect, it } from "vitest";
import { buildAbcCurve } from "@/domain/admin/abc-curve";

describe("Curva ABC — classificação A ≤ 80% / B ≤ 95% / C (ADR-0015 §3)", () => {
  it("lista vazia ou sem receita devolve totais zero e classes vazias", () => {
    expect(buildAbcCurve([])).toEqual({
      totalRevenueCents: 0,
      items: [],
      classes: [
        { abcClass: "A", entitiesCount: 0, revenueCents: 0, sharePct: 0 },
        { abcClass: "B", entitiesCount: 0, revenueCents: 0, sharePct: 0 },
        { abcClass: "C", entitiesCount: 0, revenueCents: 0, sharePct: 0 },
      ],
    });
    const zeros = buildAbcCurve([
      { id: "x", revenueCents: 0, ordersCount: 2 },
      { id: "y", revenueCents: -50, ordersCount: 1 },
    ]);
    expect(zeros.totalRevenueCents).toBe(0);
    expect(zeros.items).toEqual([]);
  });

  it("classifica por acumulado antes do item: 80/15/4/1 → A, B, C, C", () => {
    const curve = buildAbcCurve([
      { id: "d", revenueCents: 10, ordersCount: 1 },
      { id: "a", revenueCents: 800, ordersCount: 8 },
      { id: "c", revenueCents: 40, ordersCount: 1 },
      { id: "b", revenueCents: 150, ordersCount: 2 },
    ]);

    expect(curve.totalRevenueCents).toBe(1000);
    expect(curve.items.map((i) => [i.rank, i.id, i.revenueCents, i.ordersCount, i.sharePct, i.cumulativePct, i.abcClass])).toEqual([
      [1, "a", 800, 8, 80, 80, "A"],
      [2, "b", 150, 2, 15, 95, "B"],
      [3, "c", 40, 1, 4, 99, "C"],
      [4, "d", 10, 1, 1, 100, "C"],
    ]);
    expect(curve.classes).toEqual([
      { abcClass: "A", entitiesCount: 1, revenueCents: 800, sharePct: 80 },
      { abcClass: "B", entitiesCount: 1, revenueCents: 150, sharePct: 15 },
      { abcClass: "C", entitiesCount: 2, revenueCents: 50, sharePct: 5 },
    ]);
  });

  it("fronteira exata: A fecha em 80% (500+300) e o item seguinte já é B; 95% exato vai para B", () => {
    const curve = buildAbcCurve([
      { id: "p1", revenueCents: 500, ordersCount: 1 },
      { id: "p2", revenueCents: 300, ordersCount: 1 },
      { id: "p3", revenueCents: 200, ordersCount: 1 },
    ]);
    expect(curve.items.map((i) => i.abcClass)).toEqual(["A", "A", "B"]);
    expect(curve.classes[0]).toEqual({ abcClass: "A", entitiesCount: 2, revenueCents: 800, sharePct: 80 });
    expect(curve.classes[1]).toEqual({ abcClass: "B", entitiesCount: 1, revenueCents: 200, sharePct: 20 });

    const at95 = buildAbcCurve([
      { id: "q1", revenueCents: 800, ordersCount: 1 },
      { id: "q2", revenueCents: 150, ordersCount: 1 },
      { id: "q3", revenueCents: 50, ordersCount: 1 },
    ]);
    expect(at95.items.map((i) => i.abcClass)).toEqual(["A", "B", "C"]);
  });

  it("entidade única com 100% da receita é classe A", () => {
    const curve = buildAbcCurve([{ id: "solo", revenueCents: 123_456, ordersCount: 4 }]);
    expect(curve.items).toHaveLength(1);
    expect(curve.items[0]).toMatchObject({
      rank: 1,
      id: "solo",
      sharePct: 100,
      cumulativePct: 100,
      abcClass: "A",
    });
  });

  it("empate de receita ordena por id ascendente (determinístico) e arredonda percentuais em 2 casas", () => {
    const curve = buildAbcCurve([
      { id: "b", revenueCents: 100, ordersCount: 1 },
      { id: "a", revenueCents: 100, ordersCount: 1 },
      { id: "c", revenueCents: 100, ordersCount: 1 },
    ]);
    expect(curve.items.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(curve.items.map((i) => i.sharePct)).toEqual([33.33, 33.33, 33.33]);
    expect(curve.items.map((i) => i.cumulativePct)).toEqual([33.33, 66.67, 100]);
    expect(curve.items.map((i) => i.abcClass)).toEqual(["A", "A", "A"]);
  });
});
