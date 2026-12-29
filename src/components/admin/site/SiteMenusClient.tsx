"use client";

import { NavItemsPanel } from "@/components/admin/texts/NavItemsPanel";
import type { NavigationItemPayload } from "@/components/admin/texts/types";
import { useAdminToast } from "@/components/admin/ui";
import type { AdminNavigationItemRecord } from "@/domain/admin/types";
import { useTranslateKey } from "@/i18n/translate-key";
import { useTranslations } from "next-intl";
import { useState } from "react";

interface ApiErrorPayload {
  readonly error?: { readonly messageKey?: string };
}

export interface SiteMenusClientProps {
  readonly initialNavItems: readonly AdminNavigationItemRecord[];
}

/**
 * Cliente de `/admin/site/aparencia/menus`: CRUD dos itens de menu do cabeçalho e do rodapé
 * (`navigation_items`) com recarga a partir de `/api/admin/navigation`.
 *
 * @param props Itens de navegação pré-carregados pelo Server Component.
 * @returns Dois `NavItemsPanel` (HEADER e FOOTER) com handlers de salvar/excluir.
 * @throws Nunca lança — falhas de API viram toasts com a `messageKey` retornada.
 * @example
 * <SiteMenusClient initialNavItems={navItems} />
 */
export function SiteMenusClient({ initialNavItems }: SiteMenusClientProps) {
  const t = useTranslations("adminStudio.texts");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [navItems, setNavItems] = useState<readonly AdminNavigationItemRecord[]>(initialNavItems);
  const [navVersion, setNavVersion] = useState(0);
  const [busyNavId, setBusyNavId] = useState<string | null>(null);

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

  const headerItems = navItems.filter((item) => item.area === "HEADER");
  const footerItems = navItems.filter((item) => item.area === "FOOTER");

  return (
    <div className="flex flex-col gap-6">
      <NavItemsPanel
        key={`header-${navVersion}`}
        area="HEADER"
        items={headerItems}
        busyId={busyNavId}
        onSave={handleSaveNav}
        onDelete={handleDeleteNav}
      />
      <NavItemsPanel
        key={`footer-${navVersion}`}
        area="FOOTER"
        items={footerItems}
        busyId={busyNavId}
        onSave={handleSaveNav}
        onDelete={handleDeleteNav}
      />
    </div>
  );
}
