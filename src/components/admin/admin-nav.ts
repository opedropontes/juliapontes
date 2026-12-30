import type { AdminNavGroup, AdminNavItem } from "@/components/admin/ui";
import type { UserRole } from "@/domain/identity/types";

/** Rótulos i18n da navegação v3 do Estúdio (pt/it), injetados pelo `AdminStudioShell`. */
export interface AdminNavLabels {
  readonly headings: {
    readonly overview: string;
    readonly teaching: string;
    readonly site: string;
    readonly commercial: string;
    readonly marketing: string;
    readonly settings: string;
  };
  readonly dashboard: string;
  readonly agenda: string;
  readonly messages: string;
  readonly reports: string;
  readonly formations: string;
  readonly courses: string;
  readonly modules: string;
  readonly lessons: string;
  readonly materials: string;
  readonly assessments: string;
  readonly questions: string;
  readonly live101: string;
  readonly liveClasses: string;
  readonly articles: string;
  readonly pages: string;
  readonly media: string;
  readonly newsletter: string;
  readonly appearance: string;
  readonly clients: string;
  readonly products: string;
  readonly commercialRules: string;
  readonly orders: string;
  readonly subscriptions: string;
  readonly leads: string;
  readonly coupons: string;
  readonly campaigns: string;
  readonly adminUsers: string;
  readonly integrations: string;
  readonly whatsappContact: string;
  readonly activityLog: string;
  readonly taxonomy: string;
  readonly settingsGeneral: string;
  readonly corrections: string;
  readonly comments: string;
}

export interface BuildAdminNavGroupsInput {
  readonly role: UserRole;
  readonly labels: AdminNavLabels;
  readonly pendingCoursesCount?: number;
  readonly unreadMessagesCount?: number;
}

const item = (
  key: string,
  href: string,
  label: string,
  iconKey: AdminNavItem["iconKey"],
  extra: Partial<AdminNavItem> = {},
): AdminNavItem => ({ key, href, label, iconKey, ...extra });

/** Converte uma contagem em badge positivo ou `undefined` (zero não exibe chip). */
const badgeOf = (count: number | undefined): number | undefined =>
  typeof count === "number" && count > 0 ? count : undefined;

/**
 * Monta a árvore de navegação v3 do Estúdio (6 grupos para ADMIN: Visão geral, Ensino, Site,
 * Comercial, Marketing e Configurações; subconjunto para EDITOR) com rotas canônicas, sem
 * subitens em Aparência/Taxonomia, `assessments` unificando Quiz/Lista e badges de pendências
 * (Cursos) e de não lidas (Mensagens).
 *
 * @param input Papel do ator, rótulos i18n, pendências de Cursos e mensagens não lidas.
 * @returns Grupos de navegação na ordem Visão geral → Ensino → Site → Comercial → Marketing → Configurações.
 * @throws Nunca lança.
 * @example
 * buildAdminNavGroups({ role: "ADMIN", labels, pendingCoursesCount: 2 })[1]?.items[0]?.href; // => "/admin/ensino/formacoes"
 */
export function buildAdminNavGroups({
  role,
  labels: L,
  pendingCoursesCount = 0,
  unreadMessagesCount = 0,
}: BuildAdminNavGroupsInput): readonly AdminNavGroup[] {
  const overview: AdminNavGroup = {
    id: "overview",
    heading: L.headings.overview,
    items: [
      item("overview", "/admin", L.dashboard, "overview"),
      item("agenda", "/admin/agenda", L.agenda, "schedule"),
      item("messages", "/admin/mensagens", L.messages, "messages", {
        badge: badgeOf(unreadMessagesCount),
      }),
      item("reports", "/admin/relatorios", L.reports, "reports"),
    ],
  };
  const site: AdminNavGroup = {
    id: "site",
    heading: L.headings.site,
    items: [
      item("articles", "/admin/site/artigos", L.articles, "content"),
      item("pages", "/admin/site/paginas", L.pages, "pages"),
      item("media", "/admin/site/midia", L.media, "media"),
      item("newsletter", "/admin/site/newsletter", L.newsletter, "newsletter"),
      item("appearance", "/admin/site/aparencia", L.appearance, "appearance"),
    ],
  };

  if (role === "ADMIN") {
    return [
      overview,
      {
        id: "teaching",
        heading: L.headings.teaching,
        items: [
          item("formations", "/admin/ensino/formacoes", L.formations, "formations"),
          item("courses", "/admin/ensino/cursos", L.courses, "courses", {
            badge: badgeOf(pendingCoursesCount),
          }),
          item("modules", "/admin/ensino/modulos", L.modules, "modules"),
          item("lessons", "/admin/ensino/aulas", L.lessons, "lessons"),
          item("materials", "/admin/ensino/materiais", L.materials, "materials"),
          item("assessments", "/admin/ensino/quizzes", L.assessments, "quiz"),
          item("questions", "/admin/ensino/perguntas", L.questions, "questions"),
          item("live101", "/admin/ensino/aulas-101", L.live101, "day101"),
          item("liveClasses", "/admin/ensino/aulas-ao-vivo", L.liveClasses, "liveClasses"),
          item("corrections", "/admin/ensino/correcoes", L.corrections, "corrections"),
          item("comments", "/admin/ensino/comentarios", L.comments, "comments"),
        ],
      },
      site,
      {
        id: "commercial",
        heading: L.headings.commercial,
        items: [
          item("clients", "/admin/comercial/clientes", L.clients, "clients"),
          item("products", "/admin/comercial/produtos", L.products, "products"),
          item("commercialRules", "/admin/comercial/condicoes", L.commercialRules, "commercial"),
          item("orders", "/admin/comercial/pedidos", L.orders, "orders"),
          item("subscriptions", "/admin/comercial/assinaturas", L.subscriptions, "commercial"),
        ],
      },
      {
        id: "marketing",
        heading: L.headings.marketing,
        items: [
          item("leads", "/admin/comercial/leads", L.leads, "leads"),
          item("coupons", "/admin/comercial/cupons", L.coupons, "commercial"),
          item("campaigns", "/admin/comercial/campanhas", L.campaigns, "commercial"),
        ],
      },
      {
        id: "settings",
        heading: L.headings.settings,
        items: [
          item("adminUsers", "/admin/usuarios", L.adminUsers, "adminUsers"),
          item("integrations", "/admin/integracoes", L.integrations, "integrations"),
          item("whatsappContact", "/admin/whatsapp-contato", L.whatsappContact, "messages"),
          item("activityLog", "/admin/registro-atividades", L.activityLog, "reports"),
          item("taxonomy", "/admin/configuracoes/taxonomia", L.taxonomy, "taxonomy"),
          item("settingsGeneral", "/admin/gerais", L.settingsGeneral, "settings"),
        ],
      },
    ];
  }

  return [
    {
      id: "overview",
      heading: L.headings.overview,
      items: [item("overview", "/admin", L.dashboard, "overview")],
    },
    {
      id: "teaching",
      heading: L.headings.teaching,
      items: [
        item("lessons", "/admin/ensino/aulas", L.lessons, "lessons"),
        item("comments", "/admin/ensino/comentarios", L.comments, "comments"),
        item("corrections", "/admin/ensino/correcoes", L.corrections, "corrections"),
      ],
    },
    site,
  ];
}
