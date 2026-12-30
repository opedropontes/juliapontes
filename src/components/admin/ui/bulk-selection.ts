/** Helpers puros (sem React) de seleção múltipla para listagens do Estúdio. */

/**
 * Alterna a presença de um id no conjunto de selecionados, sem mutar o original.
 *
 * @param current - Conjunto atual de ids selecionados.
 * @param id - Id a adicionar (se ausente) ou remover (se presente).
 * @returns Novo `Set` com o id alternado.
 *
 * @example
 * toggleId(new Set<string>(), "x"); // Set { "x" }
 */
export function toggleId(current: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(current);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/**
 * Marca ou desmarca todos os ids visíveis (página/busca atual), preservando os demais selecionados.
 *
 * @param current - Conjunto atual de ids selecionados.
 * @param visible - Ids visíveis na listagem corrente.
 * @param checked - `true` adiciona os visíveis; `false` remove apenas os visíveis.
 * @returns Novo `Set` resultante.
 *
 * @example
 * toggleAll(new Set(["fora"]), ["a", "b"], true); // Set { "fora", "a", "b" }
 */
export function toggleAll(current: ReadonlySet<string>, visible: readonly string[], checked: boolean): Set<string> {
  const next = new Set(current);
  for (const id of visible) {
    if (checked) next.add(id);
    else next.delete(id);
  }
  return next;
}

/**
 * Descarta do conjunto os ids que não estão mais visíveis na página/busca atual.
 *
 * @param current - Conjunto atual de ids selecionados.
 * @param visible - Ids visíveis na listagem corrente.
 * @returns Novo `Set` contendo apenas ids presentes em `visible`.
 *
 * @example
 * pruneSelection(new Set(["a", "x"]), ["a", "b"]); // Set { "a" }
 */
export function pruneSelection(current: ReadonlySet<string>, visible: readonly string[]): Set<string> {
  const allowed = new Set(visible);
  return new Set([...current].filter((id) => allowed.has(id)));
}

/**
 * Indica se todos os ids visíveis estão selecionados (lista vazia nunca conta como "todos").
 *
 * @param current - Conjunto atual de ids selecionados.
 * @param visible - Ids visíveis na listagem corrente.
 * @returns `true` se `visible` não é vazio e todo id visível está em `current`.
 *
 * @example
 * allSelected(new Set(["a"]), ["a"]); // true
 */
export function allSelected(current: ReadonlySet<string>, visible: readonly string[]): boolean {
  return visible.length > 0 && visible.every((id) => current.has(id));
}
