import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import {
  AdminStudioFrame,
  type AdminBreadcrumbItem,
  type AdminProfileValues,
} from "@/components/admin/ui";
import { buildAdminNavGroups, type AdminNavLabels } from "@/components/admin/admin-nav";
import type { SupportedLocale, UserRole } from "@/domain/identity/types";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

/**
 * Seções canônicas do Estúdio (chaves de itens e subitens da árvore de navegação v3).
 * As seções legadas (`menus`, `uiTexts`, `freeArea`, `disciplines`, `categories`, `keywords`,
 * `exerciseLists`, `quizzes`, `settingsGeneral`) permanecem para os redirects não quebrarem.
 */
export type AdminStudioSection =
  | "overview"
  | "agenda"
  | "messages"
  | "reports"
  | "formations"
  | "courses"
  | "modules"
  | "lessons"
  | "materials"
  | "exerciseLists"
  | "assessments"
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
  | "whatsappContact"
  | "activityLog"
  | "settingsGeneral"
  | "generalSettings";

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
 * monta a árvore de navegação v3 (Visão geral, Conteúdo, Avaliações, Ao Vivo, Site, Comercial,
 * Marketing e Configurações) com ícones seriais, badges de pendências/não lidas e metadados
 * de sessão.
 *
 * @param props Seção atual, ator da sessão, dados de título/subtítulo e conteúdo da página.
 * @returns Frame do Estúdio com sidebar hierárquica (8 grupos), breadcrumb e main.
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
    agenda: "/admin/agenda",
    messages: "/admin/mensagens",
    reports: "/admin/relatorios",
    formations: "/admin/ensino/formacoes",
    courses: "/admin/ensino/cursos",
    modules: "/admin/ensino/modulos",
    lessons: "/admin/ensino/aulas",
    materials: "/admin/ensino/materiais",
    exerciseLists: "/admin/ensino/listas",
    assessments: "/admin/ensino/quizzes",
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
    whatsappContact: "/admin/whatsapp-contato",
    activityLog: "/admin/registro-atividades",
    settingsGeneral: "/admin/configuracoes",
    generalSettings: "/admin/gerais",
  };
  const currentPath = pathMap[currentSection];

  const navLabels: AdminNavLabels = {
    headings: {
      overview: tStudio("shell.groupOverview"),
      teachingContent: tStudio("shell.groupContent"),
      teachingAssessments: tStudio("shell.groupAssessments"),
      teachingLive: tStudio("shell.groupLive"),
      site: tStudio("shell.groupSite"),
      commercial: tStudio("shell.groupCommercial"),
      marketing: tStudio("shell.groupMarketing"),
      settings: tStudio("shell.groupSettings"),
    },
    dashboard: tStudio("shell.navDashboard"),
    agenda: tStudio("navAgenda"),
    messages: tStudio("navMessages"),
    reports: tStudio("navReports"),
    formations: tStudio("navFormations"),
    courses: tStudio("navCourses"),
    modules: tStudio("navModules"),
    lessons: tStudio("navLessons"),
    materials: tStudio("navMaterials"),
    assessments: tStudio("navAssessments"),
    questions: tStudio("navQuestions"),
    live101: tStudio("navLive101"),
    liveClasses: tStudio("navLiveClasses"),
    articles: tStudio("navArticles"),
    pages: tStudio("navPages"),
    media: tStudio("navMedia"),
    newsletter: tStudio("navNewsletter"),
    appearance: tStudio("navAppearance"),
    clients: tStudio("navClients"),
    products: tStudio("navProducts"),
    commercialRules: tStudio("navCommercialRules"),
    orders: tStudio("navOrders"),
    subscriptions: tStudio("navSubscriptions"),
    leads: tStudio("navLeads"),
    coupons: tStudio("navCoupons"),
    campaigns: tStudio("navCampaigns"),
    adminUsers: tStudio("navAdminUsers"),
    integrations: tInt("navIntegrations"),
    whatsappContact: tStudio("navWhatsappContact"),
    activityLog: tStudio("navActivityLog"),
    taxonomy: tStudio("navTaxonomy"),
    settingsGeneral: tStudio("navGeneralSettings"),
    corrections: tStudio("navCorrections"),
    comments: tStudio("navComments"),
  };

  const sectionLabelMap: Readonly<Record<AdminStudioSection, string>> = {
    overview: navLabels.dashboard,
    agenda: navLabels.agenda,
    messages: navLabels.messages,
    reports: navLabels.reports,
    formations: navLabels.formations,
    courses: navLabels.courses,
    modules: navLabels.modules,
    lessons: navLabels.lessons,
    materials: navLabels.materials,
    exerciseLists: tStudio("navExerciseLists"),
    assessments: navLabels.assessments,
    quizzes: tStudio("navQuizzes"),
    questions: navLabels.questions,
    live101: navLabels.live101,
    liveClasses: navLabels.liveClasses,
    corrections: navLabels.corrections,
    comments: navLabels.comments,
    articles: navLabels.articles,
    pages: navLabels.pages,
    newsletter: navLabels.newsletter,
    appearance: navLabels.appearance,
    menus: tStudio("navMenus"),
    uiTexts: tStudio("navUiTexts"),
    media: navLabels.media,
    freeArea: tStudio("navFreeArea"),
    clients: navLabels.clients,
    products: navLabels.products,
    commercialRules: navLabels.commercialRules,
    campaigns: navLabels.campaigns,
    coupons: navLabels.coupons,
    orders: navLabels.orders,
    leads: navLabels.leads,
    subscriptions: navLabels.subscriptions,
    taxonomy: navLabels.taxonomy,
    disciplines: tStudio("navDisciplines"),
    categories: tStudio("navCategories"),
    keywords: tStudio("navKeywords"),
    adminUsers: navLabels.adminUsers,
    integrations: navLabels.integrations,
    whatsappContact: navLabels.whatsappContact,
    activityLog: navLabels.activityLog,
    settingsGeneral: navLabels.settingsGeneral,
    generalSettings: navLabels.settingsGeneral,
  };

  const { container: identityContainer, actor } = await getServerSessionActor();

  // Chip de não lidas em Mensagens: só ADMIN vê o item; qualquer falha (sessão/2FA/container)
  // degrada para 0 sem derrubar a página.
  let unreadMessagesCount = 0;
  if (actorRole === "ADMIN" && actor) {
    const container = createAdminContainer();
    if (container.ok) {
      const unread = await container.data.adminService.countUnreadContactMessages(actor);
      if (unread.ok) unreadMessagesCount = unread.data;
    }
  }

  // Perfil de contato do ator para o drawer do menu de perfil (Fase B4). Qualquer falha
  // degrada para os dados da sessão (sem e-mail de contato) sem derrubar a página.
  let actorProfile: AdminProfileValues = {
    name: actorName ?? actor?.user.name ?? "",
    contactEmail: null,
    phone: actor?.user.phone ?? null,
  };
  if (identityContainer && actor) {
    const profileResult = await identityContainer.identityService.getContactProfile(actor);
    if (profileResult.ok) {
      actorProfile = {
        name: profileResult.data.name,
        contactEmail: profileResult.data.contactEmail,
        phone: profileResult.data.phone,
      };
    }
  }
  const resolvedActorName = actorName ?? actorProfile.name;
  const resolvedActorEmail = actorEmail ?? actor?.user.email ?? "";

  const navGroups = buildAdminNavGroups({
    role: actorRole,
    labels: navLabels,
    pendingCoursesCount,
    unreadMessagesCount,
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
      actorInitials={getInitials(resolvedActorName || resolvedActorEmail)}
      actorLabel={resolvedActorName || resolvedActorEmail || roleBadge}
      actorEmail={resolvedActorEmail}
      actorProfile={actorProfile}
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
