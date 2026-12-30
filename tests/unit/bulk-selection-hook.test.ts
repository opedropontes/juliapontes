import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Harness mínimo de `useState` (sem DOM/testing-library no repo): cada chamada a
 * `render(visibleIds)` simula uma nova renderização consumindo os mesmos slots de estado.
 */
const store = vi.hoisted(() => ({ slots: [] as unknown[], cursor: 0 }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T,>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] => {
      const index = store.cursor;
      store.cursor += 1;
      if (store.slots.length <= index) {
        store.slots[index] = typeof initial === "function" ? (initial as () => T)() : initial;
      }
      const setState = (next: T | ((prev: T) => T)): void => {
        const prev = store.slots[index] as T;
        store.slots[index] = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      };
      return [store.slots[index] as T, setState];
    },
  };
});

import { useBulkSelection } from "@/components/admin/ui/useBulkSelection";

/** Executa o hook como se fosse uma renderização do componente da listagem. */
function render(visibleIds: readonly string[]) {
  store.cursor = 0;
  // eslint-disable-next-line react-hooks/rules-of-hooks -- harness simula renderizações com useState falso (repo sem DOM/testing-library)
  return useBulkSelection(visibleIds);
}

const PAGE = ["a", "b", "c"] as const;

describe("useBulkSelection — contrato do hook de seleção múltipla (issue #121)", () => {
  beforeEach(() => {
    store.slots = [];
    store.cursor = 0;
  });

  it("inicia vazio: count 0, selectedIds vazio, nada selecionado e allSelected false", () => {
    const sel = render(PAGE);
    expect(sel.selectedIds).toEqual([]);
    expect(sel.count).toBe(0);
    expect(sel.isSelected("a")).toBe(false);
    expect(sel.allSelected).toBe(false);
  });

  it("toggle adiciona e remove um id e isSelected acompanha o estado", () => {
    render(PAGE).toggle("a");
    let sel = render(PAGE);
    expect(sel.selectedIds).toEqual(["a"]);
    expect(sel.count).toBe(1);
    expect(sel.isSelected("a")).toBe(true);
    expect(sel.isSelected("b")).toBe(false);

    sel.toggle("a");
    sel = render(PAGE);
    expect(sel.selectedIds).toEqual([]);
    expect(sel.count).toBe(0);
  });

  it("toggleAll marca todos os visíveis, allSelected só fica true com a página inteira e desmarca", () => {
    let sel = render(PAGE);
    sel.toggle("a");
    sel = render(PAGE);
    expect(sel.allSelected).toBe(false);

    sel.toggleAll(true);
    sel = render(PAGE);
    expect(sel.selectedIds).toEqual(["a", "b", "c"]);
    expect(sel.allSelected).toBe(true);

    sel.toggleAll(false);
    sel = render(PAGE);
    expect(sel.selectedIds).toEqual([]);
    expect(sel.allSelected).toBe(false);
  });

  it("clear zera a seleção", () => {
    let sel = render(PAGE);
    sel.toggle("a");
    sel = render(PAGE);
    sel.toggle("b");
    sel = render(PAGE);
    expect(sel.count).toBe(2);

    sel.clear();
    sel = render(PAGE);
    expect(sel.selectedIds).toEqual([]);
    expect(sel.count).toBe(0);
    expect(sel.allSelected).toBe(false);
  });

  it("descarta ids fora da página/busca atual e não os ressuscita quando a lista volta a crescer", () => {
    let sel = render(["a", "x"]);
    sel.toggle("a");
    sel = render(["a", "x"]);
    sel.toggle("x");
    sel = render(["a", "x"]);
    expect(sel.count).toBe(2);

    // Busca/paginação filtrou: só "a" está visível agora.
    sel = render(["a"]);
    expect(sel.selectedIds).toEqual(["a"]);
    expect(sel.count).toBe(1);
    expect(sel.isSelected("x")).toBe(false);
    expect(sel.allSelected).toBe(true);

    // Próxima ação grava o conjunto já podado — "x" não volta ao limpar o filtro.
    sel.toggle("a");
    sel = render(["a", "x"]);
    expect(sel.selectedIds).toEqual([]);
    expect(sel.count).toBe(0);
  });

  it("página vazia nunca conta como 'todos selecionados' e mantém count 0", () => {
    const sel = render([]);
    expect(sel.allSelected).toBe(false);
    expect(sel.count).toBe(0);
  });
});
