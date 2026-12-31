// Spec: docs/specs/0001-estudio-v3-fase-f-aparencia-menu.md
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { upsertNavigationItemContractSchema } from "@/application/contracts/admin.contracts";
import { buildPublicNavigation } from "@/domain/content/navigation";
import type { PublicNavigationLink } from "@/domain/content/types";
import { navigationItems } from "@/infrastructure/db/schema";

/** Linha de `navigation_items` no contrato alvo: flags de exibição + visibilidade/posição. */
interface NavigationFlagRow {
  readonly id: string;
  readonly href: string;
  readonly label: string;
  readonly showInHeader: boolean;
  readonly showInFooter: boolean;
  readonly isVisible: boolean;
  readonly position: number;
}

/**
 * Monta o menu público a partir de linhas com `showInHeader`/`showInFooter`.
 * O cast mantém o arquivo compilando no ciclo RED, antes de o domínio adotar as flags.
 *
 * @param rows Linhas no contrato alvo da spec (`showInHeader`/`showInFooter`/`isVisible`/`position`).
 * @returns O menu público montado por `buildPublicNavigation`.
 * @throws Nunca lança.
 * @example
 * buildNav([{ id: "a", href: "/cursos", label: "Cursos", showInHeader: true, showInFooter: false, isVisible: true, position: 1 }]);
 */
function buildNav(rows: readonly NavigationFlagRow[]) {
  return buildPublicNavigation(rows as unknown as Parameters<typeof buildPublicNavigation>[0]);
}

/**
 * Extrai os ids dos links vindos do banco (ignora o fallback padrão).
 *
 * @param links Links do header/footer devolvidos por `buildPublicNavigation`.
 * @returns Ids dos itens que não são fallback.
 * @throws Nunca lança.
 * @example
 * dbIds([{ source: "db", id: "a", href: "/cursos", label: "Cursos" }]); // => ["a"]
 */
function dbIds(links: readonly PublicNavigationLink[]): readonly string[] {
  return links.flatMap((link) => (link.source === "db" ? [link.id] : []));
}

/**
 * Indica se todos os links são o fallback padrão (`DEFAULT_NAVIGATION_LINKS`).
 *
 * @param links Links do header/footer devolvidos por `buildPublicNavigation`.
 * @returns `true` quando nenhum item do banco está presente.
 * @throws Nunca lança.
 * @example
 * usesOnlyFallback(buildPublicNavigation([]).header); // => true
 */
function usesOnlyFallback(links: readonly PublicNavigationLink[]): boolean {
  return links.every((link) => link.source === "default");
}

describe("FR-001 — schema Drizzle de navigation_items com flags de exibição", () => {
  it("substitui a coluna area por showInHeader/showInFooter boolean NOT NULL", () => {
    const columns = getTableColumns(navigationItems) as unknown as Record<
      string,
      { readonly name: string; readonly dataType: string; readonly notNull: boolean }
    >;

    expect(columns).not.toHaveProperty("area");
    expect(Object.values(columns).map((column) => column.name)).not.toContain("area");
    expect(columns.showInHeader?.name).toBe("show_in_header");
    expect(columns.showInHeader?.dataType).toBe("boolean");
    expect(columns.showInHeader?.notNull).toBe(true);
    expect(columns.showInFooter?.name).toBe("show_in_footer");
    expect(columns.showInFooter?.dataType).toBe("boolean");
    expect(columns.showInFooter?.notNull).toBe(true);
  });
});

describe("FR-002 — buildPublicNavigation monta header/footer pelas flags (showInHeader/showInFooter/isVisible)", () => {
  it("item só no cabeçalho aparece no header e não no footer (footer cai no fallback)", () => {
    const nav = buildNav([
      {
        id: "header-only",
        href: "/sobre",
        label: "Sobre",
        showInHeader: true,
        showInFooter: false,
        isVisible: true,
        position: 1,
      },
    ]);

    expect(dbIds(nav.header)).toEqual(["header-only"]);
    expect(usesOnlyFallback(nav.footer)).toBe(true);
  });

  it("item só no rodapé aparece no footer e não no header (header cai no fallback)", () => {
    const nav = buildNav([
      {
        id: "footer-only",
        href: "/contato",
        label: "Contato",
        showInHeader: false,
        showInFooter: true,
        isVisible: true,
        position: 1,
      },
    ]);

    expect(usesOnlyFallback(nav.header)).toBe(true);
    expect(dbIds(nav.footer)).toEqual(["footer-only"]);
  });

  it("item com ambas as flags aparece nos dois menus", () => {
    const nav = buildNav([
      {
        id: "both",
        href: "/cursos",
        label: "Cursos",
        showInHeader: true,
        showInFooter: true,
        isVisible: true,
        position: 1,
      },
    ]);

    expect(dbIds(nav.header)).toEqual(["both"]);
    expect(dbIds(nav.footer)).toEqual(["both"]);
  });

  it("item com isVisible=false não aparece em nenhum menu mesmo com as duas flags ligadas", () => {
    const nav = buildNav([
      {
        id: "hidden",
        href: "/gratis",
        label: "Grátis",
        showInHeader: true,
        showInFooter: true,
        isVisible: false,
        position: 1,
      },
      {
        id: "visible",
        href: "/blog",
        label: "Blog",
        showInHeader: true,
        showInFooter: true,
        isVisible: true,
        position: 2,
      },
    ]);

    expect(dbIds(nav.header)).toEqual(["visible"]);
    expect(dbIds(nav.footer)).toEqual(["visible"]);
  });

  it("ordena header e footer por position, mesmo recebendo as linhas fora de ordem", () => {
    const nav = buildNav([
      {
        id: "second",
        href: "/blog",
        label: "Blog",
        showInHeader: true,
        showInFooter: true,
        isVisible: true,
        position: 20,
      },
      {
        id: "first",
        href: "/sobre",
        label: "Sobre",
        showInHeader: true,
        showInFooter: true,
        isVisible: true,
        position: 10,
      },
    ]);

    expect(dbIds(nav.header)).toEqual(["first", "second"]);
    expect(dbIds(nav.footer)).toEqual(["first", "second"]);
  });
});

describe("FR-003 — contrato do item de menu (POST /api/admin/navigation) com flags Cabeçalho/Rodapé", () => {
  const base = {
    href: "/cursos",
    labelPt: "Cursos",
    labelIt: "Corsi",
    position: 2,
    isVisible: true,
  } as const;

  it("aceita item só no cabeçalho, só no rodapé ou nos dois", () => {
    const onlyHeader = upsertNavigationItemContractSchema.safeParse({
      ...base,
      showInHeader: true,
      showInFooter: false,
    });
    expect(onlyHeader.success).toBe(true);
    if (onlyHeader.success) {
      expect(onlyHeader.data).toMatchObject({ showInHeader: true, showInFooter: false });
    }

    const onlyFooter = upsertNavigationItemContractSchema.safeParse({
      ...base,
      showInHeader: false,
      showInFooter: true,
    });
    expect(onlyFooter.success).toBe(true);
    if (onlyFooter.success) {
      expect(onlyFooter.data).toMatchObject({ showInHeader: false, showInFooter: true });
    }

    expect(
      upsertNavigationItemContractSchema.safeParse({
        ...base,
        showInHeader: true,
        showInFooter: true,
      }).success,
    ).toBe(true);
  });

  it("rejeita showInHeader=false + showInFooter=false pelo campo da flag (não como chave desconhecida)", () => {
    const parsed = upsertNavigationItemContractSchema.safeParse({
      ...base,
      showInHeader: false,
      showInFooter: false,
    });

    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const codes = parsed.error.issues.map((issue) => issue.code);
    expect(codes).not.toContain("unrecognized_keys");
    expect(codes).not.toContain("invalid_type");
    expect(
      parsed.error.issues.some((issue) =>
        issue.path.some((segment) => segment === "showInHeader" || segment === "showInFooter"),
      ),
    ).toBe(true);
  });
});
