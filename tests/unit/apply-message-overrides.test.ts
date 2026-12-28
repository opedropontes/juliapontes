import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { applyMessageOverrides } from "@/i18n/apply-overrides";

const REPO_ROOT = resolve(import.meta.dirname, "../..");

describe("applyMessageOverrides — overrides de textos da UI (item 3 do PO)", () => {
  const base = {
    nav: { catalog: "Cursos & Materiais", nested: { deep: "valor" } },
    footer: { bio: "Bio padrão" },
  };

  it("substitui folha string aninhada e preserva o restante do dicionário", () => {
    const out = applyMessageOverrides(base, {
      "nav.catalog": "Cursos e Materiais",
      "nav.nested.deep": "novo",
      "footer.bio": "Bio nova",
    });

    expect(out).toEqual({
      nav: { catalog: "Cursos e Materiais", nested: { deep: "novo" } },
      footer: { bio: "Bio nova" },
    });
  });

  it("não muta o dicionário base", () => {
    applyMessageOverrides(base, { "nav.catalog": "Alterado" });
    expect(base.nav.catalog).toBe("Cursos & Materiais");
  });

  it("ignora chave inexistente, caminho que atravessa não-objeto e valor vazio/whitespace", () => {
    const out = applyMessageOverrides(base, {
      "nav.inexistente": "x",
      "nav.catalog.sub": "x",
      "nao.existe.leaf": "x",
      "nav.catalog": "   ",
      "footer.bio": "",
      "": "x",
    });

    expect(out).toEqual(base);
  });

  it("ignora tentativa de sobrescrever um nó que não é string (objeto/array)", () => {
    const withArray = { nav: { catalog: "ok" }, list: ["a", "b"] };
    const out = applyMessageOverrides(withArray, { nav: "não pode", "list.0": "x" });
    expect(out.nav).toEqual({ catalog: "ok" });
    expect(out.list).toEqual(["a", "b"]);
  });

  it("está ligado ao request config do next-intl com fallback do repositório", () => {
    const request = readFileSync(resolve(REPO_ROOT, "src/i18n/request.ts"), "utf8");
    expect(request).toContain("applyMessageOverrides");
    expect(request).toContain("loadSiteTextOverrides");
  });
});
