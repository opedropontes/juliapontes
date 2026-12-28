/**
 * Cálculo puro de métricas comparadas (`value × previous × Δ%`) usado por todos os
 * relatórios comerciais (ADR-0015 §2).
 */

/** Métrica comparada: valor atual, valor do período de comparação e variação percentual. */
export interface ReportMetricValue {
  readonly value: number;
  readonly previous: number;
  readonly deltaPct: number | null;
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Calcula a variação percentual `((valor − anterior) / anterior) × 100`, arredondada em
 * 2 casas. Devolve `null` quando o valor anterior não é positivo (a UI exibe "—").
 *
 * @param current Valor do período atual.
 * @param previous Valor do período de comparação.
 * @returns Variação percentual ou `null` quando `previous <= 0`/não finito.
 * @throws Nunca lança.
 * @example
 * computeDeltaPct(150, 100); // 50
 * computeDeltaPct(50, 0); // null
 */
export function computeDeltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) {
    return null;
  }
  return roundTwoDecimals(((current - previous) / previous) * 100);
}

/**
 * Monta o objeto comparado de uma métrica (`value`, `previous`, `deltaPct`) já congelado.
 *
 * @param value Valor do período atual.
 * @param previous Valor do período de comparação.
 * @returns Métrica comparada imutável.
 * @throws Nunca lança.
 * @example
 * buildMetricValue(150, 100); // { value: 150, previous: 100, deltaPct: 50 }
 */
export function buildMetricValue(value: number, previous: number): ReportMetricValue {
  return Object.freeze({ value, previous, deltaPct: computeDeltaPct(value, previous) });
}

/**
 * Percentual `numerador / denominador × 100` com 2 casas; devolve `0` quando o denominador
 * é zero/negativo (evita divisão por zero em períodos sem dados).
 *
 * @param numerator Parte (ex.: receita do produto, pedidos pagos).
 * @param denominator Total (ex.: receita total, pedidos criados).
 * @returns Percentual entre parênteses decimais, ou `0`.
 * @throws Nunca lança.
 * @example
 * pctOf(5, 7); // 71.43
 */
export function pctOf(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return 0;
  }
  return roundTwoDecimals((numerator / denominator) * 100);
}

/**
 * Ticket médio em centavos (`total / contagem` arredondado ao centavo); devolve `0` quando
 * a contagem é zero (evita `NaN`/`Infinity` no JSON).
 *
 * @param totalCents Total arrecadado em centavos.
 * @param count Quantidade de pedidos/itens.
 * @returns Média inteira em centavos.
 * @throws Nunca lança.
 * @example
 * averageCents(1000, 3); // 333
 */
export function averageCents(totalCents: number, count: number): number {
  if (!Number.isFinite(totalCents) || !Number.isFinite(count) || count <= 0) return 0;
  return Math.round(totalCents / count);
}
