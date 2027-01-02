"use client";

import {
  BarChart3,
  BookOpen,
  Calendar,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  ExternalLink,
  FileText,
  GraduationCap,
  HelpCircle,
  Kanban,
  Layers,
  LayoutDashboard,
  ListChecks,
  Mail,
  Menu,
  MessageSquareText,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PlayCircle,
  Puzzle,
  Send,
  Settings,
  Type,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ReadingThemeControl } from "@/components/ui/ReadingThemeControl";
import { AdminLogoutButton } from "./AdminLogoutButton";
import { AdminNavPendingIndicator } from "./AdminNavPendingIndicator";
import { AdminProfileMenu, type AdminProfileValues } from "./AdminProfileMenu";
import type { SupportedLocale } from "@/domain/identity/types";
import { Link } from "@/i18n/navigation";
import { AdminBreadcrumb, type AdminBreadcrumbItem } from "./AdminBreadcrumb";
import {
  NAV_GROUPS_STORAGE_KEY,
  activeNavGroupId,
  isNavGroupExpanded,
  readNavGroupPreferences,
  reconcileActiveCollapseOverride,
  toggleNavGroup,
  type ActiveGroupCollapseOverride,
  type NavGroupPreferences,
} from "./admin-nav-accordion";
import { AdminStudioFocusProvider, useAdminStudioFocus } from "./AdminStudioFocusContext";
import { AdminToastProvider } from "./AdminToast";

export type AdminNavIconKey =
  | "overview"
  | "content"
  | "courses"
  | "exercises"
  | "schedule"
  | "commercial"
  | "integrations"
  | "settings"
  | "pages"
  | "texts"
  | "appearance"
  | "clients"
  | "adminUsers"
  | "messages"
  | "reports"
  | "materials"
  | "lessons"
  | "questions"
  | "lists"
  | "quiz"
  | "modules"
  | "formations"
  | "newsletter"
  | "leads"
  | "media"
  | "freeArea"
  | "products"
  | "orders"
  | "taxonomy"
  | "comments"
  | "corrections"
  | "day101"
  | "liveClasses";

/** Subitem hierárquico da navegação (ex.: Menus/Textos dentro de Aparência). */
export interface AdminNavSubItem {
  readonly key: string;
  readonly href: string;
  readonly label: string;
}

export interface AdminNavItem {
  readonly key: string;
  readonly href: string;
  readonly label: string;
  readonly iconKey: AdminNavIconKey;
  readonly badge?: number;
  readonly children?: readonly AdminNavSubItem[];
}

export interface AdminNavGroup {
  readonly id: string;
  readonly heading: string;
  readonly items: readonly AdminNavItem[];
}

export interface AdminStudioFrameProps {
  readonly locale: SupportedLocale;
  readonly otherLocale: SupportedLocale;
  readonly currentSection: string;
  readonly currentPath: string;
  readonly brandName: string;
  readonly brandSubtitle: string;
  readonly roleBadge: string;
  readonly actorInitials: string;
  readonly actorLabel: string;
  readonly actorEmail: string;
  readonly actorProfile: AdminProfileValues;
  readonly logoutLabel: string;
  readonly navAriaLabel: string;
  readonly navGroups: readonly AdminNavGroup[];
  readonly breadcrumbAriaLabel: string;
  readonly breadcrumbItems: readonly AdminBreadcrumbItem[];
  readonly title: string;
  readonly subtitle?: string;
  readonly collapseSidebarLabel: string;
  readonly expandSidebarLabel: string;
  readonly menuButtonLabel: string;
  readonly closeMenuLabel: string;
  readonly viewSiteLabel: string;
  readonly studentAreaLabel: string;
  readonly switchLanguageAriaLabel: string;
  readonly switchLanguageText: string;
  readonly themeLabels: {
    readonly label: string;
    readonly light: string;
    readonly sepia: string;
    readonly dark: string;
    readonly system: string;
  };
  readonly children: ReactNode;
}

const SIDEBAR_STORAGE_KEY = "jp_admin_sidebar_collapsed";
const sidebarListeners = new Set<() => void>();

function subscribeSidebar(onStoreChange: () => void) {
  sidebarListeners.add(onStoreChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SIDEBAR_STORAGE_KEY) onStoreChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    sidebarListeners.delete(onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

function getSidebarSnapshot(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getSidebarServerSnapshot(): boolean {
  return false;
}

/** Sem preferências salvas (estado default: só o grupo ativo aberto) usado no SSR/hidratação. */
const EMPTY_NAV_GROUP_PREFERENCES: NavGroupPreferences = {};
let navGroupPreferencesSnapshot: NavGroupPreferences | null = null;
const navGroupPreferencesListeners = new Set<() => void>();

function readStoredNavGroupPreferences(): NavGroupPreferences {
  try {
    return readNavGroupPreferences(window.localStorage);
  } catch {
    return EMPTY_NAV_GROUP_PREFERENCES;
  }
}

function subscribeNavGroupPreferences(onStoreChange: () => void): () => void {
  navGroupPreferencesListeners.add(onStoreChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== NAV_GROUPS_STORAGE_KEY) return;
    navGroupPreferencesSnapshot = null;
    onStoreChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    navGroupPreferencesListeners.delete(onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

function getNavGroupPreferencesSnapshot(): NavGroupPreferences {
  if (navGroupPreferencesSnapshot === null) {
    navGroupPreferencesSnapshot = readStoredNavGroupPreferences();
  }
  return navGroupPreferencesSnapshot;
}

function getNavGroupPreferencesServerSnapshot(): NavGroupPreferences {
  return EMPTY_NAV_GROUP_PREFERENCES;
}

function persistNavGroupPreferences(next: NavGroupPreferences): void {
  navGroupPreferencesSnapshot = next;
  try {
    window.localStorage.setItem(NAV_GROUPS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignorar indisponibilidade de storage: o toggle segue em memória na sessão.
  }
  navGroupPreferencesListeners.forEach((listener) => listener());
}

function NavIcon({
  iconKey,
  className = "h-5 w-5 shrink-0",
}: {
  readonly iconKey: AdminNavIconKey;
  readonly className?: string;
}) {
  switch (iconKey) {
    case "overview":
      return <LayoutDashboard className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "content":
      return <FileText className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "courses":
      return <GraduationCap className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "exercises":
      return <ClipboardList className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "schedule":
      return <Calendar className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "commercial":
      return <Users className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "integrations":
      return <Puzzle className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "settings":
      return <Settings className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "pages":
      return <FileText className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "texts":
      return <Type className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "appearance":
      return <Palette className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "clients":
      return <Users className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "adminUsers":
      return <UserCog className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "messages":
      return <Mail className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "reports":
      return <BarChart3 className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "materials":
      return <BookOpen className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "lessons":
      return <PlayCircle className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "questions":
      return <HelpCircle className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "lists":
      return <ListChecks className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "quiz":
      return <ClipboardCheck className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "modules":
      return <Layers className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "formations":
      return <GraduationCap className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "newsletter":
      return <Send className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "leads":
      return <Kanban className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "media":
      return <FileText className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "freeArea":
      return <BookOpen className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "products":
      return <ClipboardList className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "orders":
      return <FileText className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "taxonomy":
      return <Layers className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "comments":
      return <MessageSquareText className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "corrections":
      return <ClipboardList className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "day101":
      return <Calendar className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "liveClasses":
      return <PlayCircle className={className} strokeWidth={1.75} aria-hidden="true" />;
  }
}

function NavList({
  navAriaLabel,
  navGroups,
  currentSection,
  collapsed,
  isGroupExpanded,
  onToggleGroup,
  idPrefix = "nav-group",
  onNavigate,
}: {
  readonly navAriaLabel: string;
  readonly navGroups: readonly AdminNavGroup[];
  readonly currentSection: string;
  readonly collapsed: boolean;
  readonly isGroupExpanded: (groupId: string) => boolean;
  readonly onToggleGroup: (groupId: string) => void;
  readonly idPrefix?: string;
  readonly onNavigate?: () => void;
}) {
  const renderLink = (item: AdminNavItem) => {
    const active = currentSection === item.key;
    const hasBadge = typeof item.badge === "number" && item.badge > 0;

    return (
      <Link
        href={item.href}
        prefetch={false}
        aria-current={active ? "page" : undefined}
        aria-label={collapsed ? item.label : undefined}
        title={item.label}
        onClick={onNavigate}
        className={`relative flex min-h-control-lg items-center rounded-control text-body transition-colors ${
          collapsed ? "w-full justify-center px-0" : "gap-2.5 px-3"
        } ${
          active
            ? "bg-[var(--admin-accent)] font-medium text-[var(--admin-on-accent)] shadow-sm"
            : "text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
        }`}
      >
        <NavIcon iconKey={item.iconKey} />
        {!collapsed ? <span className="min-w-0 flex-1 truncate">{item.label}</span> : null}
        {hasBadge ? (
          collapsed ? (
            <span
              aria-hidden="true"
              className="absolute right-2 top-2 h-2 w-2 rounded-pill bg-[var(--admin-alert)] ring-2 ring-[var(--admin-surface)]"
            />
          ) : (
            <span
              className={`inline-flex min-w-[20px] items-center justify-center rounded-pill px-1.5 py-1 text-meta font-semibold leading-none tabular-nums ${
                active
                  ? "bg-[var(--admin-on-accent)]/20 text-[var(--admin-on-accent)]"
                  : "bg-[var(--admin-alert)] text-[var(--admin-on-accent)]"
              }`}
            >
              {item.badge}
            </span>
          )
        ) : null}
        <AdminNavPendingIndicator />
      </Link>
    );
  };

  return (
    <div className="flex h-full flex-col justify-between gap-4">
      <nav aria-label={navAriaLabel} className="flex flex-col gap-3">
        {navGroups.map((group, groupIdx) => {
          // Em modo ícone (rail recolhido) não há accordion: todos os grupos ficam visíveis.
          const groupCollapsed = !collapsed && !isGroupExpanded(group.id);
          const listId = `${idPrefix}-${group.id}`;
          return (
            <div
              key={group.id}
              className={groupIdx > 0 ? "border-t border-[var(--admin-border)]/70 pt-3" : ""}
            >
              {!collapsed ? (
                <button
                  type="button"
                  aria-expanded={!groupCollapsed}
                  aria-controls={listId}
                  onClick={() => onToggleGroup(group.id)}
                  className="mb-1.5 flex min-h-control-sm w-full cursor-pointer items-center justify-between gap-2 rounded-control px-3 text-left text-meta font-semibold uppercase tracking-[0.07em] text-[var(--admin-text-muted)] transition-colors hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
                >
                  <span className="min-w-0 truncate">{group.heading}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                      groupCollapsed ? "-rotate-90" : ""
                    }`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>
              ) : null}
              <ul id={listId} className="space-y-1" hidden={groupCollapsed}>
                {group.items.map((item) => (
                  <li key={item.key}>
                    {renderLink(item)}
                    {!collapsed && item.children?.length ? (
                      <ul className="mb-1 mt-0.5 space-y-0.5 border-l border-[var(--admin-border)]/70 pl-4">
                        {item.children.map((child) => (
                          <li key={child.key}>
                            <Link
                              href={child.href}
                              prefetch={false}
                              aria-current={currentSection === child.key ? "page" : undefined}
                              onClick={onNavigate}
                              className={`flex min-h-control-md items-center rounded-control px-3 text-meta transition-colors ${
                                currentSection === child.key
                                  ? "bg-[var(--admin-surface-muted)] font-semibold text-[var(--admin-text)]"
                                  : "text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
                              }`}
                            >
                              {child.label}
                              <AdminNavPendingIndicator />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
    </div>
  );
}

/**
 * Moldura visual própria "Caderno Modular" (Opção 4):
 * rail lateral flutuante arredondado (`16px`) colapsável no desktop,
 * drawer `<dialog>` nativo no mobile, fundo pedra-pérola suave e
 * toasts persistentes escopados à identidade do Estúdio.
 */
function AdminStudioFrameInner({
  otherLocale,
  currentSection,
  currentPath,
  brandName,
  brandSubtitle,
  roleBadge,
  actorInitials,
  actorLabel,
  actorEmail,
  actorProfile,
  logoutLabel,
  navAriaLabel,
  navGroups,
  breadcrumbAriaLabel,
  breadcrumbItems,
  title,
  subtitle,
  collapseSidebarLabel,
  expandSidebarLabel,
  menuButtonLabel,
  closeMenuLabel,
  viewSiteLabel,
  studentAreaLabel,
  switchLanguageAriaLabel,
  switchLanguageText,
  themeLabels,
  children,
}: AdminStudioFrameProps) {
  const drawerRef = useRef<HTMLDialogElement | null>(null);
  const { focusMode } = useAdminStudioFocus();
  const userCollapsed = useSyncExternalStore(
    subscribeSidebar,
    getSidebarSnapshot,
    getSidebarServerSnapshot,
  );
  // Em Modo Estúdio Expandido a barra lateral permanece visível apenas com ícones
  const collapsed = focusMode ? true : userCollapsed;

  const navGroupPreferences = useSyncExternalStore(
    subscribeNavGroupPreferences,
    getNavGroupPreferencesSnapshot,
    getNavGroupPreferencesServerSnapshot,
  );
  const activeGroupId = activeNavGroupId(navGroups, currentSection, currentPath);
  // Grupo ativo nasce aberto; recolhê-lo por clique vale só enquanto a rota ativa não muda.
  const [collapseOverride, setCollapseOverride] = useState<ActiveGroupCollapseOverride | null>(
    null,
  );
  if (collapseOverride !== null && collapseOverride.activeGroupId !== activeGroupId) {
    setCollapseOverride(null);
  }
  const activeCollapseOverride = reconcileActiveCollapseOverride(collapseOverride, activeGroupId);

  function isGroupExpanded(groupId: string): boolean {
    return isNavGroupExpanded({
      groupId,
      activeGroupId,
      preferences: navGroupPreferences,
      collapseOverride: activeCollapseOverride,
    });
  }

  function toggleGroup(groupId: string) {
    const expanded = isGroupExpanded(groupId);
    persistNavGroupPreferences(toggleNavGroup(navGroupPreferences, groupId, expanded));
    if (groupId === activeGroupId) {
      setCollapseOverride(expanded ? { groupId, activeGroupId } : null);
    }
  }

  function toggleCollapsed() {
    const next = !userCollapsed;
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignorar indisponibilidade de storage
    }
    sidebarListeners.forEach((listener) => listener());
  }

  // O drawer mobile vem primeiro no DOM para ser o primeiro <dialog> do markup SSR (o
  // AdminProfileMenu também monta um SideDrawer <dialog> dentro do rail).
  const mobileDrawer = (
    <dialog
      ref={drawerRef}
      aria-label={navAriaLabel}
      className="jp-mobile-drawer"
      onClick={(event) => {
        if (event.target === drawerRef.current) {
          drawerRef.current?.close();
        }
      }}
    >
      <div className="jp-mobile-drawer-sheet flex flex-col p-4">
        <div className="mb-4 flex items-center justify-between border-b border-[var(--admin-border)] pb-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-pill bg-[var(--admin-accent)] text-meta font-semibold text-[var(--admin-on-accent)]">
              {actorInitials}
            </span>
            <div>
              <p className="text-body font-semibold text-[var(--admin-text)]">{brandName}</p>
              <p className="text-meta text-[var(--admin-text-muted)]">{brandSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => drawerRef.current?.close()}
            aria-label={closeMenuLabel}
            className="inline-flex min-h-control-lg min-w-control-lg cursor-pointer items-center justify-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">
          <NavList
            navAriaLabel={navAriaLabel}
            navGroups={navGroups}
            currentSection={currentSection}
            collapsed={false}
            isGroupExpanded={isGroupExpanded}
            onToggleGroup={toggleGroup}
            idPrefix="nav-group-mobile"
            onNavigate={() => drawerRef.current?.close()}
          />
        </div>
        <div className="mt-4 border-t border-[var(--admin-border)] pt-3">
          <ReadingThemeControl
            variant="studio"
            label={themeLabels.label}
            lightLabel={themeLabels.light}
            sepiaLabel={themeLabels.sepia}
            darkLabel={themeLabels.dark}
            systemLabel={themeLabels.system}
          />
        </div>
        <div className="mt-3">
          <AdminProfileMenu
            initials={actorInitials}
            name={actorLabel}
            email={actorEmail}
            profile={actorProfile}
            roleBadge={roleBadge}
          />
        </div>
      </div>
    </dialog>
  );

  return (
    <div className="jp-admin-studio min-h-screen bg-[var(--admin-bg)] text-[var(--admin-text)]">
      <AdminToastProvider>
        {mobileDrawer}
        <div
          className={`flex w-full min-w-0 gap-4 p-3 sm:p-4 lg:gap-5 ${
            focusMode ? "lg:p-3" : "lg:p-5"
          }`}
        >
          {/* Rail lateral flutuante arredondado colapsável (Desktop) */}
          <aside
            aria-label={navAriaLabel}
            className={`sticky hidden shrink-0 flex-col rounded-bento border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3 shadow-[var(--admin-shadow)] transition-[width] duration-200 lg:flex ${
              focusMode ? "top-3 h-[calc(100dvh-1.5rem)]" : "top-5 h-[calc(100dvh-2.5rem)]"
            } ${collapsed ? "w-[76px]" : "w-[240px]"}`}
          >
            {/* Topo do Rail: monograma + título + botão de colapsar */}
            <div
              className={`mb-4 flex items-center border-b border-[var(--admin-border)]/70 pb-3 ${
                collapsed ? "flex-col gap-2" : "justify-between gap-2"
              }`}
            >
              <Link
                href="/admin"
                title={brandName}
                className="flex min-w-0 items-center gap-2.5 rounded-control"
              >
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-pill bg-[var(--admin-accent)] text-meta font-semibold tracking-tight text-[var(--admin-on-accent)]">
                  {actorInitials}
                </span>
                {!collapsed ? (
                  <span className="min-w-0">
                    <span className="block truncate text-body font-semibold leading-tight text-[var(--admin-text)]">
                      {brandName}
                    </span>
                    <span className="block truncate text-meta text-[var(--admin-text-muted)]">
                      {brandSubtitle}
                    </span>
                  </span>
                ) : null}
              </Link>

              {!focusMode ? (
                <button
                  type="button"
                  aria-expanded={!collapsed}
                  aria-label={collapsed ? expandSidebarLabel : collapseSidebarLabel}
                  title={collapsed ? expandSidebarLabel : collapseSidebarLabel}
                  onClick={toggleCollapsed}
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-control text-[var(--admin-text-muted)] transition-colors hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
                >
                  {collapsed ? (
                    <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              ) : null}
            </div>

            {/* Navegação rolável */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden">
              <NavList
                navAriaLabel={navAriaLabel}
                navGroups={navGroups}
                currentSection={currentSection}
                collapsed={collapsed}
                isGroupExpanded={isGroupExpanded}
                onToggleGroup={toggleGroup}
              />
            </div>

            {/* Rodapé do rail: perfil em drawer (nome, contato e Sair) ou logout no modo ícone */}
            {!collapsed ? (
              <div className="mt-3">
                <AdminProfileMenu
                  initials={actorInitials}
                  name={actorLabel}
                  email={actorEmail}
                  profile={actorProfile}
                  roleBadge={roleBadge}
                />
              </div>
            ) : (
              <div className="mt-3">
                <AdminLogoutButton
                  label={logoutLabel}
                  className="inline-flex min-h-control-md w-full cursor-pointer items-center justify-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)] disabled:opacity-60"
                />
              </div>
            )}
          </aside>

          {/* Coluna Principal — largura máxima do DS §5 (1480px), centralizada ao lado do rail (UX-08) */}
          <div
            className={`mx-auto flex w-full min-w-0 max-w-[1480px] flex-1 flex-col ${focusMode ? "gap-0" : "gap-5"}`}
          >
            {/* Cabeçalho em 2 linhas limpas — oculto em Modo Estúdio Expandido */}
            {!focusMode ? (
              <header className="flex flex-col gap-3 px-1 pt-0.5">
              {/* Linha 1: Breadcrumb à esquerda + Tema e atalhos à direita */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    aria-label={menuButtonLabel}
                    onClick={() => drawerRef.current?.showModal()}
                    className="inline-flex min-h-control-md min-w-control-md shrink-0 cursor-pointer items-center justify-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text)] shadow-[var(--admin-shadow)] hover:bg-[var(--admin-surface-muted)] lg:hidden"
                  >
                    <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                  <AdminBreadcrumb
                    ariaLabel={breadcrumbAriaLabel}
                    items={breadcrumbItems}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="hidden md:block">
                    <ReadingThemeControl
                      variant="studio"
                      label={themeLabels.label}
                      lightLabel={themeLabels.light}
                      sepiaLabel={themeLabels.sepia}
                      darkLabel={themeLabels.dark}
                      systemLabel={themeLabels.system}
                    />
                  </div>
                  <Link
                    href="/"
                    target="_blank"
                    rel="noopener noreferrer"
                    title={viewSiteLabel}
                    className="inline-flex min-h-control-md items-center gap-2 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-medium text-[var(--admin-text)] shadow-[var(--admin-shadow)] hover:bg-[var(--admin-surface-muted)]"
                  >
                    <span>{viewSiteLabel}</span>
                    <ExternalLink className="h-3.5 w-3.5 text-[var(--admin-text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                  <Link
                    href="/aluno"
                    title={studentAreaLabel}
                    className="inline-flex min-h-control-md items-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-medium text-[var(--admin-text)] shadow-[var(--admin-shadow)] hover:bg-[var(--admin-surface-muted)]"
                  >
                    {studentAreaLabel}
                  </Link>
                  <Link
                    href={currentPath}
                    locale={otherLocale}
                    title={switchLanguageAriaLabel}
                    aria-label={switchLanguageAriaLabel}
                    className="inline-flex min-h-control-md items-center rounded-pill border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-semibold text-[var(--admin-text)] shadow-[var(--admin-shadow)] hover:bg-[var(--admin-surface-muted)]"
                  >
                    {switchLanguageText}
                  </Link>
                </div>
              </div>

              {/* Linha 2: Título e subtítulo */}
              <div className="space-y-1">
                <h1 className="text-section font-semibold tracking-[-0.02em] text-[var(--admin-text)]">
                  {title}
                </h1>
                {subtitle ? (
                  <p className="max-w-[72ch] text-body leading-relaxed text-[var(--admin-text-muted)]">
                    {subtitle}
                  </p>
                ) : null}
              </div>
              </header>
            ) : null}

            <main
              id="conteudo-principal"
              tabIndex={-1}
              className={`flex-1 ${focusMode ? "pb-2" : "pb-6"}`}
            >
              {children}
            </main>
          </div>
        </div>
      </AdminToastProvider>
    </div>
  );
}

export function AdminStudioFrame(props: AdminStudioFrameProps) {
  return (
    <AdminStudioFocusProvider>
      <AdminStudioFrameInner {...props} />
    </AdminStudioFocusProvider>
  );
}
