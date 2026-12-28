import { pctOf } from "./report-metrics";

/**
 * Classificação da Curva ABC (ADR-0015 §3): ordena por receita decrescente e usa o acumulado
 * **anterior** ao item para definir a classe — `A` enquanto o acumulado anterior é < 80% do
 * total, `B` enquanto é < 95%, `C` no restante. Assim a classe A fecha exatamente em 80% (ou
 * no mínimo de entidades necessárias para atingi-lo, quando um único item já passa de 80%).
 */

/** Classe ABC de uma entidade (cliente ou produto). */
export type AbcClass = "A" | "B" | "C";

/** Limite (em % da receita total) do acumulado que fecha a classe A. */
export const ABC_CLASS_A_LIMIT_PCT = 80;
/** Limite (em % da receita total) do acumulado que fecha a classe B. */
export const ABC_CLASS_B_LIMIT_PCT = 95;

/** Entidade de entrada da Curva ABC (id + receita + pedidos no período). */
export interface AbcCurveInputEntity {
  readonly id: string;
  readonly revenueCents: number;
  readonly ordersCount: number;
}

/** Item classificado da Curva ABC. */
export interface AbcCurveItem {
  readonly rank: number;
  readonly id: string;
  readonly revenueCents: number;
  readonly ordersCount: number;
  readonly sharePct: number;
  readonly cumulativePct: number;
  readonly abcClass: AbcClass;
}

/** Resumo por classe (sempre as três classes, mesmo com contagem zero). */
export interface AbcClassSummary {
  readonly abcClass: AbcClass;
  readonly entitiesCount: number;
  readonly revenueCents: number;
  readonly sharePct: number;
}

/** Resultado completo da Curva ABC (total + itens ordenados + resumo por classe). */
export interface AbcCurveResult {
  readonly totalRevenueCents: number;
  readonly items: readonly AbcCurveItem[];
  readonly classes: readonly AbcClassSummary[];
}

/**
 * Monta a Curva ABC de um conjunto de entidades (clientes ou produtos).
 *
 * Regras: entidades sem receita positiva são ignoradas; ordenação por receita decrescente com
 * desempate por `id` ascendente (determinístico); `sharePct` e `cumulativePct` arredondados em
 * 2 casas; classe definida pelo acumulado **antes** do item (`< 80%` → A, `< 95%` → B, resto C).
 *
 * @param entities Entidades com receita e contagem de pedidos do período.
 * @returns Total, itens ranqueados/classificados e resumo por classe.
 * @throws Nunca lança.
 * @example
 * const curve = buildAbcCurve([
 *   { id: "a", revenueCents: 800, ordersCount: 8 },
 *   { id: "b", revenueCents: 150, ordersCount: 2 },
 *   { id: "c", revenueCents: 50, ordersCount: 1 },
 * ]);
 * curve.items.map((i) => i.abcClass); // ["A", "B", "C"]
 * curve.totalRevenueCents; // 1000
 */
export function buildAbcCurve(entities: readonly AbcCurveInputEntity[]): AbcCurveResult {
  const positive = entities
    .filter((entity) => entity.revenueCents > 0)
    .slice()
    .sort((a, b) => b.revenueCents - a.revenueCents || a.id.localeCompare(b.id));

  const totalRevenueCents = positive.reduce((sum, entity) => sum + entity.revenueCents, 0);
  if (totalRevenueCents <= 0) {
    return Object.freeze({
      totalRevenueCents: 0,
      items: [] as readonly AbcCurveItem[],
      classes: (["A", "B", "C"] as const).map((abcClass) =>
        Object.freeze({ abcClass, entitiesCount: 0, revenueCents: 0, sharePct: 0 }),
      ),
    });
  }

  const totalsByClass: Record<AbcClass, { entitiesCount: number; revenueCents: number }> = {
    A: { entitiesCount: 0, revenueCents: 0 },
    B: { entitiesCount: 0, revenueCents: 0 },
    C: { entitiesCount: 0, revenueCents: 0 },
  };

  let running = 0;
  const items: AbcCurveItem[] = positive.map((entity, index) => {
    const runningBefore = running;
    const abcClass: AbcClass =
      runningBefore * 100 < ABC_CLASS_A_LIMIT_PCT * totalRevenueCents
        ? "A"
        : runningBefore * 100 < ABC_CLASS_B_LIMIT_PCT * totalRevenueCents
          ? "B"
          : "C";
    running += entity.revenueCents;
    totalsByClass[abcClass].entitiesCount += 1;
    totalsByClass[abcClass].revenueCents += entity.revenueCents;
    return Object.freeze({
      rank: index + 1,
      id: entity.id,
      revenueCents: entity.revenueCents,
      ordersCount: entity.ordersCount,
      sharePct: pctOf(entity.revenueCents, totalRevenueCents),
      cumulativePct: pctOf(running, totalRevenueCents),
      abcClass,
    });
  });

  const classes = (["A", "B", "C"] as const).map((abcClass) =>
    Object.freeze({
      abcClass,
      entitiesCount: totalsByClass[abcClass].entitiesCount,
      revenueCents: totalsByClass[abcClass].revenueCents,
      sharePct: pctOf(totalsByClass[abcClass].revenueCents, totalRevenueCents),
    }),
  );

  return Object.freeze({
    totalRevenueCents,
    items: Object.freeze(items),
    classes: Object.freeze(classes),
  });
}
