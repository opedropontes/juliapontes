// Spec: docs/specs/0017-estudio-v3-uiux-navegacao.md
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";
import { buildAdminNavGroups, type AdminNavLabels } from "@/components/admin/admin-nav";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const ADMIN_APP_DIR = resolve(import.meta.dirname, "../../src/app/[locale]/admin");
const SHELL_SOURCE = readFileSync(
  join(REPO_ROOT, "src/components/admin/AdminStudioShell.tsx"),
  "utf8",
);

const L: AdminNavLabels = {
  headings: {
    overview: "Visão geral",
    teachingContent: "Conteúdo",
    teachingAssessments: "Avaliações",
    teachingLive: "Ao Vivo",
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

/** Estrutura canônica do FR-001: 8 grupos, chaves e hrefs na ordem do menu. */
const ADMIN_GROUPS = [
  {
    id: "overview",
    heading: "Visão geral",
    keys: ["overview", "agenda", "messages", "reports"],
    hrefs: ["/admin", "/admin/agenda", "/admin/mensagens", "/admin/relatorios"],
  },
  {
    id: "teachingContent",
    heading: "Conteúdo",
    keys: ["formations", "courses", "modules", "lessons", "materials"],
    hrefs: [
      "/admin/ensino/formacoes",
      "/admin/ensino/cursos",
      "/admin/ensino/modulos",
      "/admin/ensino/aulas",
      "/admin/ensino/materiais",
    ],
  },
  {
    id: "teachingAssessments",
    heading: "Avaliações",
    keys: ["assessments", "questions", "corrections", "comments"],
    hrefs: [
      "/admin/ensino/quizzes",
      "/admin/ensino/perguntas",
      "/admin/ensino/correcoes",
      "/admin/ensino/comentarios",
    ],
  },
  {
    id: "teachingLive",
    heading: "Ao Vivo",
    keys: ["live101", "liveClasses"],
    hrefs: ["/admin/ensino/aulas-101", "/admin/ensino/aulas-ao-vivo"],
  },
  {
    id: "site",
    heading: "Site",
    keys: ["articles", "pages", "media", "newsletter", "appearance"],
    hrefs: [
      "/admin/site/artigos",
      "/admin/site/paginas",
      "/admin/site/midia",
      "/admin/site/newsletter",
      "/admin/site/aparencia",
    ],
  },
  {
    id: "commercial",
    heading: "Comercial",
    keys: ["clients", "products", "commercialRules", "orders", "subscriptions"],
    hrefs: [
      "/admin/comercial/clientes",
      "/admin/comercial/produtos",
      "/admin/comercial/condicoes",
      "/admin/comercial/pedidos",
      "/admin/comercial/assinaturas",
    ],
  },
  {
    id: "marketing",
    heading: "Marketing",
    keys: ["leads", "coupons", "campaigns"],
    hrefs: ["/admin/comercial/leads", "/admin/comercial/cupons", "/admin/comercial/campanhas"],
  },
  {
    id: "settings",
    heading: "Configurações",
    keys: ["adminUsers", "integrations", "whatsappContact", "activityLog", "taxonomy", "settingsGeneral"],
    hrefs: [
      "/admin/usuarios",
      "/admin/integracoes",
      "/admin/whatsapp-contato",
      "/admin/registro-atividades",
      "/admin/configuracoes/taxonomia",
      "/admin/gerais",
    ],
  },
] as const;

/** Os 34 hrefs do menu anterior à spec 0017 (prova de que nenhum item foi perdido). */
const PREVIOUS_MENU_HREFS = [
  "/admin",
  "/admin/agenda",
  "/admin/mensagens",
  "/admin/relatorios",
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
  "/admin/site/artigos",
  "/admin/site/paginas",
  "/admin/site/midia",
  "/admin/site/newsletter",
  "/admin/site/aparencia",
  "/admin/comercial/clientes",
  "/admin/comercial/produtos",
  "/admin/comercial/condicoes",
  "/admin/comercial/pedidos",
  "/admin/comercial/assinaturas",
  "/admin/comercial/leads",
  "/admin/comercial/cupons",
  "/admin/comercial/campanhas",
  "/admin/usuarios",
  "/admin/integracoes",
  "/admin/whatsapp-contato",
  "/admin/registro-atividades",
  "/admin/configuracoes/taxonomia",
  "/admin/gerais",
] as const;

/** Lista os hrefs de cada grupo (na ordem dos grupos e itens). */
const hrefs = (groups: ReturnType<typeof buildAdminNavGroups>) =>
  groups.map((g) => g.items.map((i) => i.href));

/** Lista todos os itens de todos os grupos, em ordem de leitura. */
const allItems = (groups: ReturnType<typeof buildAdminNavGroups>) => groups.flatMap((g) => g.items);

/**
 * Acesso tipado ao objeto `adminStudio.shell` de um locale, sem depender do tipo literal do JSON
 * (as chaves novas ainda não existem no vermelho do TDD).
 *
 * @param messages Mensagens completas do locale (`messages/pt.json` ou `messages/it.json`).
 * @returns O bloco `adminStudio.shell` como mapa de chaves → valor.
 * @throws Nunca lança para o JSON versionado.
 * @example
 * shellOf(ptMessages).groupContent; // => "Conteúdo" (após o GREEN)
 */
function shellOf(messages: unknown): Readonly<Record<string, unknown>> {
  return (messages as { readonly adminStudio: { readonly shell: Record<string, unknown> } })
    .adminStudio.shell;
}

describe("admin-nav v3 — árvore do Estúdio (spec 0017)", () => {
  it("FR-001: ADMIN devolve 8 grupos na ordem Visão geral → Conteúdo → Avaliações → Ao Vivo → Site → Comercial → Marketing → Configurações", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    expect(groups.map((g) => g.id)).toEqual(ADMIN_GROUPS.map((g) => g.id));
    expect(groups.map((g) => g.heading)).toEqual(ADMIN_GROUPS.map((g) => g.heading));
  });

  it("FR-001: ADMIN mantém a composição exata (chaves e hrefs) de cada grupo e não tem o grupo Ensino", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    expect(groups.map((g) => g.items.map((i) => i.key))).toEqual(
      ADMIN_GROUPS.map((g) => [...g.keys]),
    );
    expect(hrefs(groups)).toEqual(ADMIN_GROUPS.map((g) => [...g.hrefs]));
    expect(groups.some((g) => g.id === "teaching")).toBe(false);
    expect(groups.map((g) => g.heading)).not.toContain("Ensino");
  });

  it("FR-001: os mesmos 34 itens e hrefs de antes — nenhum item perdido, duplicado ou em dois grupos", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    const items = allItems(groups);
    expect(items).toHaveLength(34);
    expect(new Set(items.map((i) => i.key)).size).toBe(34);
    expect(new Set(items.map((i) => i.href)).size).toBe(34);
    expect([...items.map((i) => i.href)].sort()).toEqual([...PREVIOUS_MENU_HREFS].sort());
  });

  it("FR-001: EDITOR devolve overview [overview] · teachingContent [lessons] · teachingAssessments [comments, corrections] · site", () => {
    const groups = buildAdminNavGroups({ role: "EDITOR", labels: L });
    expect(groups.map((g) => g.id)).toEqual([
      "overview",
      "teachingContent",
      "teachingAssessments",
      "site",
    ]);
    expect(groups.map((g) => g.heading)).toEqual(["Visão geral", "Conteúdo", "Avaliações", "Site"]);
    expect(groups.map((g) => g.items.map((i) => i.key))).toEqual([
      ["overview"],
      ["lessons"],
      ["comments", "corrections"],
      ["articles", "pages", "media", "newsletter", "appearance"],
    ]);
    expect(hrefs(groups)).toEqual([
      ["/admin"],
      ["/admin/ensino/aulas"],
      ["/admin/ensino/comentarios", "/admin/ensino/correcoes"],
      [
        "/admin/site/artigos",
        "/admin/site/paginas",
        "/admin/site/midia",
        "/admin/site/newsletter",
        "/admin/site/aparencia",
      ],
    ]);
  });

  it("FR-001: nenhum grupo (ADMIN ou EDITOR) tem items vazio", () => {
    for (const role of ["ADMIN", "EDITOR"] as const) {
      for (const group of buildAdminNavGroups({ role, labels: L })) {
        expect(group.items.length, `${role}/${group.id}`).toBeGreaterThan(0);
      }
    }
  });

  it("FR-002: cada grupo tem entre 1 e 7 itens e a contagem ADMIN é 4,5,4,2,5,5,3,6", () => {
    const admin = buildAdminNavGroups({ role: "ADMIN", labels: L });
    expect(admin.map((g) => g.items.length)).toEqual([4, 5, 4, 2, 5, 5, 3, 6]);
    for (const role of ["ADMIN", "EDITOR"] as const) {
      for (const group of buildAdminNavGroups({ role, labels: L })) {
        expect(group.items.length, `${role}/${group.id} ≥ 1`).toBeGreaterThanOrEqual(1);
        expect(group.items.length, `${role}/${group.id} ≤ 7`).toBeLessThanOrEqual(7);
      }
    }
  });

  it("FR-002: badges continuam só em courses (pendências) e messages (não lidas)", () => {
    const withBadges = buildAdminNavGroups({
      role: "ADMIN",
      labels: L,
      pendingCoursesCount: 3,
      unreadMessagesCount: 4,
    });
    const badged = allItems(withBadges)
      .filter((i) => i.badge !== undefined)
      .map((i) => [i.key, i.badge]);
    expect(badged).toEqual([
      ["messages", 4],
      ["courses", 3],
    ]);

    const zero = buildAdminNavGroups({
      role: "ADMIN",
      labels: L,
      pendingCoursesCount: 0,
      unreadMessagesCount: 0,
    });
    expect(allItems(zero).every((i) => i.badge === undefined)).toBe(true);

    // EDITOR não vê Cursos nem Mensagens — nunca tem badge.
    const editor = buildAdminNavGroups({
      role: "EDITOR",
      labels: L,
      pendingCoursesCount: 9,
      unreadMessagesCount: 9,
    });
    expect(allItems(editor).every((i) => i.badge === undefined)).toBe(true);
  });

  it("FR-010: headings dos 8 grupos existem em pt/it com os textos exatos e groupTeaching foi removido", () => {
    const pt = shellOf(ptMessages);
    const it = shellOf(itMessages);
    expect(pt.groupOverview).toBe("Visão geral");
    expect(pt.groupContent).toBe("Conteúdo");
    expect(pt.groupAssessments).toBe("Avaliações");
    expect(pt.groupLive).toBe("Ao Vivo");
    expect(pt.groupSite).toBe("Site");
    expect(pt.groupCommercial).toBe("Comercial");
    expect(pt.groupMarketing).toBe("Marketing");
    expect(pt.groupSettings).toBe("Configurações");

    expect(it.groupOverview).toBe("Panoramica");
    expect(it.groupContent).toBe("Contenuti");
    expect(it.groupAssessments).toBe("Valutazioni");
    expect(it.groupLive).toBe("Dal Vivo");
    expect(it.groupSite).toBe("Sito");
    expect(it.groupCommercial).toBe("Commerciale");
    expect(it.groupMarketing).toBe("Marketing");
    expect(it.groupSettings).toBe("Impostazioni");

    expect(pt).not.toHaveProperty("groupTeaching");
    expect(it).not.toHaveProperty("groupTeaching");
  });

  it("FR-010: navBadgeCount tem o ICU plural exato em pt/it e formata 1 e 3 com next-intl", () => {
    expect(shellOf(ptMessages).navBadgeCount).toBe(
      "{count, plural, one {# pendência} other {# pendências}}",
    );
    expect(shellOf(itMessages).navBadgeCount).toBe(
      "{count, plural, one {# pendenza} other {# pendenze}}",
    );
    const ptT = createTranslator({
      locale: "pt",
      messages: ptMessages,
      namespace: "adminStudio.shell",
    });
    const itT = createTranslator({
      locale: "it",
      messages: itMessages,
      namespace: "adminStudio.shell",
    });
    expect(ptT("navBadgeCount", { count: 1 })).toBe("1 pendência");
    expect(ptT("navBadgeCount", { count: 3 })).toBe("3 pendências");
    expect(itT("navBadgeCount", { count: 1 })).toBe("1 pendenza");
    expect(itT("navBadgeCount", { count: 3 })).toBe("3 pendenze");
  });

  it("FR-010: AdminStudioShell monta os 8 headings pelas chaves i18n e não usa mais groupTeaching", () => {
    for (const key of [
      "shell.groupOverview",
      "shell.groupContent",
      "shell.groupAssessments",
      "shell.groupLive",
      "shell.groupSite",
      "shell.groupCommercial",
      "shell.groupMarketing",
      "shell.groupSettings",
    ]) {
      expect(SHELL_SOURCE, `AdminStudioShell deve ler ${key}`).toContain(key);
    }
    expect(SHELL_SOURCE).not.toContain("shell.groupTeaching");
  });

  it("FR-001: grupo Marketing existe e Área Gratuita / Listas de Exercício saíram do menu", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    const marketing = groups.find((g) => g.id === "marketing");
    expect(marketing?.heading).toBe("Marketing");
    expect(marketing?.items.map((i) => i.key)).toEqual(["leads", "coupons", "campaigns"]);

    const keys = allItems(groups).map((i) => i.key);
    expect(keys).not.toContain("freeArea");
    expect(keys).not.toContain("exerciseLists");
  });

  it("FR-001: assessments unifica Quiz e Lista de Exercícios em /admin/ensino/quizzes", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    const assessments = allItems(groups).find((i) => i.key === "assessments");
    expect(assessments?.href).toBe("/admin/ensino/quizzes");
    expect(assessments?.label).toBe("Quiz / Lista de Exercícios");
  });

  it("FR-001: Aparência e Taxonomia ficam sem subitens; Configurações tem heading próprio e rotas novas", () => {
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

  it("FR-001: toda rota da árvore ADMIN (itens e subitens) tem page.tsx canônico no App Router", () => {
    const groups = buildAdminNavGroups({ role: "ADMIN", labels: L });
    const routes = groups.flatMap((g) =>
      g.items.flatMap((i) => [i.href, ...(i.children?.map((c) => c.href) ?? [])]),
    );
    const missing = routes.filter(
      (href) => !existsSync(join(ADMIN_APP_DIR, href.replace(/^\/admin\/?/u, ""), "page.tsx")),
    );
    expect(missing).toEqual([]);
  });
});
