import { describe, expect, it } from "vitest";
import {
  NAV_GROUPS_STORAGE_KEY,
  activeNavGroupId,
  parseCollapsedGroups,
  setNavGroupCollapsed,
  toggleNavGroup,
} from "@/components/admin/ui/admin-nav-accordion";

const GROUPS = [
  {
    id: "overview",
    items: [
      { key: "overview", href: "/admin" },
      { key: "messages", href: "/admin/mensagens" },
    ],
  },
  {
    id: "teaching",
    items: [
      { key: "materials", href: "/admin/ensino/materiais" },
      { key: "courses", href: "/admin/ensino/cursos" },
      { key: "assessments", href: "/admin/ensino/quizzes" },
    ],
  },
  { id: "site", items: [{ key: "articles", href: "/admin/site/artigos" }] },
] as const;

describe("Accordion da sidebar do Estúdio — helpers puros (Fase B2, #122)", () => {
  it("usa a chave de localStorage jp_admin_nav_groups_v1", () => {
    expect(NAV_GROUPS_STORAGE_KEY).toBe("jp_admin_nav_groups_v1");
  });

  it("parseCollapsedGroups ignora JSON inválido, listas e valores não booleanos", () => {
    expect(parseCollapsedGroups(null)).toEqual({});
    expect(parseCollapsedGroups("{oops")).toEqual({});
    expect(parseCollapsedGroups(JSON.stringify(["teaching"]))).toEqual({});
    expect(
      parseCollapsedGroups(JSON.stringify({ teaching: true, site: "yes", overview: false })),
    ).toEqual({ teaching: true });
  });

  it("toggleNavGroup colapsa e expande sem mutar a entrada nem guardar valores falsos", () => {
    const collapsed = toggleNavGroup({}, "teaching");
    expect(collapsed).toEqual({ teaching: true });

    const reopened = toggleNavGroup(collapsed, "teaching");
    expect(reopened).toEqual({});

    // A entrada original permanece intacta (estado imutável para o React).
    expect(collapsed).toEqual({ teaching: true });
  });

  it("setNavGroupCollapsed define o estado explícito preservando os outros grupos", () => {
    const two = setNavGroupCollapsed({ site: true }, "teaching", true);
    expect(two).toEqual({ site: true, teaching: true });
    expect(setNavGroupCollapsed(two, "teaching", false)).toEqual({ site: true });
    expect(setNavGroupCollapsed(two, "site", false)).toEqual({ teaching: true });
  });

  it("activeNavGroupId localiza o grupo pela seção atual, pelo href exato e por rotas filhas", () => {
    expect(activeNavGroupId(GROUPS, "materials", "/admin/ensino/materiais")).toBe("teaching");
    expect(activeNavGroupId(GROUPS, "desconhecida", "/admin/ensino/quizzes")).toBe("teaching");
    expect(activeNavGroupId(GROUPS, "desconhecida", "/admin/ensino/cursos/01950300-abc")).toBe(
      "teaching",
    );
    expect(activeNavGroupId(GROUPS, "messages", "/admin/mensagens")).toBe("overview");
    expect(activeNavGroupId(GROUPS, "overview", "/admin")).toBe("overview");
  });

  it("activeNavGroupId não trata /admin como prefixo de qualquer rota e devolve null quando nada casa", () => {
    expect(activeNavGroupId(GROUPS, "desconhecida", "/admin/rota-inexistente")).toBeNull();
    expect(activeNavGroupId([], "overview", "/admin")).toBeNull();
  });
});
