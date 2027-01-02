"use client";

import { useTranslations } from "next-intl";
import { ConfirmInlineAction } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import type { StockMediaProvider } from "@/domain/admin/types";
import type { MediaProviderKeysState } from "./useMediaProviderKeys";

export interface MediaProvidersManagerProps extends MediaProviderKeysState {
  readonly variant: "settings" | "hub";
}

/**
 * UI compartilhada de gestão das chaves dos bancos de imagens.
 *
 * - `settings`: seção "Bancos de imagens" de `/admin/integracoes` (form horizontal + lista dividida).
 * - `hub`: drawer "Bancos de Imagens" de `/admin/integracoes` (form vertical + cartões).
 *
 * O estado e as chamadas de API vêm de `useMediaProviderKeys`; este componente só muda a casca visual,
 * preservando ids/estrutura usados pelos testes e pelo E2E (DT-07).
 *
 * @param props Variante visual + estado retornado por `useMediaProviderKeys`.
 * @returns Formulário de chave e lista de provedores configurados.
 * @throws Nunca lança — erros de API são tratados no hook.
 * @example
 * const mediaKeys = useMediaProviderKeys(initialMediaProviders);
 * <MediaProvidersManager variant="settings" {...mediaKeys} />
 */
export function MediaProvidersManager({
  variant,
  providers,
  selectedProvider,
  setSelectedProvider,
  apiKey,
  setApiKey,
  saving,
  saveKey,
  deleteKey,
}: MediaProvidersManagerProps) {
  const t = useTranslations();

  if (variant === "hub") {
    return (
      <div className="flex flex-col gap-5">
        <form
          onSubmit={(e) => void saveKey(e)}
          className="flex flex-col gap-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-4"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="hub-media-provider" className="text-meta font-medium">
              {t("integrations.providerSelectLabel")}
            </label>
            <select
              id="hub-media-provider"
              value={selectedProvider}
              onChange={(e) => setSelectedProvider(e.target.value as StockMediaProvider)}
              className="jp-input"
            >
              <option value="UNSPLASH">Unsplash</option>
              <option value="PEXELS">Pexels</option>
              <option value="PIXABAY">Pixabay</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="hub-media-key" className="text-meta font-medium">
              {t("integrations.apiKeyInputLabel")}
            </label>
            <input
              id="hub-media-key"
              type="password"
              placeholder={t("integrations.apiKeyPlaceholder")}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="jp-input"
            />
          </div>
          <Button type="submit" disabled={saving} className="min-h-control-lg">
            {t("adminStudio.saveCta")}
          </Button>
        </form>

        <ul className="space-y-2">
          {providers.map((item) => (
            <li
              key={item.provider}
              className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-[var(--admin-border)] p-3.5 text-body"
            >
              <div>
                <p className="font-semibold text-[var(--admin-text)]">{item.displayName}</p>
                <p className="text-meta text-[var(--admin-text-muted)]">
                  {item.configured
                    ? `${item.keyHint ?? "✓"} (${item.source})`
                    : t("adminStudio.hub.statusPending")}
                </p>
              </div>
              {item.configured && item.source === "DATABASE" ? (
                <ConfirmInlineAction
                  triggerLabel={t("adminStudio.deleteCta")}
                  triggerSrSuffix={item.displayName}
                  confirmMessage={t("adminStudio.confirmRemoveKeyMessage", {
                    provider: item.displayName,
                  })}
                  confirmLabel={t("adminStudio.confirmDeleteCta")}
                  cancelLabel={t("adminStudio.cancelCta")}
                  onConfirm={() => deleteKey(item.provider)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 p-5 sm:p-8">
      <div className="border-b border-[var(--color-hairline)] pb-4">
        <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
          {t("adminStudio.mediaProvidersTitle")}
        </h2>
        <p className="mt-1 text-meta leading-relaxed text-[var(--color-secondary)]">
          {t("adminStudio.mediaProvidersSubtitle")}
        </p>
      </div>

      <form
        onSubmit={(e) => void saveKey(e)}
        className="flex flex-wrap items-end gap-3 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-4"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="stock-provider-select" className="text-meta font-medium">
            {t("adminStudio.table.provider")}
          </label>
          <select
            id="stock-provider-select"
            value={selectedProvider}
            onChange={(e) => setSelectedProvider(e.target.value as StockMediaProvider)}
            className="jp-input w-auto min-w-[160px]"
          >
            <option value="UNSPLASH">Unsplash</option>
            <option value="PEXELS">Pexels</option>
            <option value="PIXABAY">Pixabay</option>
          </select>
        </div>
        <div className="flex min-w-[240px] flex-1 flex-col gap-1">
          <label htmlFor="stock-provider-key" className="text-meta font-medium">
            {t("adminStudio.accessKeyLabel")}
          </label>
          <input
            id="stock-provider-key"
            type="password"
            placeholder={t("adminStudio.accessKeyPlaceholder")}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="jp-input"
          />
        </div>
        <Button type="submit" disabled={saving} className="min-h-control-lg">
          {t("adminStudio.saveCta")}
        </Button>
      </form>

      <ul className="divide-y divide-[var(--color-hairline)] rounded-card border border-[var(--color-hairline)]">
        {providers.map((item) => (
          <li
            key={item.provider}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-body"
          >
            <div>
              <span className="font-medium text-[var(--color-primary)]">{item.displayName}</span>
              <span className="ms-2 text-meta text-[var(--color-secondary)]">
                {item.configured
                  ? `${item.keyHint ?? "✓"} (${item.source})`
                  : t("integrations.statusNotConfigured")}
              </span>
            </div>
            {item.configured && item.source === "DATABASE" ? (
              <ConfirmInlineAction
                triggerLabel={t("adminStudio.deleteCta")}
                triggerSrSuffix={item.displayName}
                confirmMessage={t("adminStudio.confirmRemoveKeyMessage", {
                  provider: item.displayName,
                })}
                confirmLabel={t("adminStudio.confirmDeleteCta")}
                cancelLabel={t("adminStudio.cancelCta")}
                onConfirm={() => deleteKey(item.provider)}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
