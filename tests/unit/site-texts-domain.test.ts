import { describe, expect, it } from "vitest";
import { collectSiteTextLeaves } from "@/domain/content/site-texts";

describe("collectSiteTextLeaves — folhas de mensagens PT/IT (item 3 do PO)", () => {
  it("achata folhas string em ordem alfabética de chave e ignora números/arrays", () => {
    const leaves = collectSiteTextLeaves(
      {
        nav: { catalog: "Cursos", nested: { deep: "x" } },
        meta: { title: "T", count: 3 },
        list: ["a"],
      },
      {
        nav: { catalog: "Corsi", nested: { deep: "y" } },
        meta: { title: "Titolo", count: 4 },
        list: ["b"],
      },
    );

    expect(leaves).toEqual([
      { key: "meta.title", namespace: "meta", pt: "T", it: "Titolo" },
      { key: "nav.catalog", namespace: "nav", pt: "Cursos", it: "Corsi" },
      { key: "nav.nested.deep", namespace: "nav", pt: "x", it: "y" },
    ]);
  });

  it("preenche IT ausente com string vazia (paridade de chaves fica a cargo do teste de i18n)", () => {
    const leaves = collectSiteTextLeaves({ nav: { catalog: "Cursos" } }, {});
    expect(leaves).toEqual([{ key: "nav.catalog", namespace: "nav", pt: "Cursos", it: "" }]);
  });
});
