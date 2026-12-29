import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildAdminNavGroups, type AdminNavLabels } from "@/components/admin/admin-nav";

const ADMIN_APP_DIR = resolve(import.meta.dirname, "../../src/app/[locale]/admin");

const L: AdminNavLabels = {
  headings: { overview: "Visão geral", teaching: "Ensino", site: "Site", commercial: "Comercial", settings: "Configurações" },
  dashboard: "Painel do Dia", messages: "Mensagens", reports: "Relatórios",
  formations: "Formação", courses: "Cursos", modules: "Módulos", lessons: "Aulas",
  materials: "Material de Apoio", exerciseLists: "Lista de Exercício", quizzes: "Quiz",
  questions: "Perguntas", live101: "Aulas 101", liveClasses: "Aulas Ao Vivo",
  articles: "Artigos", pages: "Páginas", newsletter: "Newsletter", appearance: "Aparência",
  menus: "Menus", uiTexts: "Textos da UI", media: "Mídia", freeArea: "Área Gratuita",
  clients: "Clientes", products: "Produtos", commercialRules: "Condições Comerciais",
  campaigns: "Campanhas", coupons: "Cupons", orders: "Pedidos", leads: "Leads", subscriptions: "Assinaturas",
  taxonomy: "Taxonomia", disciplines: "Disciplinas", categories: "Categorias", keywords: "Palavras-chave",
  adminUsers: "Usuários do admin", integrations: "Integrações", settingsGeneral: "Gerais",
  moderation: "Moderação", corrections: "Correções", comments: "Comentários",
};

const hrefs = (groups: ReturnType<typeof buildAdminNavGroups>) => groups.map((g) => g.items.map((i) => i.href));

describe("admin-nav v2 — árvore do Estúdio", () => {
  it("ADMIN: 5 grupos na ordem Visão geral → Ensino → Site → Comercial → Configurações", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    expect(groups.map((g) => g.id)).toEqual(["overview", "teaching", "site", "commercial", "settings"]);
    expect(groups.map((g) => g.heading)).toEqual(["Visão geral", "Ensino", "Site", "Comercial", "Configurações"]);
  });

  it("ADMIN: itens de cada grupo e subitens de Aparência/Taxonomia", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    expect(hrefs(groups)).toEqual([
      ["/admin", "/admin/mensagens", "/admin/relatorios"],
      [
        "/admin/ensino/formacoes", "/admin/ensino/cursos", "/admin/ensino/modulos", "/admin/ensino/aulas",
        "/admin/ensino/materiais", "/admin/ensino/listas", "/admin/ensino/quizzes", "/admin/ensino/perguntas",
        "/admin/ensino/aulas-101", "/admin/ensino/aulas-ao-vivo", "/admin/ensino/correcoes",
        "/admin/ensino/comentarios",
      ],
      ["/admin/site/artigos", "/admin/site/paginas", "/admin/site/newsletter", "/admin/site/aparencia", "/admin/site/midia", "/admin/site/area-gratuita"],
      ["/admin/comercial/clientes", "/admin/comercial/produtos", "/admin/comercial/condicoes", "/admin/comercial/campanhas",
        "/admin/comercial/cupons", "/admin/comercial/pedidos", "/admin/comercial/leads", "/admin/comercial/assinaturas"],
      ["/admin/configuracoes/taxonomia", "/admin/usuarios", "/admin/integracoes", "/admin/configuracoes"],
    ]);
    const appearance = groups[2]?.items.find((i) => i.key === "appearance");
    expect(appearance?.children?.map((c) => [c.href, c.label])).toEqual([
      ["/admin/site/aparencia/menus", "Menus"],
      ["/admin/site/aparencia/textos", "Textos da UI"],
    ]);
    const taxonomy = groups[4]?.items.find((i) => i.key === "taxonomy");
    expect(taxonomy?.children?.map((c) => c.href)).toEqual([
      "/admin/configuracoes/taxonomia/disciplinas",
      "/admin/configuracoes/taxonomia/categorias",
      "/admin/configuracoes/taxonomia/palavras-chave",
    ]);
  });

  it("EDITOR: subconjunto — Visão geral, Ensino, Site", () => {
    const groups = buildAdminNavGroups({ role: "EDITOR", labels: L });
    expect(groups.map((g) => g.id)).toEqual(["overview", "teaching", "site"]);
    expect(hrefs(groups)).toEqual([
      ["/admin"],
      ["/admin/ensino/aulas", "/admin/ensino/comentarios", "/admin/ensino/correcoes"],
      ["/admin/site/artigos", "/admin/site/paginas", "/admin/site/newsletter", "/admin/site/aparencia", "/admin/site/midia", "/admin/site/area-gratuita"],
    ]);
  });

  it("badge de pendências só no item Cursos quando pendingCoursesCount > 0", () => {
    const withBadge = buildAdminNavGroups({ role: "ADMIN", labels: L, pendingCoursesCount: 3 });
    expect(withBadge.flatMap((g) => g.items).find((i) => i.key === "courses")?.badge).toBe(3);
    expect(withBadge.flatMap((g) => g.items).filter((i) => i.badge !== undefined)).toHaveLength(1);
    const noBadge = buildAdminNavGroups({ role: "ADMIN", labels: L, pendingCoursesCount: 0 });
    expect(noBadge.flatMap((g) => g.items).every((i) => i.badge === undefined)).toBe(true);
  });

  it("toda rota da árvore ADMIN (itens e subitens) tem page.tsx canônico no App Router", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    const hrefs = groups.flatMap((g) =>
      g.items.flatMap((i) => [i.href, ...(i.children?.map((c) => c.href) ?? [])]),
    );
    const missing = hrefs.filter(
      (href) => !existsSync(join(ADMIN_APP_DIR, href.replace(/^\/admin\/?/, ""), "page.tsx")),
    );
    expect(missing).toEqual([]);
  });
});
