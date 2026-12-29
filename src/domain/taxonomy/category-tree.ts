/**
 * Funções puras da árvore de categorias (categoria com uma única mãe; issue #109).
 */

/** Consulta o `parentId` atual de uma categoria (retorna `null`/`undefined` se não existir). */
export type CategoryParentLookup = (categoryId: string) => string | null | undefined;

/**
 * Indica se definir `parentId` como mãe de `categoryId` criaria um ciclo na árvore
 * (categoria como mãe de si mesma ou movida para uma descendente sua).
 *
 * @param categoryId Categoria que está sendo movida.
 * @param parentId Nova mãe desejada (`null` = mover para a raiz).
 * @param parentOf Lookup que devolve o `parentId` atual de qualquer categoria.
 * @returns `true` quando o movimento formaria ciclo; `false` quando é seguro.
 * @throws Nunca lança — laços pré-existentes no lookup são interrompidos por um conjunto de visitados.
 * @example
 * const parentOf = (id: string) => ({ raiz: null, filho: "raiz" } as Record<string, string | null>)[id];
 * wouldCreateCategoryCycle("raiz", "filho", parentOf); // true (filho é descendente de raiz)
 * wouldCreateCategoryCycle("filho", null, parentOf); // false (vai para a raiz)
 */
export function wouldCreateCategoryCycle(
  categoryId: string,
  parentId: string | null,
  parentOf: CategoryParentLookup,
): boolean {
  if (parentId === null) return false;
  const visited = new Set<string>();
  let cursor: string | null | undefined = parentId;
  while (cursor !== null && cursor !== undefined) {
    if (cursor === categoryId) return true;
    if (visited.has(cursor)) return false;
    visited.add(cursor);
    cursor = parentOf(cursor) ?? null;
  }
  return false;
}

/** Campos mínimos de uma categoria para montar a árvore visual. */
export interface CategoryTreeNode {
  readonly id: string;
  readonly parentId: string | null;
  readonly position: number;
  readonly namePt: string;
}

/** Categoria achatada em ordem de árvore com sua profundidade (0 = raiz). */
export interface FlatCategoryNode<T extends CategoryTreeNode> {
  readonly category: T;
  readonly depth: number;
}

/**
 * Achata categorias em ordem de árvore (mãe seguida de suas filhas por posição/nome),
 * devolvendo a profundidade de cada uma para indentação visual. Órfãs e ciclos
 * pré-existentes viram raízes para que nenhuma categoria desapareça.
 *
 * @param categories Categorias do snapshot (qualquer ordem).
 * @returns Lista em ordem de árvore, cada item com `category` e `depth`.
 * @throws Nunca lança — cada categoria é visitada no máximo uma vez.
 * @example
 * flattenCategoryTree([
 *   { id: "b", parentId: null, position: 2, namePt: "B" },
 *   { id: "a", parentId: null, position: 1, namePt: "A" },
 *   { id: "a1", parentId: "a", position: 1, namePt: "A1" },
 * ]).map((n) => [n.category.id, n.depth]); // [["a", 0], ["a1", 1], ["b", 0]]
 */
export function flattenCategoryTree<T extends CategoryTreeNode>(
  categories: readonly T[],
): readonly FlatCategoryNode<T>[] {
  const byId = new Map<string, T>();
  for (const category of categories) byId.set(category.id, category);

  const childrenByParent = new Map<string | null, T[]>();
  for (const category of categories) {
    const parentKey =
      category.parentId !== null && category.parentId !== category.id && byId.has(category.parentId)
        ? category.parentId
        : null;
    const siblings = childrenByParent.get(parentKey);
    if (siblings) siblings.push(category);
    else childrenByParent.set(parentKey, [category]);
  }
  for (const siblings of childrenByParent.values()) {
    siblings.sort(
      (a, b) =>
        a.position - b.position || (a.namePt < b.namePt ? -1 : a.namePt > b.namePt ? 1 : 0),
    );
  }

  const flat: FlatCategoryNode<T>[] = [];
  const visited = new Set<string>();
  const visit = (category: T, depth: number): void => {
    if (visited.has(category.id)) return;
    visited.add(category.id);
    flat.push({ category, depth });
    for (const child of childrenByParent.get(category.id) ?? []) visit(child, depth + 1);
  };

  for (const root of childrenByParent.get(null) ?? []) visit(root, 0);
  for (const category of categories) {
    if (!visited.has(category.id)) visit(category, 0);
  }
  return flat;
}
