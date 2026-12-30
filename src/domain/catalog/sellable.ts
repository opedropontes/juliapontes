import type { ProductSellableType } from "./types";

/** Tipos de entidade vendável aceitos por `products.sellable_type` (ordem do enum do banco). */
export const PRODUCT_SELLABLE_TYPES: readonly ProductSellableType[] = [
  "MATERIAL",
  "LESSON",
  "COURSE",
  "FORMATION",
  "LIVE_CLASS",
  "SUBSCRIPTION_PLAN",
  "LESSON_PACK_101",
];

/**
 * Indica se o tipo vendável é configurado no próprio produto (sem entidade alvo no banco):
 * planos de assinatura e pacotes de aulas 1-a-1 não têm `sellable_id`.
 *
 * @param type Tipo de entidade vendável.
 * @returns `true` para `SUBSCRIPTION_PLAN` e `LESSON_PACK_101`.
 * @throws Nunca lança.
 * @example
 * isConfigOnlySellableType("LESSON_PACK_101"); // => true
 */
export function isConfigOnlySellableType(type: ProductSellableType): boolean {
  return type === "SUBSCRIPTION_PLAN" || type === "LESSON_PACK_101";
}

/**
 * Indica se o tipo depende de entidade que ainda não foi liberada para venda pelo Estúdio:
 * `FORMATION` segue pendente; `LIVE_CLASS` foi liberado na Fase 7 (M5 — `juliapontes#119`,
 * tabela `live_classes`), então a validação de existência acontece no repositório.
 * A validação falha fechado (`422`) enquanto o tipo estiver pendente.
 *
 * @param type Tipo de entidade vendável.
 * @returns `true` apenas para `FORMATION`.
 * @throws Nunca lança.
 * @example
 * isPendingSellableType("FORMATION"); // => true
 * isPendingSellableType("LIVE_CLASS"); // => false
 */
export function isPendingSellableType(type: ProductSellableType): boolean {
  return type === "FORMATION";
}
