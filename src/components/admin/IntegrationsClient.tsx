"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import { validateFormOnSubmit } from "@/components/ui/form-validation";
import type {
  AiEmbeddingProviderId,
  AiIntegrationsOverview,
  AiProviderId,
  IntegrationProviderPublicStatus,
  RagDocumentRecord,
} from "@/domain/ai-tutor/types";
import type { ProductDiscipline } from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";

export interface IntegrationsClientProps {
  readonly locale: SupportedLocale;
  readonly initialOverview: AiIntegrationsOverview;
  readonly initialDocuments: readonly RagDocumentRecord[];
  readonly products: readonly {
    readonly id: string;
    readonly title: string;
    readonly discipline: ProductDiscipline;
  }[];
}

interface NotificationBanner {
  readonly id: number;
  readonly tone: "success" | "danger" | "info";
  readonly text: string;
}

export function IntegrationsClient({
  locale,
  initialOverview,
  initialDocuments,
  products,
}: IntegrationsClientProps) {
  const t = useTranslations();

  const [overview, setOverview] = useState<AiIntegrationsOverview>(initialOverview);
  const [documents, setDocuments] = useState<readonly RagDocumentRecord[]>(initialDocuments);
  const [notification, setNotification] = useState<NotificationBanner | null>(null);

  // Estado do bloco 1: Provedor ativo & limites
  const [enabled, setEnabled] = useState(initialOverview.settings.enabled);
  const [chatProvider, setChatProvider] = useState<AiProviderId>(
    initialOverview.settings.chatProvider,
  );
  const [chatModel, setChatModel] = useState(initialOverview.settings.chatModel);
  const [embeddingProvider, setEmbeddingProvider] = useState<AiEmbeddingProviderId>(
    initialOverview.settings.embeddingProvider,
  );
  const [embeddingModel, setEmbeddingModel] = useState(initialOverview.settings.embeddingModel);
  const [dailyQuotaPerStudent, setDailyQuotaPerStudent] = useState(
    String(initialOverview.settings.dailyQuotaPerStudent),
  );
  const [globalDailyQuota, setGlobalDailyQuota] = useState(
    String(initialOverview.settings.globalDailyQuota),
  );
  const [savingSettings, setSavingSettings] = useState(false);

  // Estado da barra de adição/atualização de provedor + lista de provedores configurados
  const [selectedProviderToAdd, setSelectedProviderToAdd] = useState<AiProviderId>(() => {
    const firstUnconfigured = initialOverview.providers.find((p) => !p.configured);
    return firstUnconfigured?.provider ?? "GEMINI";
  });
  const [newApiKey, setNewApiKey] = useState("");
  const [showNewApiKey, setShowNewApiKey] = useState(false);
  const [customBaseUrl, setCustomBaseUrl] = useState(() => {
    const compat = initialOverview.providers.find((p) => p.provider === "OPENAI_COMPATIBLE");
    return compat?.baseUrl ?? "";
  });
  const [providerFormKey, setProviderFormKey] = useState(0);
  const apiKeyInputRef = useRef<HTMLInputElement | null>(null);
  const [busyProvider, setBusyProvider] = useState<string | null>(null);

  // Modal nativo <dialog> de confirmação para remoção destrutiva de chave (Modern Web Guidance)
  const removeDialogRef = useRef<HTMLDialogElement | null>(null);
  const [pendingRemoveProvider, setPendingRemoveProvider] =
    useState<IntegrationProviderPublicStatus | null>(null);

  // Estado da Base de estudos
  const [reindexing, setReindexing] = useState(false);
  const [docTitle, setDocTitle] = useState("");
  const [docDiscipline, setDocDiscipline] = useState<ProductDiscipline>("ITALIAN");
  const [docScope, setDocScope] = useState<"GLOBAL_PAID" | "PRODUCT_SPECIFIC">("GLOBAL_PAID");
  const [docProductId, setDocProductId] = useState<string>(products[0]?.id ?? "");
  const [docContent, setDocContent] = useState("");
  const [docFormKey, setDocFormKey] = useState(0);
  const [creatingDoc, setCreatingDoc] = useState(false);

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  const notify = (tone: NotificationBanner["tone"], text: string) => {
    setNotification((prev) => ({ id: (prev?.id ?? 0) + 1, tone, text }));
  };

  const selectedChatCatalog = overview.providers.find((p) => p.provider === chatProvider);
  const embeddingProviders = overview.providers.filter((p) => p.supportsEmbeddings);
  const selectedEmbeddingCatalog = embeddingProviders.find(
    (p) => p.provider === embeddingProvider,
  );

  function handleChatProviderChange(nextProvider: AiProviderId) {
    setChatProvider(nextProvider);
    const catalog = overview.providers.find((p) => p.provider === nextProvider);
    if (catalog) {
      setChatModel(catalog.defaultChatModel);
      if (catalog.supportsEmbeddings && catalog.defaultEmbeddingModel) {
        setEmbeddingProvider(nextProvider as AiEmbeddingProviderId);
        setEmbeddingModel(catalog.defaultEmbeddingModel);
      }
    }
  }

  function handleEmbeddingProviderChange(nextProvider: AiEmbeddingProviderId) {
    setEmbeddingProvider(nextProvider);
    const catalog = overview.providers.find((p) => p.provider === nextProvider);
    if (catalog?.defaultEmbeddingModel) {
      setEmbeddingModel(catalog.defaultEmbeddingModel);
    }
  }

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateFormOnSubmit(event.currentTarget)) return;

    setSavingSettings(true);
    try {
      const response = await fetch("/api/admin/integrations/ai/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          chatProvider,
          chatModel: chatModel.trim(),
          embeddingProvider,
          embeddingModel: embeddingModel.trim(),
          dailyQuotaPerStudent: Number.parseInt(dailyQuotaPerStudent, 10),
          globalDailyQuota: Number.parseInt(globalDailyQuota, 10),
        }),
      });
      const data = (await response.json()) as AiIntegrationsOverview & {
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        notify("danger", translateKey(data.error?.messageKey ?? "errors.generic"));
        return;
      }
      setOverview(data);
      notify("success", t("integrations.settingsSavedSuccess"));
    } catch {
      notify("danger", t("errors.generic"));
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleAddOrUpdateProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!validateFormOnSubmit(form)) return;

    const providerItem = overview.providers.find((p) => p.provider === selectedProviderToAdd);
    if (!providerItem) return;

    const rawKey = newApiKey.trim();
    const rawBaseUrl = customBaseUrl.trim();

    setBusyProvider(providerItem.provider);
    try {
      const payload: Record<string, string> = {};
      if (rawKey.length > 0) payload.apiKey = rawKey;
      if (providerItem.allowsCustomBaseUrl) payload.baseUrl = rawBaseUrl;

      const response = await fetch(
        `/api/admin/integrations/ai/providers/${providerItem.provider}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await response.json()) as AiIntegrationsOverview & {
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        notify("danger", translateKey(data.error?.messageKey ?? "errors.generic"));
        return;
      }

      setOverview(data);
      setNewApiKey("");
      setShowNewApiKey(false);
      form.reset();
      setProviderFormKey((prev) => prev + 1);
      notify(
        "success",
        t("integrations.keySavedSuccess", { provider: providerItem.displayName }),
      );
    } catch {
      notify("danger", t("errors.generic"));
    } finally {
      setBusyProvider(null);
    }
  }

  function handleSelectProviderForReplace(providerItem: IntegrationProviderPublicStatus) {
    setSelectedProviderToAdd(providerItem.provider);
    if (providerItem.allowsCustomBaseUrl) {
      setCustomBaseUrl(providerItem.baseUrl);
    }
    setNewApiKey("");
    setShowNewApiKey(false);
    setProviderFormKey((prev) => prev + 1);
    requestAnimationFrame(() => {
      apiKeyInputRef.current?.focus();
    });
  }

  async function handleTestProvider(providerItem: IntegrationProviderPublicStatus) {
    setBusyProvider(providerItem.provider);
    try {
      const payload: Record<string, string> = {};
      if (providerItem.allowsCustomBaseUrl && providerItem.baseUrl) {
        payload.baseUrl = providerItem.baseUrl;
      }
      if (chatProvider === providerItem.provider && chatModel.trim()) {
        payload.model = chatModel.trim();
      }

      const response = await fetch(
        `/api/admin/integrations/ai/providers/${providerItem.provider}/test`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await response.json()) as {
        readonly okMessage?: string;
        readonly overview?: AiIntegrationsOverview;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        notify("danger", translateKey(data.error?.messageKey ?? "integrations.errors.testFailed"));
        return;
      }

      if (data.overview) setOverview(data.overview);
      notify(
        "success",
        `${t("integrations.testSuccessPrefix")} ${data.okMessage ?? providerItem.displayName}`,
      );
    } catch {
      notify("danger", t("integrations.errors.unreachable"));
    } finally {
      setBusyProvider(null);
    }
  }

  function openRemoveConfirm(providerItem: IntegrationProviderPublicStatus) {
    setPendingRemoveProvider(providerItem);
    removeDialogRef.current?.showModal();
  }

  async function confirmRemoveProviderKey() {
    if (!pendingRemoveProvider) return;
    const target = pendingRemoveProvider;
    removeDialogRef.current?.close();
    setPendingRemoveProvider(null);

    setBusyProvider(target.provider);
    try {
      const response = await fetch(`/api/admin/integrations/ai/providers/${target.provider}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as AiIntegrationsOverview & {
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        notify("danger", translateKey(data.error?.messageKey ?? "errors.generic"));
        return;
      }
      setOverview(data);
      notify("info", t("integrations.keyRemovedSuccess", { provider: target.displayName }));
    } catch {
      notify("danger", t("errors.generic"));
    } finally {
      setBusyProvider(null);
    }
  }

  async function handleReindexKnowledge() {
    setReindexing(true);
    try {
      const response = await fetch("/api/admin/ai-tutor/reindex", { method: "POST" });
      const data = (await response.json()) as {
        readonly indexed?: number;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        notify("danger", translateKey(data.error?.messageKey ?? "errors.generic"));
        return;
      }

      // Recarrega visão geral e documentos atualizados
      const [ovRes, docsRes] = await Promise.all([
        fetch("/api/admin/integrations/ai"),
        fetch(`/api/admin/ai-tutor/documents?locale=${locale}`),
      ]);
      if (ovRes.ok) {
        setOverview((await ovRes.json()) as AiIntegrationsOverview);
      }
      if (docsRes.ok) {
        const docsPayload = (await docsRes.json()) as { readonly documents: readonly RagDocumentRecord[] };
        setDocuments(docsPayload.documents);
      }
      notify("success", t("integrations.reindexSuccess", { indexed: data.indexed ?? 0 }));
    } catch {
      notify("danger", t("errors.generic"));
    } finally {
      setReindexing(false);
    }
  }

  async function handleCreateDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!validateFormOnSubmit(form)) return;

    setCreatingDoc(true);
    try {
      const response = await fetch("/api/admin/ai-tutor/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: docTitle.trim(),
          discipline: docDiscipline,
          locale,
          scopeType: docScope,
          productId: docScope === "PRODUCT_SPECIFIC" ? docProductId : null,
          rawContent: docContent.trim(),
        }),
      });
      const data = (await response.json()) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        notify("danger", translateKey(data.error?.messageKey ?? "errors.generic"));
        return;
      }

      const [ovRes, docsRes] = await Promise.all([
        fetch("/api/admin/integrations/ai"),
        fetch(`/api/admin/ai-tutor/documents?locale=${locale}`),
      ]);
      if (ovRes.ok) setOverview((await ovRes.json()) as AiIntegrationsOverview);
      if (docsRes.ok) {
        const docsPayload = (await docsRes.json()) as { readonly documents: readonly RagDocumentRecord[] };
        setDocuments(docsPayload.documents);
      }

      form.reset();
      setDocTitle("");
      setDocContent("");
      setDocFormKey((prev) => prev + 1);
      notify("success", t("integrations.documentCreatedSuccess"));
    } catch {
      notify("danger", t("errors.generic"));
    } finally {
      setCreatingDoc(false);
    }
  }

  const docStatusLabel = (status: RagDocumentRecord["indexStatus"]) => {
    switch (status) {
      case "READY":
        return t("integrations.statusReady");
      case "PENDING":
        return t("integrations.statusPending");
      case "INDEXING":
        return t("integrations.statusIndexing");
      case "FAILED":
        return t("integrations.statusFailed");
    }
  };

  return (
    <div className="flex flex-col gap-10">
      {/* Região de notificações persistentes acessíveis (Modern Web Guidance) */}
      <div
        role="region"
        aria-label={t("integrations.notificationsRegion")}
        aria-live="polite"
        className="flex flex-col gap-3"
      >
        {notification ? (
          <EditorialCallout tone={notification.tone}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>{notification.text}</span>
              <button
                type="button"
                onClick={() => setNotification(null)}
                className="text-xs font-semibold underline underline-offset-2"
              >
                {t("integrations.dismissNotification")}
              </button>
            </div>
          </EditorialCallout>
        ) : null}

        {overview.localDemoModeActive ? (
          <EditorialCallout tone="warning">{t("integrations.localDemoNotice")}</EditorialCallout>
        ) : null}
      </div>

      {/* Bloco 1: Provedor ativo do Tutor e Limites Diários */}
      <section className="rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
        <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
          {t("integrations.routingTitle")}
        </h2>
        <p className="mt-1.5 text-sm leading-6 text-[var(--color-secondary)]">
          {t("integrations.routingSubtitle")}
        </p>

        <form noValidate onSubmit={handleSaveSettings} className="mt-6 flex flex-col gap-6">
          <label className="flex items-center gap-3 text-sm font-medium text-[var(--color-primary)]">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--color-brand-primary)]"
            />
            <span>{t("integrations.enabledLabel")}</span>
          </label>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Provedor e modelo de respostas */}
            <div className="flex flex-col gap-2">
              <label
                htmlFor="chat-provider-select"
                className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
              >
                {t("integrations.chatProviderLabel")}
              </label>
              <select
                id="chat-provider-select"
                value={chatProvider}
                onChange={(e) => handleChatProviderChange(e.target.value as AiProviderId)}
                className="jp-input"
              >
                {overview.providers.map((p) => (
                  <option key={p.provider} value={p.provider}>
                    {p.displayName} {p.configured ? "✓" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <label
                htmlFor="chat-model-input"
                className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
              >
                {t("integrations.chatModelLabel")}
              </label>
              {selectedChatCatalog?.allowsCustomModelId ? (
                <>
                  <input
                    id="chat-model-input"
                    list={`models-${chatProvider}`}
                    required
                    minLength={2}
                    maxLength={120}
                    value={chatModel}
                    onChange={(e) => setChatModel(e.target.value)}
                    className="jp-input"
                  />
                  <datalist id={`models-${chatProvider}`}>
                    {selectedChatCatalog.chatModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </datalist>
                  <p className="text-xs text-[var(--color-secondary)]">
                    {t("integrations.customModelHint")}
                  </p>
                </>
              ) : (
                <select
                  id="chat-model-input"
                  value={chatModel}
                  onChange={(e) => setChatModel(e.target.value)}
                  className="jp-input"
                >
                  {(selectedChatCatalog?.chatModels ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Provedor e modelo de busca nos materiais */}
            <div className="flex flex-col gap-2">
              <label
                htmlFor="embedding-provider-select"
                className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
              >
                {t("integrations.embeddingProviderLabel")}
              </label>
              <select
                id="embedding-provider-select"
                value={embeddingProvider}
                onChange={(e) =>
                  handleEmbeddingProviderChange(e.target.value as AiEmbeddingProviderId)
                }
                className="jp-input"
              >
                {embeddingProviders.map((p) => (
                  <option key={p.provider} value={p.provider}>
                    {p.displayName} {p.configured ? "✓" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <label
                htmlFor="embedding-model-input"
                className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
              >
                {t("integrations.embeddingModelLabel")}
              </label>
              {selectedEmbeddingCatalog?.allowsCustomModelId ? (
                <>
                  <input
                    id="embedding-model-input"
                    list={`emb-models-${embeddingProvider}`}
                    required
                    minLength={2}
                    maxLength={120}
                    value={embeddingModel}
                    onChange={(e) => setEmbeddingModel(e.target.value)}
                    className="jp-input"
                  />
                  <datalist id={`emb-models-${embeddingProvider}`}>
                    {selectedEmbeddingCatalog.embeddingModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </datalist>
                </>
              ) : (
                <select
                  id="embedding-model-input"
                  value={embeddingModel}
                  onChange={(e) => setEmbeddingModel(e.target.value)}
                  className="jp-input"
                >
                  {(selectedEmbeddingCatalog?.embeddingModels ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Cotas diárias */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="quota-student-input"
                className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
              >
                {t("integrations.dailyQuotaStudentLabel")}
              </label>
              <input
                id="quota-student-input"
                type="number"
                min={1}
                max={200}
                required
                value={dailyQuotaPerStudent}
                onChange={(e) => setDailyQuotaPerStudent(e.target.value)}
                className="jp-input tabular-nums"
              />
              <FieldError message="Informe um número entre 1 e 200." />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="quota-global-input"
                className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
              >
                {t("integrations.dailyQuotaGlobalLabel")}
              </label>
              <input
                id="quota-global-input"
                type="number"
                min={10}
                max={50000}
                required
                value={globalDailyQuota}
                onChange={(e) => setGlobalDailyQuota(e.target.value)}
                className="jp-input tabular-nums"
              />
              <FieldError message="Informe um número entre 10 e 50.000." />
            </div>
          </div>

          {chatProvider === "ANTHROPIC" ? (
            <EditorialCallout tone="info">{t("integrations.anthropicEmbeddingNote")}</EditorialCallout>
          ) : null}

          <div>
            <Button type="submit" disabled={savingSettings}>
              {savingSettings ? t("integrations.savingCta") : t("integrations.saveSettingsCta")}
            </Button>
          </div>
        </form>
      </section>

      {/* Bloco 2: Adicionar provedor (dropdown + chave) & Lista de provedores configurados */}
      <section className="flex flex-col gap-6 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
        <div>
          <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
            {t("integrations.providersTitle")}
          </h2>
          <p className="mt-1 text-sm leading-6 text-[var(--color-secondary)]">
            {t("integrations.providersSubtitle")}
          </p>
        </div>

        {(() => {
          const selectedEntry = overview.providers.find(
            (p) => p.provider === selectedProviderToAdd,
          );
          const isAdding = busyProvider === selectedProviderToAdd;
          const configuredProviders = overview.providers.filter((p) => p.configured);

          return (
            <>
              {/* Barra superior de inserção: Dropdown do provedor + API key + Inserir */}
              <form
                key={providerFormKey}
                noValidate
                onSubmit={(e) => void handleAddOrUpdateProvider(e)}
                className="flex flex-col gap-4 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4"
              >
                <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[260px_minmax(0,1fr)_auto]">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="add-provider-select"
                      className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
                    >
                      {t("integrations.providerSelectLabel")}
                    </label>
                    <select
                      id="add-provider-select"
                      value={selectedProviderToAdd}
                      onChange={(e) => {
                        const next = e.target.value as AiProviderId;
                        setSelectedProviderToAdd(next);
                        const match = overview.providers.find((p) => p.provider === next);
                        if (match?.allowsCustomBaseUrl) {
                          setCustomBaseUrl(match.baseUrl);
                        }
                      }}
                      className="jp-input"
                    >
                      {overview.providers.map((p) => (
                        <option key={p.provider} value={p.provider}>
                          {p.displayName}
                          {p.configured
                            ? ` (${t("integrations.providerAlreadyConfiguredTag")})`
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="add-provider-apikey"
                      className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
                    >
                      {t("integrations.apiKeyInputLabel")}
                    </label>
                    <div className="jp-input-group flex items-stretch gap-2">
                      <input
                        ref={apiKeyInputRef}
                        id="add-provider-apikey"
                        type={showNewApiKey ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        maxLength={300}
                        placeholder={t("integrations.apiKeyPlaceholder")}
                        value={newApiKey}
                        onChange={(e) => setNewApiKey(e.target.value)}
                        className="jp-input"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewApiKey((prev) => !prev)}
                        className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-3 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                      >
                        {showNewApiKey ? t("integrations.hideKey") : t("integrations.showKey")}
                      </button>
                    </div>
                    <FieldError message={t("integrations.apiKeyValidation")} />
                  </div>

                  <div className="flex flex-col gap-1 md:pt-5">
                    <Button type="submit" disabled={isAdding} className="whitespace-nowrap">
                      {isAdding
                        ? t("integrations.savingCta")
                        : selectedEntry?.configured
                          ? t("integrations.updateKeyCta")
                          : t("integrations.addProviderCta")}
                    </Button>
                  </div>
                </div>

                {selectedEntry?.allowsCustomBaseUrl ? (
                  <div className="flex flex-col gap-1 border-t border-[var(--color-hairline)] pt-3">
                    <label
                      htmlFor="add-provider-baseurl"
                      className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
                    >
                      {t("integrations.baseUrlLabel")}
                    </label>
                    <input
                      id="add-provider-baseurl"
                      type="url"
                      required
                      placeholder={t("integrations.baseUrlPlaceholder")}
                      value={customBaseUrl}
                      onChange={(e) => setCustomBaseUrl(e.target.value)}
                      className="jp-input"
                    />
                    <FieldError message={t("integrations.baseUrlValidation")} />
                  </div>
                ) : null}
              </form>

              {/* Lista limpa de provedores efetivamente configurados */}
              <div className="flex flex-col gap-3">
                <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--color-secondary)]">
                  {t("integrations.configuredListTitle", { count: configuredProviders.length })}
                </h3>

                {configuredProviders.length === 0 ? (
                  <p className="rounded-[var(--radius-sm)] border border-dashed border-[var(--color-hairline)] bg-[var(--color-canvas)] px-4 py-5 text-sm text-[var(--color-secondary)]">
                    {t("integrations.configuredListEmpty")}
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--color-hairline)] rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)]">
                    {configuredProviders.map((item) => {
                      const isRowBusy = busyProvider === item.provider;
                      const statusText =
                        item.source === "DATABASE"
                          ? t("integrations.statusConnectedDb")
                          : t("integrations.statusConnectedEnv");

                      return (
                        <li
                          key={item.provider}
                          className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
                        >
                          <div className="flex flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-[family-name:var(--font-serif)] text-base font-medium text-[var(--color-primary)]">
                                {item.displayName}
                              </span>
                              <span className="rounded-full bg-[var(--color-success-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-success-text)]">
                                {statusText}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-secondary)] tabular-nums">
                              {item.keyHint ? (
                                <span>
                                  {t("integrations.activeKeyLabel")}:{" "}
                                  <code className="rounded bg-[var(--color-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--color-primary)]">
                                    {item.keyHint}
                                  </code>
                                </span>
                              ) : null}
                              {item.allowsCustomBaseUrl && item.baseUrl ? (
                                <span className="truncate">{item.baseUrl}</span>
                              ) : null}
                            </div>

                            {item.lastTestStatus ? (
                              <p
                                className={`text-xs ${
                                  item.lastTestStatus === "OK"
                                    ? "text-[var(--color-success-text)]"
                                    : "text-[var(--color-danger-text)]"
                                }`}
                              >
                                {item.lastTestStatus === "OK"
                                  ? t("integrations.lastTestOk")
                                  : t("integrations.lastTestFailed")}
                                {item.lastTestMessage ? ` · ${item.lastTestMessage}` : ""}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isRowBusy}
                              onClick={() => void handleTestProvider(item)}
                            >
                              {isRowBusy
                                ? t("integrations.testingCta")
                                : t("integrations.testConnectionCta")}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isRowBusy}
                              onClick={() => handleSelectProviderForReplace(item)}
                            >
                              {t("integrations.replaceKeyCta")}
                            </Button>
                            {item.source === "DATABASE" ? (
                              <Button
                                type="button"
                                variant="quiet"
                                size="sm"
                                disabled={isRowBusy}
                                onClick={() => openRemoveConfirm(item)}
                                className="text-[var(--color-danger-text)]"
                              >
                                {t("integrations.removeKeyCta")}
                              </Button>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          );
        })()}
      </section>

      {/* Bloco 3: Base de estudos do Tutor */}
      <section className="flex flex-col gap-5 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
              {t("integrations.knowledgeTitle")}
            </h2>
            <p className="mt-1 text-sm text-[var(--color-secondary)]">
              {t("integrations.knowledgeSubtitle")}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={reindexing}
            onClick={() => void handleReindexKnowledge()}
          >
            {reindexing ? t("integrations.reindexingCta") : t("integrations.reindexCta")}
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-3">
            <p className="text-xs text-[var(--color-secondary)]">{t("integrations.statTotal")}</p>
            <p className="mt-1 text-xl font-semibold text-[var(--color-primary)] tabular-nums">
              {overview.knowledgeStats.totalDocuments}
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-3">
            <p className="text-xs text-[var(--color-secondary)]">{t("integrations.statReady")}</p>
            <p className="mt-1 text-xl font-semibold text-[var(--color-success-text)] tabular-nums">
              {overview.knowledgeStats.readyDocuments}
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-3">
            <p className="text-xs text-[var(--color-secondary)]">{t("integrations.statPending")}</p>
            <p className="mt-1 text-xl font-semibold text-[var(--color-warning-text)] tabular-nums">
              {overview.knowledgeStats.pendingDocuments}
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-3">
            <p className="text-xs text-[var(--color-secondary)]">{t("integrations.statFailed")}</p>
            <p className="mt-1 text-xl font-semibold text-[var(--color-danger-text)] tabular-nums">
              {overview.knowledgeStats.failedDocuments}
            </p>
          </div>
        </div>

        {overview.knowledgeStats.outdatedSignatureDocuments > 0 ? (
          <EditorialCallout tone="warning">
            {t("integrations.outdatedNotice", {
              count: overview.knowledgeStats.outdatedSignatureDocuments,
            })}
          </EditorialCallout>
        ) : null}

        {documents.length > 0 ? (
          <div className="overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--color-hairline)]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--color-hairline)] bg-[var(--color-subtle)] text-[var(--color-secondary)]">
                <tr>
                  <th className="px-3 py-2 font-semibold">{t("integrations.docTitleLabel")}</th>
                  <th className="px-3 py-2 font-semibold">{t("integrations.docDisciplineLabel")}</th>
                  <th className="px-3 py-2 font-semibold">{t("integrations.docScopeLabel")}</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)]">
                {documents.map((doc) => (
                  <tr key={doc.id}>
                    <td className="px-3 py-2.5 font-medium text-[var(--color-primary)]">
                      {doc.title}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--color-secondary)]">
                      {doc.discipline === "PORTUGUESE"
                        ? t("catalog.disciplinePortuguese")
                        : doc.discipline === "ITALIAN"
                          ? t("catalog.disciplineItalian")
                          : t("catalog.disciplineBoth")}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--color-secondary)]">
                      {doc.scopeType === "GLOBAL_PAID"
                        ? t("integrations.scopeGlobalPaid")
                        : (doc.productTitle ?? t("integrations.scopeProductSpecific"))}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          doc.indexStatus === "READY"
                            ? "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
                            : doc.indexStatus === "FAILED"
                              ? "bg-[var(--color-danger-bg)] text-[var(--color-danger-text)]"
                              : "bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]"
                        }`}
                      >
                        {docStatusLabel(doc.indexStatus)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        <details className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4">
          <summary className="cursor-pointer text-sm font-medium text-[var(--color-brand-primary)]">
            {t("integrations.addDocumentToggle")}
          </summary>

          <form
            key={docFormKey}
            noValidate
            onSubmit={handleCreateDocument}
            className="mt-4 flex flex-col gap-4"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="doc-title" className="text-xs font-medium text-[var(--color-primary)]">
                  {t("integrations.docTitleLabel")}
                </label>
                <input
                  id="doc-title"
                  required
                  minLength={3}
                  maxLength={160}
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  className="jp-input"
                />
                <FieldError message="Informe um título com pelo menos 3 caracteres." />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="doc-discipline"
                  className="text-xs font-medium text-[var(--color-primary)]"
                >
                  {t("integrations.docDisciplineLabel")}
                </label>
                <select
                  id="doc-discipline"
                  value={docDiscipline}
                  onChange={(e) => setDocDiscipline(e.target.value as ProductDiscipline)}
                  className="jp-input"
                >
                  <option value="ITALIAN">{t("catalog.disciplineItalian")}</option>
                  <option value="PORTUGUESE">{t("catalog.disciplinePortuguese")}</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="doc-scope" className="text-xs font-medium text-[var(--color-primary)]">
                  {t("integrations.docScopeLabel")}
                </label>
                <select
                  id="doc-scope"
                  value={docScope}
                  onChange={(e) =>
                    setDocScope(e.target.value as "GLOBAL_PAID" | "PRODUCT_SPECIFIC")
                  }
                  className="jp-input"
                >
                  <option value="GLOBAL_PAID">{t("integrations.scopeGlobalPaid")}</option>
                  <option value="PRODUCT_SPECIFIC">{t("integrations.scopeProductSpecific")}</option>
                </select>
              </div>

              {docScope === "PRODUCT_SPECIFIC" ? (
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="doc-product"
                    className="text-xs font-medium text-[var(--color-primary)]"
                  >
                    {t("integrations.docProductLabel")}
                  </label>
                  <select
                    id="doc-product"
                    required
                    value={docProductId}
                    onChange={(e) => setDocProductId(e.target.value)}
                    className="jp-input"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="doc-content" className="text-xs font-medium text-[var(--color-primary)]">
                {t("integrations.docContentLabel")}
              </label>
              <textarea
                id="doc-content"
                rows={6}
                required
                minLength={30}
                maxLength={40000}
                placeholder={t("integrations.docContentPlaceholder")}
                value={docContent}
                onChange={(e) => setDocContent(e.target.value)}
                className="jp-input"
              />
              <FieldError message="Escreva pelo menos 30 caracteres de conteúdo didático." />
            </div>

            <div>
              <Button type="submit" disabled={creatingDoc}>
                {creatingDoc ? t("integrations.savingCta") : t("integrations.addDocumentCta")}
              </Button>
            </div>
          </form>
        </details>
      </section>

      {/* Bloco 4: Próximas integrações previstas */}
      <section className="flex flex-col gap-3 border-t border-[var(--color-hairline)] pt-6">
        <h2 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
          {t("integrations.upcomingTitle")}
        </h2>
        <ul className="grid grid-cols-1 gap-3 text-xs text-[var(--color-secondary)] md:grid-cols-3">
          <li className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
            {t("integrations.upcomingAsaas")}
          </li>
          <li className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
            {t("integrations.upcomingCalendar")}
          </li>
          <li className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
            {t("integrations.upcomingStockMedia")}
          </li>
        </ul>
      </section>

      {/* Modal nativo <dialog> de confirmação de remoção (Modern Web Guidance) */}
      <dialog
        ref={removeDialogRef}
        aria-labelledby="confirm-remove-key-title"
        className="jp-dialog"
      >
        <div className="flex flex-col gap-4 p-6">
          <h1
            id="confirm-remove-key-title"
            className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]"
          >
            {t("integrations.confirmRemoveTitle", {
              provider: pendingRemoveProvider?.displayName ?? "",
            })}
          </h1>
          <p className="text-sm leading-6 text-[var(--color-secondary)]">
            {t("integrations.confirmRemoveBody")}
          </p>
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => {
                removeDialogRef.current?.close();
                setPendingRemoveProvider(null);
              }}
            >
              {t("integrations.cancelCta")}
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => void confirmRemoveProviderKey()}
            >
              {t("integrations.confirmDeleteCta")}
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
