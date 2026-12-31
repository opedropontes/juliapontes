import type { SupportedLocale } from "@/domain/identity/types";
import { flattenCategoryTree } from "@/domain/taxonomy/category-tree";
import type { CategoryRecord } from "@/domain/taxonomy/types";

/**
 * Opção de categoria renderizada no seletor múltiplo em árvore (Estúdio IA v2, fase 6b —
 * `juliapontes#117`): rótulo no locale atual e profundidade para indentação visual.
 */
export interface CategorySelectOption {
  readonly id: string;
  readonly label: string;
  readonly depth: number;
}

/**
 * Escolhe o nome bilíngue de um item de taxonomia no locale da interface, com fallback para o
 * outro idioma quando um deles estiver vazio.
 *
 * @param pt Nome em Português.
 * @param it Nome em Italiano.
 * @param locale Idioma da interface (`pt` | `it`).
 * @returns Nome no locale pedido ou, se vazio, o do outro idioma.
 * @throws Nunca lança.
 * @example
 * taxonomyLabel("Gramática", "Grammatica", "it"); // => "Grammatica"
 * taxonomyLabel("Gramática", "", "it"); // => "Gramática"
 */
export function taxonomyLabel(pt: string, it: string, locale: SupportedLocale): string {
  const primary = (locale === "it" ? it : pt).trim();
  const fallback = (locale === "it" ? pt : it).trim();
  return primary || fallback;
}

/**
 * Achata as categorias em ordem de árvore (mãe → filhas por posição/nome), ignorando as
 * soft-deleted, e devolve `id`, rótulo do locale e profundidade para o seletor múltiplo.
 *
 * @param categories Categorias do snapshot de taxonomia (qualquer ordem).
 * @param locale Idioma da interface (`pt` | `it`).
 * @returns Opções em ordem de árvore, com `depth` 0 para raízes.
 * @throws Nunca lança — órfãs e ciclos pré-existentes viram raízes (`flattenCategoryTree`).
 * @example
 * buildCategorySelectOptions(taxonomy.categories, "pt");
 * // => [{ id: "…raiz", label: "Gramática", depth: 0 }, { id: "…filha", label: "Verbos", depth: 1 }]
 */
export function buildCategorySelectOptions(
  categories: readonly CategoryRecord[],
  locale: SupportedLocale,
): readonly CategorySelectOption[] {
  const alive = categories.filter((category) => !category.deletedAt);
  return flattenCategoryTree(alive).map(({ category, depth }) => ({
    id: category.id,
    label: taxonomyLabel(category.namePt, category.nameIt, locale),
    depth,
  }));
}

/**
 * Alterna um id em uma seleção múltipla: remove se já selecionado, acrescenta ao fim caso contrário.
 *
 * @param ids Seleção atual (ordem preservada).
 * @param id Id a alternar.
 * @returns Nova lista (nunca muta a original).
 * @throws Nunca lança.
 * @example
 * toggleSelectedId(["a"], "b"); // => ["a", "b"]
 * toggleSelectedId(["a", "b"], "a"); // => ["b"]
 */
export function toggleSelectedId(ids: readonly string[], id: string): readonly string[] {
  return ids.includes(id) ? ids.filter((current) => current !== id) : [...ids, id];
}

/** Classes estáticas de indentação da árvore (Tailwind precisa ver as classes literais). */
const CATEGORY_INDENT_CLASSES = ["pl-0", "pl-4", "pl-8", "pl-10"] as const;

/**
 * Classe Tailwind de indentação para a profundidade da categoria na árvore (máximo `pl-10`).
 *
 * @param depth Profundidade retornada por `buildCategorySelectOptions` (0 = raiz).
 * @returns Classe utilitária literal (`pl-0`, `pl-4`, `pl-8` ou `pl-10`).
 * @throws Nunca lança.
 * @example
 * categoryIndentClass(1); // => "pl-4"
 */
export function categoryIndentClass(depth: number): string {
  const index = Math.min(Math.max(depth, 0), CATEGORY_INDENT_CLASSES.length - 1);
  return CATEGORY_INDENT_CLASSES[index] ?? "pl-0";
}
