import { describe, expect, it } from "vitest";
import {
  flattenCategoryTree,
  wouldCreateCategoryCycle,
  type CategoryTreeNode,
} from "@/domain/taxonomy/category-tree";

/**
 * Monta um lookup `parentOf` a partir de um mapa id → parentId, imitando o repositório.
 *
 * @example
 * const parentOf = parentLookup({ a: null, b: "a" });
 * parentOf("b"); // "a"
 */
function parentLookup(map: Readonly<Record<string, string | null>>) {
  return (id: string): string | null | undefined =>
    Object.prototype.hasOwnProperty.call(map, id) ? map[id] : undefined;
}

describe("wouldCreateCategoryCycle — integridade da árvore de categorias (issue #109)", () => {
  it("raiz (parentId null) nunca cria ciclo", () => {
    const parentOf = parentLookup({ a: "b", b: null });
    expect(wouldCreateCategoryCycle("a", null, parentOf)).toBe(false);
  });

  it("categoria como mãe de si mesma → ciclo", () => {
    const parentOf = parentLookup({ a: null });
    expect(wouldCreateCategoryCycle("a", "a", parentOf)).toBe(true);
  });

  it("mover para o filho direto → ciclo", () => {
    const parentOf = parentLookup({ root: null, child: "root" });
    expect(wouldCreateCategoryCycle("root", "child", parentOf)).toBe(true);
  });

  it("mover para descendente distante (neto/bisneto) → ciclo", () => {
    const parentOf = parentLookup({
      a: null,
      b: "a",
      c: "b",
      d: "c",
    });
    expect(wouldCreateCategoryCycle("a", "d", parentOf)).toBe(true);
    expect(wouldCreateCategoryCycle("b", "d", parentOf)).toBe(true);
  });

  it("mover para irmão, tio ou outra raiz → permitido", () => {
    const parentOf = parentLookup({
      a: null,
      b: null,
      a1: "a",
      a2: "a",
      a1x: "a1",
      b1: "b",
    });
    expect(wouldCreateCategoryCycle("a1", "a2", parentOf)).toBe(false);
    expect(wouldCreateCategoryCycle("a1x", "a2", parentOf)).toBe(false);
    expect(wouldCreateCategoryCycle("a1x", "b1", parentOf)).toBe(false);
    expect(wouldCreateCategoryCycle("a", "b", parentOf)).toBe(false);
  });

  it("mãe inexistente no lookup não cria ciclo", () => {
    const parentOf = parentLookup({ a: null });
    expect(wouldCreateCategoryCycle("a", "fantasma", parentOf)).toBe(false);
  });

  it("cadeia com laço pré-existente não entra em loop infinito", () => {
    const parentOf = parentLookup({ x: null, loopA: "loopB", loopB: "loopA" });
    expect(wouldCreateCategoryCycle("x", "loopA", parentOf)).toBe(false);
  });
});

describe("flattenCategoryTree — ordem hierárquica para exibição em árvore", () => {
  const node = (
    id: string,
    parentId: string | null,
    position: number,
    namePt = id,
  ): CategoryTreeNode => ({ id, parentId, position, namePt });

  it("lista vazia devolve lista vazia", () => {
    expect(flattenCategoryTree([])).toEqual([]);
  });

  it("ordena raízes por posição e filhos logo abaixo da mãe, com profundidade", () => {
    const flat = flattenCategoryTree([
      node("raiz-b", null, 2),
      node("filho-2", "raiz-a", 2),
      node("neto", "filho-1", 1),
      node("raiz-a", null, 1),
      node("filho-1", "raiz-a", 1),
    ]);
    expect(flat.map((row) => [row.category.id, row.depth])).toEqual([
      ["raiz-a", 0],
      ["filho-1", 1],
      ["neto", 2],
      ["filho-2", 1],
      ["raiz-b", 0],
    ]);
  });

  it("órfã (mãe ausente) aparece como raiz", () => {
    const flat = flattenCategoryTree([node("orfa", "nao-existe", 1), node("raiz", null, 2)]);
    expect(flat.map((row) => [row.category.id, row.depth])).toEqual([
      ["orfa", 0],
      ["raiz", 0],
    ]);
  });

  it("ciclo pré-existente não some com categorias nem entra em loop", () => {
    const flat = flattenCategoryTree([node("a", "b", 1), node("b", "a", 2), node("c", null, 3)]);
    expect(flat).toHaveLength(3);
    expect(new Set(flat.map((row) => row.category.id))).toEqual(new Set(["a", "b", "c"]));
  });
});
