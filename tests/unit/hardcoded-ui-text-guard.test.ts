import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "../..");

function readSource(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

/**
 * Guarda da auditoria de textos hardcoded (item 3 do PO): o cabeçalho e o rodapé não
 * podem voltar a fixar os links do menu em JSX — os itens vêm de `getPublicNavigation`
 * (tabela `navigation_items` com fallback para `nav.*`).
 */
describe("Guarda de textos hardcoded — menus do site público (item 3 do PO)", () => {
  const HEADER = "src/components/editorial/SiteHeader.tsx";
  const FOOTER = "src/components/editorial/SiteFooter.tsx";

  it("SiteHeader/SiteFooter não contêm rótulos de menu literal em JSX", () => {
    const literalLink = />\s*(?:Sobre|Cursos|Cursos & Materiais|Área Gratuita|Blog|Contato)\s*</u;
    expect(readSource(HEADER)).not.toMatch(literalLink);
    expect(readSource(FOOTER)).not.toMatch(literalLink);
  });

  it("SiteHeader/SiteFooter consomem o menu configurável via loadPublicNavigation → getPublicNavigation", () => {
    for (const file of [HEADER, FOOTER]) {
      const source = readSource(file);
      expect(source, `${file} deve importar o carregador do menu configurável`).toContain(
        'from "./public-navigation"',
      );
      expect(source, `${file} deve renderizar o menu carregado`).toContain(
        "loadPublicNavigation(locale)",
      );
    }
    const loader = readSource("src/components/editorial/public-navigation.ts");
    expect(loader, "carregador deve consultar o ContentService").toContain("getPublicNavigation");
    expect(loader, "carregador deve cair no fallback padrão").toContain("buildPublicNavigation");
  });

  it("links padrão apontam para os hrefs do fallback em domain/content/navigation.ts", () => {
    const header = readSource(HEADER);
    expect(header).not.toMatch(/href="\/sobre"/u);
    expect(header).not.toMatch(/href="\/cursos"/u);
  });
});
