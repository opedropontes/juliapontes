"use client";

import { SiteMenusClient } from "@/components/admin/site/SiteMenusClient";
import { TextsStudioClient } from "@/components/admin/texts/TextsStudioClient";
import { SegmentedControl, type SegmentedOption } from "@/components/admin/ui";
import type { AdminNavigationItemRecord, AdminSiteTextsView } from "@/domain/admin/types";
import type { UiThemeConfig } from "@/domain/content/types";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AdminAppearanceClient } from "./AdminAppearanceClient";
import {
  APPEARANCE_TAB_IDS,
  appearanceTabHref,
  DEFAULT_APPEARANCE_TAB,
  isAppearanceTabId,
  isAppearanceThemeTab,
  type AppearanceTabId,
} from "./appearance-tabs";
import { useAppearanceThemeDraft, type AppearanceThemeDraft } from "./useAppearanceThemeDraft";

export interface AppearanceTabsClientProps {
  /** Aba inicial resolvida pelo Server Component a partir de `searchParams.tab`. */
  readonly initialTab?: AppearanceTabId;
  /** Tema salvo (ou `DEFAULT_UI_THEME`) — usado pelas abas Preview/Cores/Fontes/Marca. */
  readonly initialTheme: UiThemeConfig;
  /** Tema padrão para o botão "Restaurar padrões". */
  readonly defaultTheme: UiThemeConfig;
  /** Itens de menu (`navigation_items`) para a aba Menu. */
  readonly initialNavItems: readonly AdminNavigationItemRecord[];
  /** Textos da UI (namespace padrão) para a aba Textos. */
  readonly initialTexts: AdminSiteTextsView;
  /** Namespace padrão da aba Textos (ex.: `nav`). */
  readonly initialNamespace: string;
}

/**
 * Cliente da página única de Aparência (`/admin/site/aparencia?tab=`): exibe o
 * `SegmentedControl` (Pré-visualização | Cores | Fontes | Marca | Menu | Textos), troca a aba
 * na URL via `router.replace` e renderiza o painel correspondente — tema pelo
 * `AdminAppearanceClient`, menu pelo `NavItemsPanel` único (`SiteMenusClient`) e textos pelo
 * `TextsStudioClient`. O rascunho do tema vive fora da visão remontada por `?tab=`, então
 * editar Cores e trocar para Fontes/Marca preserva mudanças não salvas.
 *
 * @param props Dados pré-carregados no servidor e aba inicial vinda de `?tab=`.
 * @returns Seletor de abas + painel da aba ativa.
 * @throws Nunca lança — falhas de API viram toasts nos componentes filhos.
 * @example
 * <AppearanceTabsClient initialTab="cores" initialTheme={theme} defaultTheme={DEFAULT_UI_THEME}
 *   initialNavItems={[]} initialTexts={{ items: [], namespaces: ["nav"] }} initialNamespace="nav" />
 */
export function AppearanceTabsClient({
  initialTab = DEFAULT_APPEARANCE_TAB,
  initialTheme,
  defaultTheme,
  initialNavItems,
  initialTexts,
  initialNamespace,
}: AppearanceTabsClientProps) {
  // Rascunho do tema acima da visão remontada (`key={initialTab}`): trocar de aba não perde edições.
  const draft = useAppearanceThemeDraft(initialTheme, defaultTheme);
  return (
    <AppearanceTabsView
      key={initialTab}
      initialTab={initialTab}
      draft={draft}
      initialNavItems={initialNavItems}
      initialTexts={initialTexts}
      initialNamespace={initialNamespace}
    />
  );
}

interface AppearanceTabsViewProps {
  readonly initialTab: AppearanceTabId;
  readonly draft: AppearanceThemeDraft;
  readonly initialNavItems: readonly AdminNavigationItemRecord[];
  readonly initialTexts: AdminSiteTextsView;
  readonly initialNamespace: string;
}

/** Visão interna com estado local da aba ativa (remontada quando `initialTab` muda no servidor). */
function AppearanceTabsView({
  initialTab,
  draft,
  initialNavItems,
  initialTexts,
  initialNamespace,
}: AppearanceTabsViewProps) {
  const t = useTranslations("adminStudio.appearance");
  const router = useRouter();
  const [tab, setTab] = useState<AppearanceTabId>(initialTab);

  const options: readonly SegmentedOption<AppearanceTabId>[] = APPEARANCE_TAB_IDS.map((id) => ({
    value: id,
    label: t(`tabs.${id}`),
  }));

  function handleTabChange(next: string) {
    if (!isAppearanceTabId(next)) return;
    setTab(next);
    router.replace(appearanceTabHref(next));
  }

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        label={t("tabsAriaLabel")}
        options={options}
        value={tab}
        onChange={handleTabChange}
      />
      {isAppearanceThemeTab(tab) ? (
        <AdminAppearanceClient draft={draft} section={tab} />
      ) : tab === "menu" ? (
        <SiteMenusClient initialNavItems={initialNavItems} />
      ) : (
        <TextsStudioClient initialTexts={initialTexts} initialNamespace={initialNamespace} />
      )}
    </div>
  );
}