"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { useAdminApi, useAdminToast } from "@/components/admin/ui";
import type { MediaProviderKeyStatus, StockMediaProvider } from "@/domain/admin/types";

/**
 * Estado e ações de gestão das chaves dos bancos de imagens (Unsplash/Pexels/Pixabay),
 * compartilhados entre Configurações (`/admin/configuracoes`) e Integrações (`/admin/integracoes`).
 */
export interface MediaProviderKeysState {
  readonly providers: readonly MediaProviderKeyStatus[];
  readonly selectedProvider: StockMediaProvider;
  readonly setSelectedProvider: (provider: StockMediaProvider) => void;
  readonly apiKey: string;
  readonly setApiKey: (value: string) => void;
  readonly saving: boolean;
  readonly saveKey: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  readonly deleteKey: (provider: StockMediaProvider) => Promise<void>;
}

/**
 * Hook único de gravação/remoção de chaves de bancos de imagens (`/api/admin/integrations/media/:provider`).
 *
 * Substitui os estados e handlers duplicados de `AdminSettingsClient` e `IntegrationsClient` (DT-07),
 * mantendo os mesmos toasts (`adminStudio.savedSuccess` / `adminStudio.deletedSuccess` / `errors.generic`)
 * e o mesmo mínimo de 8 caracteres para gravar a chave.
 *
 * @param initialProviders Status iniciais das chaves vindos do Server Component.
 * @returns Estado dos provedores + seleção/campo da chave + `saveKey`/`deleteKey`.
 * @throws Nunca lança — falhas de rede/HTTP viram toast de erro.
 * @example
 * const mediaKeys = useMediaProviderKeys(initialMediaProviders);
 * <MediaProvidersManager variant="hub" {...mediaKeys} />
 */
export function useMediaProviderKeys(
  initialProviders: readonly MediaProviderKeyStatus[],
): MediaProviderKeysState {
  const t = useTranslations();
  const api = useAdminApi();
  const { pushToast } = useAdminToast();
  const [providers, setProviders] = useState<readonly MediaProviderKeyStatus[]>(initialProviders);
  const [selectedProvider, setSelectedProvider] = useState<StockMediaProvider>("UNSPLASH");
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);

  async function saveKey(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (apiKey.trim().length < 8) return;
    setSaving(true);
    try {
      const result = await api.request<{ readonly providers?: readonly MediaProviderKeyStatus[] }>(
        `/api/admin/integrations/media/${selectedProvider}`,
        { method: "PUT", body: { apiKey: apiKey.trim() } },
      );
      if (!result.ok || !result.data?.providers) {
        pushToast({ tone: "error", title: api.errorTitle(result.messageKey) });
        return;
      }
      setProviders(result.data.providers);
      setApiKey("");
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } finally {
      setSaving(false);
    }
  }

  async function deleteKey(provider: StockMediaProvider): Promise<void> {
    const result = await api.request<{ readonly providers?: readonly MediaProviderKeyStatus[] }>(
      `/api/admin/integrations/media/${provider}`,
      { method: "DELETE" },
    );
    if (result.ok && result.data?.providers) {
      setProviders(result.data.providers);
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } else {
      pushToast({ tone: "error", title: t("errors.generic") });
    }
  }

  return {
    providers,
    selectedProvider,
    setSelectedProvider,
    apiKey,
    setApiKey,
    saving,
    saveKey,
    deleteKey,
  };
}
