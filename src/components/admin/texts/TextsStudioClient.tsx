"use client";

import { SiteTextsPanel } from "@/components/admin/texts/SiteTextsPanel";
import type { SiteTextLocale, SiteTextUpdatePayload } from "@/components/admin/texts/types";
import { useAdminToast, useDebouncedValue } from "@/components/admin/ui";
import type { AdminSiteTextsView } from "@/domain/admin/types";
import { useTranslateKey } from "@/i18n/translate-key";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

interface ApiErrorPayload {
  readonly error?: { readonly messageKey?: string };
}

export interface TextsStudioClientProps {
  readonly initialTexts: AdminSiteTextsView;
  readonly initialNamespace: string;
}

/**
 * Orquestrador da aba Textos da Aparência (`/admin/site/aparencia?tab=textos`, Fase F — #126):
 * busca/namespace de textos da UI no servidor, salvamento em lote de overrides PT/IT e
 * restauração de chaves para o padrão. O menu deixou de viver aqui (vive na aba Menu, lista
 * única `NavItemsPanel`).
 *
 * @param props Textos iniciais (namespace padrão) carregados pelo Server Component.
 * @returns `SiteTextsPanel` com os handlers de busca, salvamento e restauração.
 * @throws Nunca lança — falhas de API viram toasts com a `messageKey` retornada.
 * @example
 * <TextsStudioClient initialTexts={{ items: [], namespaces: ["nav"] }} initialNamespace="nav" />
 */
export function TextsStudioClient({ initialTexts, initialNamespace }: TextsStudioClientProps) {
  const t = useTranslations("adminStudio.texts");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [texts, setTexts] = useState<AdminSiteTextsView>(initialTexts);
  const [textsVersion, setTextsVersion] = useState(0);
  const [namespace, setNamespace] = useState(initialNamespace);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [loadingTexts, setLoadingTexts] = useState(false);
  const [savingTexts, setSavingTexts] = useState(false);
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

  return (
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
  );
}