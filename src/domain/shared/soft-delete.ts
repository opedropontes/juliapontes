import type { LanguageLevel } from "@/domain/catalog/types";
import type { CefrLevel } from "@/domain/taxonomy/types";

export const CEFR_ORDER: readonly CefrLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

const DEL_SLUG_MARKER = /--del-[a-z0-9]{4,12}$/iu;
const DEL_CODE_MARKER = /__DEL_[A-Z0-9]{4,12}$/u;

/**
 * Adiciona sufixo determinístico ao slug no soft delete para liberar o endereço original
 * imediatamente para reutilização sem quebrar índices únicos (ADR-0010).
 */
export function tombstoneSlug(slug: string, entityId: string): string {
  const base = slug.replace(DEL_SLUG_MARKER, "");
  const suffix = entityId.replaceAll("-", "").slice(-8).toLowerCase() || "deleted1";
  const maxBaseLen = Math.max(1, 100 - (`--del-${suffix}`).length);
  return `${base.slice(0, maxBaseLen)}--del-${suffix}`;
}

/**
 * Remove o sufixo de soft delete para restaurar o slug original (ou cria variante segura
 * quando o endereço original já foi reutilizado por outro item ativo).
 */
export function restoreSlugCandidate(tombstonedSlug: string, entityId: string, isOriginalTaken: boolean): string {
  const original = tombstonedSlug.replace(DEL_SLUG_MARKER, "");
  if (!isOriginalTaken) return original;
  const shortTag = entityId.replaceAll("-", "").slice(-4).toLowerCase() || "rest";
  const maxBaseLen = Math.max(1, 100 - (`-restaurado-${shortTag}`).length);
  return `${original.slice(0, maxBaseLen)}-restaurado-${shortTag}`;
}

/**
 * Libera o código de cupom na exclusão lógica (soft delete) preservando o histórico de pedidos.
 */
export function tombstoneCouponCode(code: string, entityId: string): string {
  const base = code.replace(DEL_CODE_MARKER, "");
  const suffix = entityId.replaceAll("-", "").slice(-6).toUpperCase() || "DEL001";
  return `${base.slice(0, Math.max(1, 32 - (`__DEL_${suffix}`).length))}__DEL_${suffix}`;
}

/**
 * Restaura o código original do cupom (ou gera variante segura se já estiver em uso).
 */
export function restoreCouponCodeCandidate(
  tombstonedCode: string,
  entityId: string,
  isOriginalTaken: boolean,
): string {
  const original = tombstonedCode.replace(DEL_CODE_MARKER, "");
  if (!isOriginalTaken) return original;
  const shortTag = entityId.replaceAll("-", "").slice(-4).toUpperCase() || "R001";
  return `${original.slice(0, Math.max(1, 32 - (`_${shortTag}`).length))}_${shortTag}`;
}

/**
 * Normaliza e ordena uma lista de níveis CEFR em ordem canônica (`A1` → `C2`), sem duplicatas.
 * Lista vazia representa "Todos os níveis".
 */
export function normalizeCefrLevels(levels: readonly string[] | null | undefined): readonly CefrLevel[] {
  if (!levels || levels.length === 0) return [];
  const valid = new Set(levels.filter((l): l is CefrLevel => CEFR_ORDER.includes(l as CefrLevel)));
  return CEFR_ORDER.filter((lvl) => valid.has(lvl));
}

/**
 * Deriva o enum legado `language_level` (`A1..C1 | ALL`) a partir da lista CEFR multiselect.
 */
export function deriveLegacyLanguageLevel(levels: readonly CefrLevel[]): LanguageLevel {
  if (levels.length === 1) {
    const only = levels[0]!;
    if (only === "A1" || only === "A2" || only === "B1" || only === "B2" || only === "C1") {
      return only;
    }
  }
  return "ALL";
}

/**
 * Formata lista CEFR para exibição humana concisa (`"A1–A2"`, `"B1, C1"`, ou `allLevelsLabel`).
 */
export function formatCourseCefrLevelsLabel(
  levels: readonly CefrLevel[],
  allLevelsLabel: string,
): string {
  const sorted = normalizeCefrLevels(levels);
  if (sorted.length === 0 || sorted.length === CEFR_ORDER.length) {
    return allLevelsLabel;
  }
  if (sorted.length === 1) return sorted[0]!;
  const indices = sorted.map((l) => CEFR_ORDER.indexOf(l));
  const contiguous = indices.every((idx, pos) => pos === 0 || idx === indices[pos - 1]! + 1);
  return contiguous ? `${sorted[0]}–${sorted[sorted.length - 1]}` : sorted.join(", ");
}
