import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import {
  AdminStudioFrame,
  type AdminBreadcrumbItem,
} from "@/components/admin/ui";
import { buildAdminNavGroups, type AdminNavLabels } from "@/components/admin/admin-nav";
import type { SupportedLocale, UserRole } from "@/domain/identity/types";

/** Seções canônicas do Estúdio (chaves de itens e subitens da árvore de navegação v2). */
export type AdminStudioSection =
  | "overview"
  | "messages"
  | "reports"
  | "formations"
  | "courses"
  | "modules"
  | "lessons"
  | "materials"
  | "exerciseLists"
  | "quizzes"
  | "questions"
  | "live101"
  | "liveClasses"
  | "corrections"
  | "comments"
  | "articles"
  | "pages"
  | "newsletter"
  | "appearance"
  | "menus"
  | "uiTexts"
  | "media"
  | "freeArea"
  | "clients"
  | "products"
  | "commercialRules"
  | "campaigns"
  | "coupons"
  | "orders"
  | "leads"
  | "subscriptions"
  | "taxonomy"
  | "disciplines"
  | "categories"
  | "keywords"
  | "adminUsers"
  | "integrations"
  | "settingsGeneral";

export interface AdminStudioShellProps {
  readonly locale: SupportedLocale;
  readonly currentSection: AdminStudioSection;
  readonly actorRole: UserRole;
  readonly actorName?: string;
  readonly actorEmail?: string;
  readonly pendingCoursesCount?: number;
  readonly eyebrow?: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly children: ReactNode;
}

function getInitials(name?: string, fallback = "JP"): string {
  if (!name?.trim()) return fallback;
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "";
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return `${first}${second}`.toUpperCase() || fallback;
}

/**
 * Moldura servidora do Estúdio Administrativo (*Caderno Modular*):
 * monta a árvore de navegação v2 (Visão geral, Ensino, Site, Comercial, Configurações)
 * com ícones seriais, badge de pendências e metadados de sessão.
 *
 * @param props Seção atual, ator da sessão, dados de título/subtítulo e conteúdo da página.
 * @returns Frame do Estúdio com sidebar hierárquica, breadcrumb e main.
 * @throws Nunca lança (propaga falhas de renderização dos children).
 * @example
 * <AdminStudioShell locale="pt" currentSection="articles" actorRole="ADMIN" title="Artigos">…</AdminStudioShell>
 */
export async function AdminStudioShell({
  locale,
  currentSection,
  actorRole,
  actorName,
  actorEmail,
  pendingCoursesCount = 0,
  title,
  subtitle,
  children,
}: AdminStudioShellProps) {
  const tNav = await getTranslations("nav");
  const tTheme = await getTranslations("theme");
  const tInt = await getTranslations("integrations");
  const tStudio = await getTranslations("adminStudio");
  const otherLocale = locale === "pt" ? "it" : "pt";

  const pathMap: Readonly<Record<AdminStudioSection, string>> = {
    overview: "/admin",
    messages: "/admin/mensagens",
    reports: "/admin/relatorios",
    formations: "/admin/ensino/formacoes",
    courses: "/admin/ensino/cursos",
    modules: "/admin/ensino/modulos",
    lessons: "/admin/ensino/aulas",
    materials: "/admin/ensino/materiais",
    exerciseLists: "/admin/ensino/listas",
    quizzes: "/admin/ensino/quizzes",
    questions: "/admin/ensino/perguntas",
    live101: "/admin/ensino/aulas-101",
    liveClasses: "/admin/ensino/aulas-ao-vivo",
    corrections: "/admin/ensino/correcoes",
    comments: "/admin/ensino/comentarios",
    articles: "/admin/site/artigos",
    pages: "/admin/site/paginas",
    newsletter: "/admin/site/newsletter",
    appearance: "/admin/site/aparencia",
    menus: "/admin/site/aparencia/menus",
    uiTexts: "/admin/site/aparencia/textos",
    media: "/admin/site/midia",
    freeArea: "/admin/site/area-gratuita",
    clients: "/admin/comercial/clientes",
    products: "/admin/comercial/produtos",
    commercialRules: "/admin/comercial/condicoes",
    campaigns: "/admin/comercial/campanhas",
    coupons: "/admin/comercial/cupons",
    orders: "/admin/comercial/pedidos",
    leads: "/admin/comercial/leads",
    subscriptions: "/admin/comercial/assinaturas",
    taxonomy: "/admin/configuracoes/taxonomia",
    disciplines: "/admin/configuracoes/taxonomia/disciplinas",
    categories: "/admin/configuracoes/taxonomia/categorias",
    keywords: "/admin/configuracoes/taxonomia/palavras-chave",
    adminUsers: "/admin/usuarios",
    integrations: "/admin/integracoes",
    settingsGeneral: "/admin/configuracoes",
  };
  const currentPath = pathMap[currentSection];

  const navLabels: AdminNavLabels = {
    headings: {
      overview: tStudio("shell.groupOverview"),
      teaching: tStudio("shell.groupTeaching"),
      site: tStudio("shell.groupSite"),
      commercial: tStudio("shell.groupCommercial"),
      settings: tStudio("shell.groupSettings"),
    },
    dashboard: tStudio("shell.navDashboard"),
    messages: tStudio("navMessages"),
    reports: tStudio("navReports"),
    formations: tStudio("navFormations"),
    courses: tStudio("navCourses"),
    modules: tStudio("navModules"),
    lessons: tStudio("navLessons"),
    materials: tStudio("navMaterials"),
    exerciseLists: tStudio("navExerciseLists"),
    quizzes: tStudio("navQuizzes"),
    questions: tStudio("navQuestions"),
    live101: tStudio("navLive101"),
    liveClasses: tStudio("navLiveClasses"),
    articles: tStudio("navArticles"),
    pages: tStudio("navPages"),
    newsletter: tStudio("navNewsletter"),
    appearance: tStudio("navAppearance"),
    menus: tStudio("navMenus"),
    uiTexts: tStudio("navUiTexts"),
    media: tStudio("navMedia"),
    freeArea: tStudio("navFreeArea"),
    clients: tStudio("navClients"),
    products: tStudio("navProducts"),
    commercialRules: tStudio("navCommercialRules"),
    campaigns: tStudio("navCampaigns"),
    coupons: tStudio("navCoupons"),
    orders: tStudio("navOrders"),
    leads: tStudio("navLeads"),
    subscriptions: tStudio("navSubscriptions"),
    taxonomy: tStudio("navTaxonomy"),
    disciplines: tStudio("navDisciplines"),
    categories: tStudio("navCategories"),
    keywords: tStudio("navKeywords"),
    adminUsers: tStudio("navAdminUsers"),
    integrations: tInt("navIntegrations"),
    settingsGeneral: tStudio("shell.navSettingsGeneral"),
    moderation: tStudio("navModeration"),
    corrections: tStudio("navCorrections"),
    comments: tStudio("navComments"),
  };

  const sectionLabelMap: Readonly<Record<AdminStudioSection, string>> = {
    overview: navLabels.dashboard,
    messages: navLabels.messages,
    reports: navLabels.reports,
    formations: navLabels.formations,
    courses: navLabels.courses,
    modules: navLabels.modules,
    lessons: navLabels.lessons,
    materials: navLabels.materials,
    exerciseLists: navLabels.exerciseLists,
    quizzes: navLabels.quizzes,
    questions: navLabels.questions,
    live101: navLabels.live101,
    liveClasses: navLabels.liveClasses,
    corrections: navLabels.corrections,
    comments: navLabels.comments,
    articles: navLabels.articles,
    pages: navLabels.pages,
    newsletter: navLabels.newsletter,
    appearance: navLabels.appearance,
    menus: navLabels.menus,
    uiTexts: navLabels.uiTexts,
    media: navLabels.media,
    freeArea: navLabels.freeArea,
    clients: navLabels.clients,
    products: navLabels.products,
    commercialRules: navLabels.commercialRules,
    campaigns: navLabels.campaigns,
    coupons: navLabels.coupons,
    orders: navLabels.orders,
    leads: navLabels.leads,
    subscriptions: navLabels.subscriptions,
    taxonomy: navLabels.taxonomy,
    disciplines: navLabels.disciplines,
    categories: navLabels.categories,
    keywords: navLabels.keywords,
    adminUsers: navLabels.adminUsers,
    integrations: navLabels.integrations,
    settingsGeneral: navLabels.settingsGeneral,
  };

  const navGroups = buildAdminNavGroups({
    role: actorRole,
    labels: navLabels,
    pendingCoursesCount,
  });

  const breadcrumbItems: readonly AdminBreadcrumbItem[] =
    currentSection === "overview"
      ? [
          { label: tStudio("shell.breadcrumbRoot") },
          { label: sectionLabelMap.overview },
        ]
      : [
          { label: tStudio("shell.breadcrumbRoot"), href: "/admin" },
          { label: sectionLabelMap[currentSection] },
        ];

  const roleBadge =
    actorRole === "ADMIN"
      ? tStudio("shell.roleAdminBadge")
      : tStudio("shell.roleSupportBadge");

  return (
    <AdminStudioFrame
      locale={locale}
      otherLocale={otherLocale}
      currentSection={currentSection}
      currentPath={currentPath}
      brandName={tNav("brandName")}
      brandSubtitle={tStudio("shell.brandSubtitle")}
      roleBadge={roleBadge}
      actorInitials={getInitials(actorName)}
      actorLabel={actorName ?? actorEmail ?? roleBadge}
      logoutLabel={tStudio("shell.logout")}
      navAriaLabel={tInt("navAriaLabel")}
      navGroups={navGroups}
      breadcrumbAriaLabel={tStudio("shell.breadcrumbLabel")}
      breadcrumbItems={breadcrumbItems}
      title={title}
      subtitle={subtitle}
      collapseSidebarLabel={tStudio("shell.collapseSidebar")}
      expandSidebarLabel={tStudio("shell.expandSidebar")}
      menuButtonLabel={tStudio("shell.menuButton")}
      closeMenuLabel={tStudio("shell.closeMenu")}
      viewSiteLabel={tStudio("shell.viewSite")}
      studentAreaLabel={tNav("studentArea")}
      switchLanguageAriaLabel={`${tNav("switchLanguageText")} — ${tNav("switchLanguageLabel")}`}
      switchLanguageText={tNav("switchLanguageText")}
      themeLabels={{
        label: tTheme("label"),
        light: tTheme("light"),
        sepia: tTheme("sepia"),
        dark: tTheme("dark"),
        system: tTheme("system"),
      }}
    >
      {children}
    </AdminStudioFrame>
  );
}
