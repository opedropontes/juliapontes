import { describe, expect, it } from "vitest";
import {
  DEFAULT_NAVIGATION_LINKS,
  buildPublicNavigation,
  isSafeNavigationHref,
} from "@/domain/content/navigation";

describe("buildPublicNavigation — menus do cabeçalho/rodapé (item 3 do PO)", () => {
  it("cai no fallback padrão (chaves de nav.*) quando a tabela está vazia", () => {
    const nav = buildPublicNavigation([]);

    expect(DEFAULT_NAVIGATION_LINKS).toHaveLength(5);
    expect(nav.header).toEqual([
      { source: "default", href: "/sobre", labelKey: "about" },
      { source: "default", href: "/cursos", labelKey: "catalog" },
      { source: "default", href: "/gratis", labelKey: "freeArea" },
      { source: "default", href: "/blog", labelKey: "blog" },
      { source: "default", href: "/contato", labelKey: "contact" },
    ]);
    expect(nav.footer).toEqual(nav.header);
  });

  it("usa os itens do banco pelas flags showInHeader/showInFooter, preservando ordem e rótulo resolvido no locale", () => {
    const nav = buildPublicNavigation([
      {
        id: "a",
        href: "/cursos",
        label: "Corsi",
        showInHeader: true,
        showInFooter: false,
        isVisible: true,
        position: 1,
      },
      {
        id: "b",
        href: "https://exemplo.test/guia",
        label: "Guida",
        showInHeader: true,
        showInFooter: false,
        isVisible: true,
        position: 2,
      },
      {
        id: "c",
        href: "/ajuda",
        label: "Aiuto",
        showInHeader: false,
        showInFooter: true,
        isVisible: true,
        position: 3,
      },
    ]);

    expect(nav.header).toEqual([
      { source: "db", id: "a", href: "/cursos", label: "Corsi" },
      { source: "db", id: "b", href: "https://exemplo.test/guia", label: "Guida" },
    ]);
    expect(nav.footer).toEqual([{ source: "db", id: "c", href: "/ajuda", label: "Aiuto" }]);
  });

  it("mantém o fallback individualmente no menu sem itens do banco", () => {
    const nav = buildPublicNavigation([
      {
        id: "a",
        href: "/cursos",
        label: "Cursos",
        showInHeader: true,
        showInFooter: false,
        isVisible: true,
        position: 1,
      },
    ]);

    expect(nav.header).toEqual([{ source: "db", id: "a", href: "/cursos", label: "Cursos" }]);
    expect(nav.footer.map((link) => link.source)).toEqual([
      "default",
      "default",
      "default",
      "default",
      "default",
    ]);
  });

  it("descarta hrefs inseguros vindos do banco (defesa em profundidade) e cai no fallback se sobrar vazio", () => {
    const nav = buildPublicNavigation([
      {
        id: "x",
        href: "javascript:alert(1)",
        label: "X",
        showInHeader: true,
        showInFooter: false,
        isVisible: true,
        position: 1,
      },
      {
        id: "y",
        href: "//evil.test",
        label: "Y",
        showInHeader: false,
        showInFooter: true,
        isVisible: true,
        position: 2,
      },
      {
        id: "z",
        href: "/ajuda",
        label: "Aiuto",
        showInHeader: false,
        showInFooter: true,
        isVisible: true,
        position: 3,
      },
    ]);

    expect(nav.header.every((link) => link.source === "default")).toBe(true);
    expect(nav.footer).toEqual([{ source: "db", id: "z", href: "/ajuda", label: "Aiuto" }]);
  });
});

describe("isSafeNavigationHref — destinos permitidos no menu (item 3 do PO)", () => {
  it("aceita caminhos internos relativos e URLs https, e rejeita schemes/perigos", () => {
    for (const href of ["/cursos", "/blog/artigo?x=1#topo", "https://exemplo.test/guia"]) {
      expect(isSafeNavigationHref(href), href).toBe(true);
    }
    for (const href of [
      "javascript:alert(1)",
      "//evil.test",
      "ftp://x",
      "/com espaço",
      "texto",
      "http://exemplo.test",
      "https://exemplo.test/\n",
    ]) {
      expect(isSafeNavigationHref(href), href).toBe(false);
    }
  });
});