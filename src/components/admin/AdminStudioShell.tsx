import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import {
  AdminStudioFrame,
  type AdminBreadcrumbItem,
  type AdminNavGroup,
  type AdminNavItem,
} from "@/components/admin/ui";
import type { SupportedLocale, UserRole } from "@/domain/identity/types";

export interface AdminStudioShellProps {
  readonly locale: SupportedLocale;
  readonly currentSection:
    | "overview"
    | "content"
    | "courses"
    | "exercises"
    | "commercial"
    | "schedule"
    | "integrations"
    | "settings"
    | "pages"
    | "texts"
    | "appearance"
    | "clients"
    | "adminUsers";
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
 * monta grupos de navegação com ícones seriais, badge de pendências e metadados de sessão.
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
  const tBook = await getTranslations("booking");
  const tStudio = await getTranslations("adminStudio");
  const otherLocale = locale === "pt" ? "it" : "pt";

  const pathMap: Readonly<Record<AdminStudioShellProps["currentSection"], string>> = {
    overview: "/admin",
    content: "/admin/conteudo",
    courses: "/admin/cursos",
    exercises: "/admin/exercicios",
    commercial: "/admin/comercial",
    schedule: "/admin/agenda",
    integrations: "/admin/integracoes",
    settings: "/admin/configuracoes",
    pages: "/admin/paginas",
    texts: "/admin/textos",
    appearance: "/admin/aparencia",
    clients: "/admin/clientes",
    adminUsers: "/admin/usuarios",
  };
  const currentPath = pathMap[currentSection];

  const sectionLabelMap: Readonly<Record<AdminStudioShellProps["currentSection"], string>> = {
    overview: tStudio("shell.navDashboard"),
    content: tStudio("navContent"),
    courses: actorRole === "ADMIN" ? tStudio("navCourses") : tStudio("navModeration"),
    exercises: tStudio("exercises.navLabel"),
    commercial: tStudio("navCommercial"),
    schedule: tBook("navSchedule"),
    integrations: tInt("navIntegrations"),
    settings: tStudio("navSettings"),
    pages: tStudio("navPages"),
    texts: tStudio("navTexts"),
    appearance: tStudio("navAppearance"),
    clients: tStudio("navClients"),
    adminUsers: tStudio("navAdminUsers"),
  };

  const navGroups: readonly AdminNavGroup[] =
    actorRole === "ADMIN"
      ? [
          {
            id: "studio",
            heading: tStudio("shell.groupStudio"),
            items: [
              {
                key: "overview",
                href: "/admin",
                label: tStudio("shell.navDashboard"),
                iconKey: "overview",
              },
            ],
          },
          {
            id: "teaching",
            heading: tStudio("shell.groupTeaching"),
            items: [
              {
                key: "content",
                href: "/admin/conteudo",
                label: tStudio("navContent"),
                iconKey: "content",
              },
              {
                key: "courses",
                href: "/admin/cursos",
                label: tStudio("navCourses"),
                iconKey: "courses",
                badge: pendingCoursesCount > 0 ? pendingCoursesCount : undefined,
              },
              {
                key: "exercises",
                href: "/admin/exercicios",
                label: tStudio("exercises.navLabel"),
                iconKey: "exercises",
              },
              {
                key: "schedule",
                href: "/admin/agenda",
                label: tBook("navSchedule"),
                iconKey: "schedule",
              },
            ],
          },
          {
            id: "site",
            heading: tStudio("shell.groupSite"),
            items: [
              {
                key: "pages",
                href: "/admin/paginas",
                label: tStudio("navPages"),
                iconKey: "pages",
              },
              {
                key: "texts",
                href: "/admin/textos",
                label: tStudio("navTexts"),
                iconKey: "texts",
              },
              {
                key: "appearance",
                href: "/admin/aparencia",
                label: tStudio("navAppearance"),
                iconKey: "appearance",
              },
            ],
          },
          {
            id: "people",
            heading: tStudio("shell.groupPeople"),
            items: [
              {
                key: "clients",
                href: "/admin/clientes",
                label: tStudio("navClients"),
                iconKey: "clients",
              },
              {
                key: "adminUsers",
                href: "/admin/usuarios",
                label: tStudio("navAdminUsers"),
                iconKey: "adminUsers",
              },
            ],
          },
          {
            id: "system",
            heading: tStudio("shell.groupSystem"),
            items: [
              {
                key: "commercial",
                href: "/admin/comercial",
                label: tStudio("navCommercial"),
                iconKey: "commercial",
              },
              {
                key: "integrations",
                href: "/admin/integracoes",
                label: tInt("navIntegrations"),
                iconKey: "integrations",
              },
            ],
          },
        ]
      : [
          {
            id: "studio",
            heading: tStudio("shell.groupStudio"),
            items: [
              {
                key: "overview",
                href: "/admin",
                label: tStudio("shell.navDashboard"),
                iconKey: "overview",
              },
            ],
          },
          {
            id: "teaching",
            heading: tStudio("shell.groupTeaching"),
            items: [
              {
                key: "content",
                href: "/admin/conteudo",
                label: tStudio("navContent"),
                iconKey: "content",
              },
              {
                key: "courses",
                href: "/admin/cursos",
                label: tStudio("navModeration"),
                iconKey: "courses",
                badge: pendingCoursesCount > 0 ? pendingCoursesCount : undefined,
              },
              {
                key: "exercises",
                href: "/admin/exercicios",
                label: tStudio("exercises.navLabel"),
                iconKey: "exercises",
              },
              {
                key: "pages",
                href: "/admin/paginas",
                label: tStudio("navPages"),
                iconKey: "pages",
              },
            ],
          },
        ];

  const footerItem: AdminNavItem | undefined =
    actorRole === "ADMIN"
      ? {
          key: "settings",
          href: "/admin/configuracoes",
          label: tStudio("navSettings"),
          iconKey: "settings",
        }
      : undefined;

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
      footerItem={footerItem}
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
