import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildAdminNavGroups, type AdminNavLabels } from "@/components/admin/admin-nav";

const ADMIN_APP_DIR = resolve(import.meta.dirname, "../../src/app/[locale]/admin");

const L: AdminNavLabels = {
  headings: {
    overview: "Visão geral",
    teaching: "Ensino",
    site: "Site",
    commercial: "Comercial",
    marketing: "Marketing",
    settings: "Configurações",
  },
  dashboard: "Painel do Dia",
  agenda: "Agenda",
  messages: "Mensagens",
  reports: "Relatórios",
  formations: "Formação",
  courses: "Cursos",
  modules: "Módulos",
  lessons: "Aulas",
  materials: "Material de Apoio",
  assessments: "Quiz / Lista de Exercícios",
  questions: "Perguntas",
  live101: "Aulas 101",
  liveClasses: "Aulas Ao Vivo",
  articles: "Artigos",
  pages: "Páginas",
  media: "Mídia",
  newsletter: "Newsletter",
  appearance: "Aparência",
  clients: "Clientes",
  products: "Produtos",
  commercialRules: "Condições Comerciais",
  orders: "Pedidos",
  subscriptions: "Assinaturas",
  leads: "Leads",
  coupons: "Cupons",
  campaigns: "Campanhas",
  adminUsers: "Usuários do admin",
  integrations: "Integrações",
  whatsappContact: "WhatsApp e Contato",
  activityLog: "Registro de Atividades",
  taxonomy: "Taxonomia",
  settingsGeneral: "Gerais",
  corrections: "Correções",
  comments: "Comentários",
};

const hrefs = (groups: ReturnType<typeof buildAdminNavGroups>) => groups.map((g) => g.items.map((i) => i.href));
const allItems = (groups: ReturnType<typeof buildAdminNavGroups>) => groups.flatMap((g) => g.items);

describe("admin-nav v3 — árvore do Estúdio", () => {
  it("ADMIN: 6 grupos na ordem Visão geral → Ensino → Site → Comercial → Marketing → Configurações", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    expect(groups.map((g) => g.id)).toEqual([
      "overview",
      "teaching",
      "site",
      "commercial",
      "marketing",
      "settings",
    ]);
    expect(groups.map((g) => g.heading)).toEqual([
      "Visão geral",
      "Ensino",
      "Site",
      "Comercial",
      "Marketing",
      "Configurações",
    ]);
  });

  it("ADMIN: itens de cada grupo (v3) — sem Área Gratuita e sem Listas separadas", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    expect(hrefs(groups)).toEqual([
      ["/admin", "/admin/agenda", "/admin/mensagens", "/admin/relatorios"],
      [
        "/admin/ensino/formacoes",
        "/admin/ensino/cursos",
        "/admin/ensino/modulos",
        "/admin/ensino/aulas",
        "/admin/ensino/materiais",
        "/admin/ensino/quizzes",
        "/admin/ensino/perguntas",
        "/admin/ensino/aulas-101",
        "/admin/ensino/aulas-ao-vivo",
        "/admin/ensino/correcoes",
        "/admin/ensino/comentarios",
      ],
      [
        "/admin/site/artigos",
        "/admin/site/paginas",
        "/admin/site/midia",
        "/admin/site/newsletter",
        "/admin/site/aparencia",
      ],
      [
        "/admin/comercial/clientes",
        "/admin/comercial/produtos",
        "/admin/comercial/condicoes",
        "/admin/comercial/pedidos",
        "/admin/comercial/assinaturas",
      ],
      ["/admin/comercial/leads", "/admin/comercial/cupons", "/admin/comercial/campanhas"],
      [
        "/admin/usuarios",
        "/admin/integracoes",
        "/admin/whatsapp-contato",
        "/admin/registro-atividades",
        "/admin/configuracoes/taxonomia",
        "/admin/gerais",
      ],
    ]);
  });

  it("grupo Marketing existe e Área Gratuita / Listas de Exercício saíram do menu", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    const marketing = groups.find((g) => g.id === "marketing");
    expect(marketing?.heading).toBe("Marketing");
    expect(marketing?.items.map((i) => i.key)).toEqual(["leads", "coupons", "campaigns"]);

    const keys = allItems(groups).map((i) => i.key);
    expect(keys).not.toContain("freeArea");
    expect(keys).not.toContain("exerciseLists");
  });

  it("assessments unifica Quiz e Lista de Exercícios em /admin/ensino/quizzes", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    const assessments = allItems(groups).find((i) => i.key === "assessments");
    expect(assessments?.href).toBe("/admin/ensino/quizzes");
    expect(assessments?.label).toBe("Quiz / Lista de Exercícios");
  });

  it("Aparência e Taxonomia ficam sem subitens; Configurações tem heading próprio e rotas novas", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    const items = allItems(groups);
    expect(items.find((i) => i.key === "appearance")?.children).toBeUndefined();
    expect(items.find((i) => i.key === "taxonomy")?.children).toBeUndefined();
    expect(groups.find((g) => g.id === "settings")?.heading).toBe("Configurações");
    expect(items.find((i) => i.key === "whatsappContact")?.href).toBe("/admin/whatsapp-contato");
    expect(items.find((i) => i.key === "activityLog")?.href).toBe("/admin/registro-atividades");
    expect(items.find((i) => i.key === "taxonomy")?.href).toBe("/admin/configuracoes/taxonomia");
    expect(items.find((i) => i.key === "settingsGeneral")?.href).toBe("/admin/gerais");
  });

  it("EDITOR: subconjunto — Visão geral, Ensino, Site", () => {
    const groups = buildAdminNavGroups({ role: "EDITOR", labels: L });
    expect(groups.map((g) => g.id)).toEqual(["overview", "teaching", "site"]);
    expect(hrefs(groups)).toEqual([
      ["/admin"],
      ["/admin/ensino/aulas", "/admin/ensino/comentarios", "/admin/ensino/correcoes"],
      [
        "/admin/site/artigos",
        "/admin/site/paginas",
        "/admin/site/midia",
        "/admin/site/newsletter",
        "/admin/site/aparencia",
      ],
    ]);
  });

  it("badge de pendências só no item Cursos quando pendingCoursesCount > 0", () => {
    const withBadge = buildAdminNavGroups({ role: "ADMIN", labels: L, pendingCoursesCount: 3 });
    expect(allItems(withBadge).find((i) => i.key === "courses")?.badge).toBe(3);
    expect(allItems(withBadge).filter((i) => i.badge !== undefined)).toHaveLength(1);
    const noBadge = buildAdminNavGroups({ role: "ADMIN", labels: L, pendingCoursesCount: 0 });
    expect(allItems(noBadge).every((i) => i.badge === undefined)).toBe(true);
  });

  it("badge de não lidas no item Mensagens quando unreadMessagesCount > 0", () => {
    const withUnread = buildAdminNavGroups({ role: "ADMIN", labels: L, unreadMessagesCount: 4 });
    expect(allItems(withUnread).find((i) => i.key === "messages")?.badge).toBe(4);
    const zero = buildAdminNavGroups({ role: "ADMIN", labels: L, unreadMessagesCount: 0 });
    expect(allItems(zero).find((i) => i.key === "messages")?.badge).toBeUndefined();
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
