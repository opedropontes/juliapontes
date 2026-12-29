import type { AdminNavGroup, AdminNavItem, AdminNavSubItem } from "@/components/admin/ui";
import type { UserRole } from "@/domain/identity/types";

/** Rótulos i18n da navegação v2 do Estúdio (pt/it), injetados pelo `AdminStudioShell`. */
export interface AdminNavLabels {
  readonly headings: { readonly overview: string; readonly teaching: string; readonly site: string; readonly commercial: string; readonly settings: string };
  readonly dashboard: string; readonly messages: string; readonly reports: string;
  readonly formations: string; readonly courses: string; readonly modules: string; readonly lessons: string;
  readonly materials: string; readonly exerciseLists: string; readonly quizzes: string; readonly questions: string;
  readonly live101: string; readonly liveClasses: string;
  readonly articles: string; readonly pages: string; readonly newsletter: string; readonly appearance: string;
  readonly menus: string; readonly uiTexts: string; readonly media: string; readonly freeArea: string;
  readonly clients: string; readonly products: string; readonly commercialRules: string; readonly campaigns: string;
  readonly coupons: string; readonly orders: string; readonly leads: string; readonly subscriptions: string;
  readonly taxonomy: string; readonly disciplines: string; readonly categories: string; readonly keywords: string;
  readonly adminUsers: string; readonly integrations: string; readonly settingsGeneral: string;
  readonly moderation: string; readonly corrections: string; readonly comments: string;
}

export interface BuildAdminNavGroupsInput { readonly role: UserRole; readonly labels: AdminNavLabels; readonly pendingCoursesCount?: number; }

const item = (key: string, href: string, label: string, iconKey: AdminNavItem["iconKey"], extra: Partial<AdminNavItem> = {}): AdminNavItem => ({ key, href, label, iconKey, ...extra });

/**
 * Monta a árvore de navegação v2 do Estúdio (5 grupos para ADMIN; subconjunto para EDITOR)
 * com rotas canônicas e subitens hierárquicos (Aparência → Menus/Textos; Taxonomia → Disciplinas/Categorias/Palavras-chave).
 *
 * @param input Papel do ator, rótulos i18n e contagem de pendências (badge do item Cursos).
 * @returns Grupos de navegação na ordem Visão geral → Ensino → Site → Comercial → Configurações.
 * @throws Nunca lança.
 * @example
 * buildAdminNavGroups({ role: "ADMIN", labels, pendingCoursesCount: 2 })[1]?.items[0]?.href; // => "/admin/ensino/formacoes"
 */
export function buildAdminNavGroups({ role, labels: L, pendingCoursesCount = 0 }: BuildAdminNavGroupsInput): readonly AdminNavGroup[] {
  const badge = pendingCoursesCount > 0 ? pendingCoursesCount : undefined;
  const overview: AdminNavGroup = { id: "overview", heading: L.headings.overview, items: [
    item("overview", "/admin", L.dashboard, "overview"),
    item("messages", "/admin/mensagens", L.messages, "messages"),
    item("reports", "/admin/relatorios", L.reports, "reports"),
  ] };
  const appearanceChildren: readonly AdminNavSubItem[] = [
    { key: "menus", href: "/admin/site/aparencia/menus", label: L.menus },
    { key: "uiTexts", href: "/admin/site/aparencia/textos", label: L.uiTexts },
  ];
  const taxChildren: readonly AdminNavSubItem[] = [
    { key: "disciplines", href: "/admin/configuracoes/taxonomia/disciplinas", label: L.disciplines },
    { key: "categories", href: "/admin/configuracoes/taxonomia/categorias", label: L.categories },
    { key: "keywords", href: "/admin/configuracoes/taxonomia/palavras-chave", label: L.keywords },
  ];
  const site: AdminNavGroup = { id: "site", heading: L.headings.site, items: [
    item("articles", "/admin/site/artigos", L.articles, "content"),
    item("pages", "/admin/site/paginas", L.pages, "pages"),
    item("newsletter", "/admin/site/newsletter", L.newsletter, "newsletter"),
    item("appearance", "/admin/site/aparencia", L.appearance, "appearance", { children: appearanceChildren }),
    item("media", "/admin/site/midia", L.media, "media"),
    item("freeArea", "/admin/site/area-gratuita", L.freeArea, "freeArea"),
  ] };

  if (role === "ADMIN") {
    return [
      overview,
      { id: "teaching", heading: L.headings.teaching, items: [
        item("formations", "/admin/ensino/formacoes", L.formations, "formations"),
        item("courses", "/admin/ensino/cursos", L.courses, "courses", { badge }),
        item("modules", "/admin/ensino/modulos", L.modules, "modules"),
        item("lessons", "/admin/ensino/aulas", L.lessons, "lessons"),
        item("materials", "/admin/ensino/materiais", L.materials, "materials"),
        item("exerciseLists", "/admin/ensino/listas", L.exerciseLists, "lists"),
        item("quizzes", "/admin/ensino/quizzes", L.quizzes, "quiz"),
        item("questions", "/admin/ensino/perguntas", L.questions, "questions"),
        item("live101", "/admin/ensino/aulas-101", L.live101, "day101"),
        item("liveClasses", "/admin/ensino/aulas-ao-vivo", L.liveClasses, "liveClasses"),
        item("corrections", "/admin/ensino/correcoes", L.corrections, "corrections"),
        item("comments", "/admin/ensino/comentarios", L.comments, "comments"),
      ] },
      site,
      { id: "commercial", heading: L.headings.commercial, items: [
        item("clients", "/admin/comercial/clientes", L.clients, "clients"),
        item("products", "/admin/comercial/produtos", L.products, "products"),
        item("commercialRules", "/admin/comercial/condicoes", L.commercialRules, "commercial"),
        item("campaigns", "/admin/comercial/campanhas", L.campaigns, "commercial"),
        item("coupons", "/admin/comercial/cupons", L.coupons, "commercial"),
        item("orders", "/admin/comercial/pedidos", L.orders, "orders"),
        item("leads", "/admin/comercial/leads", L.leads, "leads"),
        item("subscriptions", "/admin/comercial/assinaturas", L.subscriptions, "commercial"),
      ] },
      { id: "settings", heading: L.headings.settings, items: [
        item("taxonomy", "/admin/configuracoes/taxonomia", L.taxonomy, "taxonomy", { children: taxChildren }),
        item("adminUsers", "/admin/usuarios", L.adminUsers, "adminUsers"),
        item("integrations", "/admin/integracoes", L.integrations, "integrations"),
        item("settingsGeneral", "/admin/configuracoes", L.settingsGeneral, "settings"),
      ] },
    ];
  }

  return [
    {
      id: "overview",
      heading: L.headings.overview,
      items: [item("overview", "/admin", L.dashboard, "overview")],
    },
    { id: "teaching", heading: L.headings.teaching, items: [
      item("lessons", "/admin/ensino/aulas", L.lessons, "lessons"),
      item("comments", "/admin/ensino/comentarios", L.comments, "comments"),
      item("corrections", "/admin/ensino/correcoes", L.corrections, "corrections"),
    ] },
    site,
  ];
}
