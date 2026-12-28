"use client";

import { useAdminToast, useDebouncedValue } from "@/components/admin/ui";
import type { AdminNavigationItemRecord, AdminSiteTextsView } from "@/domain/admin/types";
import { useTranslateKey } from "@/i18n/translate-key";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { NavItemsPanel } from "./NavItemsPanel";
import { SiteTextsPanel } from "./SiteTextsPanel";
import type { NavigationItemPayload, SiteTextLocale, SiteTextUpdatePayload } from "./types";

type TextsTab = "texts" | "header" | "footer";

const TAB_IDS: readonly { readonly id: TextsTab; readonly tabId: string }[] = [
  { id: "texts", tabId: "texts-tab-texts" },
  { id: "header", tabId: "texts-tab-header" },
  { id: "footer", tabId: "texts-tab-footer" },
];

function tabClassName(active: boolean): string {
  return `inline-flex min-h-[38px] cursor-pointer items-center rounded-control border-b-2 px-3.5 text-meta font-medium transition-colors ${
    active
      ? "border-[var(--admin-accent)] text-[var(--admin-text)]"
      : "border-transparent text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
  }`;
}

interface ApiErrorPayload {
  readonly error?: { readonly messageKey?: string };
}

export interface TextsStudioClientProps {
  readonly initialTexts: AdminSiteTextsView;
  readonly initialNavItems: readonly AdminNavigationItemRecord[];
  readonly initialNamespace: string;
}

/**
 * Orquestrador de `/admin/textos` (item 3 do PO — ADR-0011 §2/§3): abas "Textos da UI",
 * "Menu do cabeçalho" e "Menu do rodapé", filtro/busca de textos no servidor, salvamento em
 * lote e CRUD dos itens de menu. Erros de API viram toasts com a `messageKey` retornada.
 *
 * @param props Dados pré-carregados pelo Server Component (`/admin/textos`).
 * @returns Abas acessíveis + painel ativo.
 * @throws Nunca lança — falhas viram toasts.
 * @example
 * <TextsStudioClient initialTexts={{ items: [], namespaces: ["nav"] }} initialNavItems={[]} initialNamespace="nav" />
 */
export function TextsStudioClient({
  initialTexts,
  initialNavItems,
  initialNamespace,
}: TextsStudioClientProps) {
  const t = useTranslations("adminStudio.texts");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [tab, setTab] = useState<TextsTab>("texts");
  const [texts, setTexts] = useState<AdminSiteTextsView>(initialTexts);
  const [textsVersion, setTextsVersion] = useState(0);
  const [namespace, setNamespace] = useState(initialNamespace);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [loadingTexts, setLoadingTexts] = useState(false);
  const [savingTexts, setSavingTexts] = useState(false);
  const [navItems, setNavItems] = useState<readonly AdminNavigationItemRecord[]>(initialNavItems);
  const [navVersion, setNavVersion] = useState(0);
  const [busyNavId, setBusyNavId] = useState<string | null>(null);
  const firstTextsEffect = useRef(true);

  const loadTexts = useCallback(
    async (nextNamespace: string, query: string) => {
      setLoadingTexts(true);
      try {
        const params = new URLSearchParams({ namespace: nextNamespace });
        if (query) params.set("q", query);
        const res = await fetch(`/api/admin/site-texts?${params.toString()}`, { cache: "no-store" });
        const data = (await res.json().catch(() => ({}))) as Partial<AdminSiteTextsView> &
          ApiErrorPayload;
        if (!res.ok || !Array.isArray(data.items) || !Array.isArray(data.namespaces)) {
          pushToast({
            tone: "error",
            title: translateKey(data.error?.messageKey ?? "adminStudio.texts.errors.loadFailed"),
          });
          return;
        }
        setTexts({ items: data.items, namespaces: data.namespaces });
        setTextsVersion((prev) => prev + 1);
      } finally {
        setLoadingTexts(false);
      }
    },
    [pushToast, translateKey],
  );

  useEffect(() => {
    if (firstTextsEffect.current) {
      firstTextsEffect.current = false;
      return;
    }
    void loadTexts(namespace, debouncedSearch);
  }, [namespace, debouncedSearch, loadTexts]);

  async function reloadNav() {
    const res = await fetch("/api/admin/navigation", { cache: "no-store" });
    const data = (await res.json().catch(() => ({}))) as {
      readonly items?: AdminNavigationItemRecord[];
    } & ApiErrorPayload;
    if (!res.ok || !Array.isArray(data.items)) {
      pushToast({
        tone: "error",
        title: translateKey(data.error?.messageKey ?? "adminStudio.texts.menu.errors.loadFailed"),
      });
      return;
    }
    setNavItems(data.items);
    setNavVersion((prev) => prev + 1);
  }

  async function putTexts(
    updates: readonly SiteTextUpdatePayload[],
    successTitle: string,
  ): Promise<boolean> {
    setSavingTexts(true);
    try {
      const res = await fetch("/api/admin/site-texts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      const data = (await res.json().catch(() => ({}))) as ApiErrorPayload;
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "adminStudio.texts.errors.saveFailed"),
        });
        return false;
      }
      pushToast({ tone: "success", title: successTitle });
      await loadTexts(namespace, debouncedSearch);
      return true;
    } finally {
      setSavingTexts(false);
    }
  }

  async function handleSaveTexts(updates: readonly SiteTextUpdatePayload[]): Promise<boolean> {
    if (updates.length === 0) return false;
    return putTexts(updates, t("savedSuccess"));
  }

  async function handleRestoreText(key: string, locale: SiteTextLocale): Promise<void> {
    await putTexts([{ key, locale, value: null }], t("restoredSuccess"));
  }

  async function handleSaveNav(payload: NavigationItemPayload): Promise<boolean> {
    setBusyNavId(payload.id ?? "new");
    try {
      const res = await fetch("/api/admin/navigation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as ApiErrorPayload;
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "adminStudio.texts.menu.errors.saveFailed"),
        });
        return false;
      }
      pushToast({ tone: "success", title: t("menu.savedSuccess") });
      await reloadNav();
      return true;
    } finally {
      setBusyNavId(null);
    }
  }

  async function handleDeleteNav(itemId: string): Promise<void> {
    setBusyNavId(itemId);
    try {
      const res = await fetch(`/api/admin/navigation/${itemId}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as ApiErrorPayload;
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(
            data.error?.messageKey ?? "adminStudio.texts.menu.errors.deleteFailed",
          ),
        });
        return;
      }
      pushToast({ tone: "success", title: t("menu.deletedSuccess") });
      await reloadNav();
    } finally {
      setBusyNavId(null);
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const index = TAB_IDS.findIndex((item) => item.id === tab);
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const next = TAB_IDS[(index + delta + TAB_IDS.length) % TAB_IDS.length];
    if (!next) return;
    setTab(next.id);
    document.getElementById(next.tabId)?.focus();
  }

  const headerItems = navItems.filter((item) => item.area === "HEADER");
  const footerItems = navItems.filter((item) => item.area === "FOOTER");

  return (
    <section className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label={t("tabsLabel")}
        className="flex flex-wrap gap-1 border-b border-[var(--admin-border)]"
      >
        <button
          id="texts-tab-texts"
          type="button"
          role="tab"
          aria-selected={tab === "texts"}
          aria-controls="texts-panel-texts"
          tabIndex={tab === "texts" ? 0 : -1}
          onClick={() => setTab("texts")}
          onKeyDown={handleTabKeyDown}
          className={tabClassName(tab === "texts")}
        >
          {t("tabTexts")}
        </button>
        <button
          id="texts-tab-header"
          type="button"
          role="tab"
          aria-selected={tab === "header"}
          aria-controls="texts-panel-header"
          tabIndex={tab === "header" ? 0 : -1}
          onClick={() => setTab("header")}
          onKeyDown={handleTabKeyDown}
          className={tabClassName(tab === "header")}
        >
          {t("tabHeader")}
        </button>
        <button
          id="texts-tab-footer"
          type="button"
          role="tab"
          aria-selected={tab === "footer"}
          aria-controls="texts-panel-footer"
          tabIndex={tab === "footer" ? 0 : -1}
          onClick={() => setTab("footer")}
          onKeyDown={handleTabKeyDown}
          className={tabClassName(tab === "footer")}
        >
          {t("tabFooter")}
        </button>
      </div>

      <div
        id="texts-panel-texts"
        role="tabpanel"
        aria-labelledby="texts-tab-texts"
        hidden={tab !== "texts"}
      >
        {tab === "texts" ? (
          <SiteTextsPanel
            key={`texts-${namespace}-${debouncedSearch}-${textsVersion}`}
            data={texts}
            namespace={namespace}
            search={search}
            loading={loadingTexts}
            saving={savingTexts}
            onNamespaceChange={setNamespace}
            onSearchChange={setSearch}
            onSave={handleSaveTexts}
            onRestore={handleRestoreText}
          />
        ) : null}
      </div>

      <div
        id="texts-panel-header"
        role="tabpanel"
        aria-labelledby="texts-tab-header"
        hidden={tab !== "header"}
      >
        {tab === "header" ? (
          <NavItemsPanel
            key={`header-${navVersion}`}
            area="HEADER"
            items={headerItems}
            busyId={busyNavId}
            onSave={handleSaveNav}
            onDelete={handleDeleteNav}
          />
        ) : null}
      </div>

      <div
        id="texts-panel-footer"
        role="tabpanel"
        aria-labelledby="texts-tab-footer"
        hidden={tab !== "footer"}
      >
        {tab === "footer" ? (
          <NavItemsPanel
            key={`footer-${navVersion}`}
            area="FOOTER"
            items={footerItems}
            busyId={busyNavId}
            onSave={handleSaveNav}
            onDelete={handleDeleteNav}
          />
        ) : null}
      </div>
    </section>
  );
}
