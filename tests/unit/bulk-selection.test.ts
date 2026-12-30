import { describe, expect, it } from "vitest";
import { allSelected, pruneSelection, toggleAll, toggleId } from "@/components/admin/ui/bulk-selection";

describe("bulk-selection", () => {
  it("toggleId adiciona e remove", () => {
    const a = toggleId(new Set<string>(), "x");
    expect([...a]).toEqual(["x"]);
    expect([...toggleId(a, "x")]).toEqual([]);
  });
  it("toggleAll marca/desmarca só os visíveis e preserva o resto", () => {
    const sel = toggleAll(new Set(["fora"]), ["a", "b"], true);
    expect([...sel].sort()).toEqual(["a", "b", "fora"]);
    expect([...toggleAll(sel, ["a", "b"], false)].sort()).toEqual(["fora"]);
  });
  it("pruneSelection descarta ids fora da página", () => {
    expect([...pruneSelection(new Set(["a", "x"]), ["a", "b"])]).toEqual(["a"]);
  });
  it("allSelected", () => {
    expect(allSelected(new Set(["a"]), ["a"])).toBe(true);
    expect(allSelected(new Set<string>(), [])).toBe(false);
  });
});
