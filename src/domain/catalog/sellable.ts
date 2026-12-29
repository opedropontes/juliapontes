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
 * Indica se o tipo depende de entidade que ainda não existe no schema (Fases 6/7 do plano):
 * `FORMATION` (tabela `formations`, M2) e `LIVE_CLASS` (tabela `live_classes`, M5).
 * A validação falha fechado (`422`) até a fase dona criar a tabela.
 *
 * @param type Tipo de entidade vendável.
 * @returns `true` para `FORMATION` e `LIVE_CLASS`.
 * @throws Nunca lança.
 * @example
 * isPendingSellableType("FORMATION"); // => true
 */
export function isPendingSellableType(type: ProductSellableType): boolean {
  return type === "FORMATION" || type === "LIVE_CLASS";
}
