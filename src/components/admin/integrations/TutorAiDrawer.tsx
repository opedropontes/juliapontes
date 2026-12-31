"use client";

import {
  ConfirmInlineAction,
  HelpTooltip,
  SegmentedControl,
  SideDrawer,
  handleIntegerKeyDown,
  sanitizeIntegerInput,
} from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import { useFieldValidation } from "@/components/ui/use-field-validation";
import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Dispatch, FormEvent, RefObject, SetStateAction } from "react";
import type {
  AiEmbeddingProviderId,
  AiIntegrationsOverview,
  AiProviderId,
  IntegrationProviderPublicStatus,
  RagDocumentRecord,
} from "@/domain/ai-tutor/types";
import type { ProductDiscipline } from "@/domain/catalog/types";

export interface TutorAiDrawerModel {
  readonly tutorActive: boolean;
  readonly tutorDrawerTab: "providers" | "knowledge";
  readonly setTutorDrawerTab: Dispatch<SetStateAction<"providers" | "knowledge">>;
  readonly overview: AiIntegrationsOverview;
  readonly documents: readonly RagDocumentRecord[];
  readonly enabled: boolean;
  readonly setEnabled: Dispatch<SetStateAction<boolean>>;
  readonly chatProvider: AiProviderId;
  readonly chatModel: string;
  readonly setChatModel: Dispatch<SetStateAction<string>>;
  readonly embeddingProvider: AiEmbeddingProviderId;
  readonly embeddingModel: string;
  readonly setEmbeddingModel: Dispatch<SetStateAction<string>>;
  readonly dailyQuotaPerStudent: string;
  readonly setDailyQuotaPerStudent: Dispatch<SetStateAction<string>>;
  readonly globalDailyQuota: string;
  readonly setGlobalDailyQuota: Dispatch<SetStateAction<string>>;
  readonly savingSettings: boolean;
  readonly selectedProviderToAdd: AiProviderId;
  readonly setSelectedProviderToAdd: Dispatch<SetStateAction<AiProviderId>>;
  readonly newApiKey: string;
  readonly setNewApiKey: Dispatch<SetStateAction<string>>;
  readonly showNewApiKey: boolean;
  readonly setShowNewApiKey: Dispatch<SetStateAction<boolean>>;
  readonly customBaseUrl: string;
  readonly setCustomBaseUrl: Dispatch<SetStateAction<string>>;
  readonly providerFormKey: number;
  readonly apiKeyInputRef: RefObject<HTMLInputElement | null>;
  readonly busyProvider: string | null;
  readonly reindexing: boolean;
  readonly docTitle: string;
  readonly docDiscipline: ProductDiscipline;
  readonly docScope: "GLOBAL_PAID" | "PRODUCT_SPECIFIC";
  readonly docProductId: string;
  readonly docContent: string;
  readonly docFormKey: number;
  readonly creatingDoc: boolean;
  readonly setDocTitle: Dispatch<SetStateAction<string>>;
  readonly setDocDiscipline: Dispatch<SetStateAction<ProductDiscipline>>;
  readonly setDocScope: Dispatch<SetStateAction<"GLOBAL_PAID" | "PRODUCT_SPECIFIC">>;
  readonly setDocProductId: Dispatch<SetStateAction<string>>;
  readonly setDocContent: Dispatch<SetStateAction<string>>;
  readonly configuredAiProviders: readonly IntegrationProviderPublicStatus[];
  readonly selectedChatCatalog: IntegrationProviderPublicStatus | undefined;
  readonly embeddingProviders: readonly IntegrationProviderPublicStatus[];
  readonly selectedEmbeddingCatalog: IntegrationProviderPublicStatus | undefined;
  readonly products: readonly {
    readonly id: string;
    readonly title: string;
    readonly discipline: ProductDiscipline;
  }[];
  readonly docStatusLabel: (status: RagDocumentRecord["indexStatus"]) => string;
  readonly validation: ReturnType<typeof useFieldValidation>;
  readonly handleChatProviderChange: (nextProvider: AiProviderId) => void;
  readonly handleEmbeddingProviderChange: (nextProvider: AiEmbeddingProviderId) => void;
  readonly handleSaveSettings: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  readonly handleAddOrUpdateProvider: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  readonly handleSelectProviderForReplace: (providerItem: IntegrationProviderPublicStatus) => void;
  readonly handleTestProvider: (providerItem: IntegrationProviderPublicStatus) => Promise<void>;
  readonly handleRemoveProviderKey: (target: IntegrationProviderPublicStatus) => Promise<void>;
  readonly handleReindexKnowledge: () => Promise<void>;
  readonly handleCreateDocument: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

export interface TutorAiDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly model: TutorAiDrawerModel;
}

/**
 * Drawer "Tutor de Idiomas (IA)" do hub de integrações: abas Provedores (chaves de IA,
 * modelos de chat/embedding, cotas diárias, teste/remoção) e Base de estudos (RAG: documentos,
 * reindexação e criação de material de estudo).
 *
 * @param props `open`/`onClose` do `SideDrawer` e o `model` com estado e handlers do módulo IA.
 * @returns `SideDrawer` com as abas de provedores e conhecimento.
 * @throws Nunca lança — ações assíncronas viram toasts no controlador.
 * @example
 * <TutorAiDrawer open={openModule === "tutor"} onClose={() => setOpenModule(null)} model={tutorModel} />
 */
export function TutorAiDrawer({ open, onClose, model }: TutorAiDrawerProps) {
  const t = useTranslations();
  const {
    apiKeyInputRef,
    busyProvider,
    chatModel,
    chatProvider,
    configuredAiProviders,
    creatingDoc,
    customBaseUrl,
    dailyQuotaPerStudent,
    docContent,
    docDiscipline,
    docFormKey,
    docProductId,
    docScope,
    docStatusLabel,
    docTitle,
    documents,
    embeddingModel,
    embeddingProvider,
    embeddingProviders,
    enabled,
    globalDailyQuota,
    handleAddOrUpdateProvider,
    handleChatProviderChange,
    handleCreateDocument,
    handleEmbeddingProviderChange,
    handleReindexKnowledge,
    handleRemoveProviderKey,
    handleSaveSettings,
    handleSelectProviderForReplace,
    handleTestProvider,
    newApiKey,
    overview,
    products,
    providerFormKey,
    reindexing,
    savingSettings,
    selectedChatCatalog,
    selectedEmbeddingCatalog,
    selectedProviderToAdd,
    setChatModel,
    setCustomBaseUrl,
    setDailyQuotaPerStudent,
    setDocContent,
    setDocDiscipline,
    setDocProductId,
    setDocScope,
    setDocTitle,
    setEmbeddingModel,
    setEnabled,
    setGlobalDailyQuota,
    setNewApiKey,
    setSelectedProviderToAdd,
    setShowNewApiKey,
    setTutorDrawerTab,
    showNewApiKey,
    tutorActive,
    tutorDrawerTab,
    validation,
  } = model;

  const selectedEntry = overview.providers.find((p) => p.provider === selectedProviderToAdd);
  const isAdding = busyProvider === selectedProviderToAdd;

  return (
      <SideDrawer
        open={open}
        onClose={onClose}
        title={t("adminStudio.hub.moduleTutorTitle")}
        subtitle={t("adminStudio.hub.moduleTutorDesc")}
        icon={<Sparkles className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        badge={
          <span
            className={`rounded-pill px-2.5 py-0.5 text-meta font-semibold ${
              tutorActive
                ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                : "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
            }`}
          >
            {tutorActive ? t("adminStudio.hub.statusActive") : t("adminStudio.hub.statusOff")}
          </span>
        }
        closeLabel={t("adminStudio.hub.closeDrawerLabel")}
      >
        <div className="flex flex-col gap-5">
          <SegmentedControl<"providers" | "knowledge">
            label={t("adminStudio.hub.moduleTutorTitle")}
            value={tutorDrawerTab}
            onChange={setTutorDrawerTab}
            options={[
              {
                value: "providers",
                label: t("adminStudio.integrationsTabProviders"),
                badge: configuredAiProviders.length,
              },
              {
                value: "knowledge",
                label: t("adminStudio.integrationsTabKnowledge"),
                badge: overview.knowledgeStats.totalDocuments,
                accent: "secondary",
              },
            ]}
          />

          {tutorDrawerTab === "providers" ? (
            <div className="flex flex-col gap-6">
              {/* Adicionar provedor (dropdown + chave) */}
              <section className="flex flex-col gap-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-4">
                <h2 className="text-body font-semibold text-[var(--admin-text)]">
                  {t("integrations.providersTitle")}
                </h2>
                <form
                  key={providerFormKey}
                  {...validation.formProps}
                  noValidate
                  onSubmit={(e) => void handleAddOrUpdateProvider(e)}
                  className="flex flex-col gap-3"
                >
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="add-provider-select"
                      className="text-meta font-medium text-[var(--admin-text)]"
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
                        if (match?.allowsCustomBaseUrl) setCustomBaseUrl(match.baseUrl);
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
                      className="text-meta font-medium text-[var(--admin-text)]"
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
                        aria-invalid={validation.ariaInvalid("add-provider-apikey")}
                        aria-describedby={validation.describedBy(
                          "add-provider-apikey",
                          "add-provider-apikey-error",
                        )}
                        value={newApiKey}
                        onChange={(e) => setNewApiKey(e.target.value)}
                        className="jp-input"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewApiKey((prev) => !prev)}
                        className="min-h-control-md rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-medium text-[var(--admin-text)]"
                      >
                        {showNewApiKey ? t("integrations.hideKey") : t("integrations.showKey")}
                      </button>
                    </div>
                    <FieldError
                      id="add-provider-apikey-error"
                      message={t("integrations.apiKeyValidation")}
                    />
                  </div>

                  {selectedEntry?.allowsCustomBaseUrl ? (
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="add-provider-baseurl"
                        className="text-meta font-medium text-[var(--admin-text)]"
                      >
                        {t("integrations.baseUrlLabel")}
                      </label>
                      <input
                        id="add-provider-baseurl"
                        type="url"
                        required
                        placeholder={t("integrations.baseUrlPlaceholder")}
                        aria-invalid={validation.ariaInvalid("add-provider-baseurl")}
                        aria-describedby={validation.describedBy(
                          "add-provider-baseurl",
                          "add-provider-baseurl-error",
                        )}
                        value={customBaseUrl}
                        onChange={(e) => setCustomBaseUrl(e.target.value)}
                        className="jp-input"
                      />
                      <FieldError
                        id="add-provider-baseurl-error"
                        message={t("integrations.baseUrlValidation")}
                      />
                    </div>
                  ) : null}

                  <Button type="submit" disabled={isAdding} className="min-h-control-lg w-full">
                    {isAdding
                      ? t("integrations.savingCta")
                      : selectedEntry?.configured
                        ? t("integrations.updateKeyCta")
                        : t("integrations.addProviderCta")}
                  </Button>
                </form>

                {/* Lista de provedores configurados */}
                <div className="space-y-2 pt-2">
                  <p className="text-meta font-semibold text-[var(--admin-text-muted)]">
                    {t("integrations.configuredListTitle", { count: configuredAiProviders.length })}
                  </p>
                  {configuredAiProviders.length === 0 ? (
                    <p className="rounded-control border border-dashed border-[var(--admin-border)] bg-[var(--admin-surface)] p-3 text-meta text-[var(--admin-text-muted)]">
                      {t("integrations.configuredListEmpty")}
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {configuredAiProviders.map((item) => {
                        const isRowBusy = busyProvider === item.provider;
                        return (
                          <li
                            key={item.provider}
                            className="flex flex-col gap-2.5 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-body font-semibold text-[var(--admin-text)]">
                                {item.displayName}
                              </span>
                              <span className="rounded-pill bg-[var(--admin-positive-soft)] px-2 py-0.5 text-meta font-semibold text-[var(--admin-positive)]">
                                {item.source === "DATABASE"
                                  ? t("integrations.statusConnectedDb")
                                  : t("integrations.statusConnectedEnv")}
                              </span>
                            </div>
                            {item.keyHint ? (
                              <p className="text-meta text-[var(--admin-text-muted)] tabular-nums">
                                {t("integrations.activeKeyLabel")}: <code>{item.keyHint}</code>
                              </p>
                            ) : null}
                            {item.lastTestStatus ? (
                              <p
                                className={`text-meta ${
                                  item.lastTestStatus === "OK"
                                    ? "text-[var(--admin-positive)]"
                                    : "text-[var(--admin-alert)]"
                                }`}
                              >
                                {item.lastTestStatus === "OK"
                                  ? t("integrations.lastTestOk")
                                  : t("integrations.lastTestFailed")}
                                {item.lastTestMessage ? ` · ${item.lastTestMessage}` : ""}
                              </p>
                            ) : null}
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-control-md"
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
                                className="min-h-control-md"
                                disabled={isRowBusy}
                                onClick={() => handleSelectProviderForReplace(item)}
                              >
                                {t("integrations.replaceKeyCta")}
                              </Button>
                              {item.source === "DATABASE" ? (
                                <ConfirmInlineAction
                                  triggerLabel={t("integrations.removeKeyCta")}
                                  triggerSrSuffix={item.displayName}
                                  confirmMessage={t("adminStudio.confirmRemoveKeyMessage", {
                                    provider: item.displayName,
                                  })}
                                  confirmLabel={t("integrations.confirmDeleteCta")}
                                  cancelLabel={t("integrations.cancelCta")}
                                  loading={isRowBusy}
                                  onConfirm={() => handleRemoveProviderKey(item)}
                                />
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </section>

              {/* Preferências do Tutor e limites diários */}
              <form
                noValidate
                onSubmit={(event) => void handleSaveSettings(event)}
                className="flex flex-col gap-4 rounded-card border border-[var(--admin-border)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-body font-semibold text-[var(--admin-text)]">
                    {t("integrations.routingTitle")}
                  </h2>
                  <HelpTooltip
                    label={t("adminStudio.hub.quotaTooltipLabel")}
                    content={t("adminStudio.hub.quotaTooltipText")}
                  />
                </div>

                <label className="flex items-center gap-2.5 text-body font-medium text-[var(--admin-text)]">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="h-4 w-4 rounded-sm accent-[var(--admin-accent)]"
                  />
                  <span>{t("integrations.enabledLabel")}</span>
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="chat-provider-select" className="text-meta font-medium">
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
                  <div className="flex flex-col gap-1">
                    <label htmlFor="chat-model-input" className="text-meta font-medium">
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
                  <div className="flex flex-col gap-1">
                    <label htmlFor="embedding-provider-select" className="text-meta font-medium">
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
                  <div className="flex flex-col gap-1">
                    <label htmlFor="embedding-model-input" className="text-meta font-medium">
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
                  <div className="flex flex-col gap-1">
                    <label htmlFor="quota-student-input" className="text-meta font-medium">
                      {t("integrations.dailyQuotaStudentLabel")}
                    </label>
                    <input
                      id="quota-student-input"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      required
                      value={dailyQuotaPerStudent}
                      onKeyDown={handleIntegerKeyDown}
                      onChange={(e) => setDailyQuotaPerStudent(sanitizeIntegerInput(e.target.value))}
                      className="jp-input tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="quota-global-input" className="text-meta font-medium">
                      {t("integrations.dailyQuotaGlobalLabel")}
                    </label>
                    <input
                      id="quota-global-input"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      required
                      value={globalDailyQuota}
                      onKeyDown={handleIntegerKeyDown}
                      onChange={(e) => setGlobalDailyQuota(sanitizeIntegerInput(e.target.value))}
                      className="jp-input tabular-nums"
                    />
                  </div>
                </div>

                {chatProvider === "ANTHROPIC" ? (
                  <EditorialCallout tone="info">
                    {t("integrations.anthropicEmbeddingNote")}
                  </EditorialCallout>
                ) : null}

                <Button type="submit" disabled={savingSettings} className="min-h-control-lg w-full">
                  {savingSettings ? t("integrations.savingCta") : t("integrations.saveSettingsCta")}
                </Button>
              </form>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-meta text-[var(--admin-text-muted)]">
                  {t("integrations.knowledgeSubtitle")}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={reindexing}
                  onClick={() => void handleReindexKnowledge()}
                >
                  {reindexing ? t("integrations.reindexingCta") : t("integrations.reindexCta")}
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] p-3">
                  <p className="text-meta text-[var(--admin-text-muted)]">{t("integrations.statTotal")}</p>
                  <p className="mt-1 text-block font-semibold tabular-nums">{overview.knowledgeStats.totalDocuments}</p>
                </div>
                <div className="rounded-card border border-[var(--admin-border)] bg-[var(--admin-positive-soft)] p-3">
                  <p className="text-meta text-[var(--admin-positive)]">{t("integrations.statReady")}</p>
                  <p className="mt-1 text-block font-semibold text-[var(--admin-positive)] tabular-nums">{overview.knowledgeStats.readyDocuments}</p>
                </div>
                <div className="rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] p-3">
                  <p className="text-meta text-[var(--admin-text-muted)]">{t("integrations.statPending")}</p>
                  <p className="mt-1 text-block font-semibold tabular-nums">{overview.knowledgeStats.pendingDocuments}</p>
                </div>
                <div className="rounded-card border border-[var(--admin-border)] bg-[var(--admin-alert-soft)] p-3">
                  <p className="text-meta text-[var(--admin-alert)]">{t("integrations.statFailed")}</p>
                  <p className="mt-1 text-block font-semibold text-[var(--admin-alert)] tabular-nums">{overview.knowledgeStats.failedDocuments}</p>
                </div>
              </div>

              {documents.length > 0 ? (
                <ul className="divide-y divide-[var(--admin-border)] rounded-card border border-[var(--admin-border)]">
                  {documents.map((doc) => (
                    <li key={doc.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-meta">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[var(--admin-text)]">{doc.title}</p>
                        <p className="text-[var(--admin-text-muted)]">
                          {doc.scopeType === "GLOBAL_PAID"
                            ? t("integrations.scopeGlobalPaid")
                            : (doc.productTitle ?? t("integrations.scopeProductSpecific"))}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-pill bg-[var(--admin-surface-muted)] px-2 py-0.5 text-meta font-semibold">
                        {docStatusLabel(doc.indexStatus)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}

              <details className="rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-3.5">
                <summary className="cursor-pointer text-meta font-semibold text-[var(--admin-accent)]">
                  {t("integrations.addDocumentToggle")}
                </summary>
                <form
                  key={docFormKey}
                  noValidate
                  onSubmit={(event) => void handleCreateDocument(event)}
                  className="mt-3 flex flex-col gap-3"
                >
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={160}
                    placeholder={t("integrations.docTitleLabel")}
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    className="jp-input"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label={t("integrations.docDisciplineLabel")}
                      value={docDiscipline}
                      onChange={(e) => setDocDiscipline(e.target.value as ProductDiscipline)}
                      className="jp-input"
                    >
                      <option value="ITALIAN">{t("catalog.disciplineItalian")}</option>
                      <option value="PORTUGUESE">{t("catalog.disciplinePortuguese")}</option>
                    </select>
                    <select
                      aria-label={t("integrations.docScopeLabel")}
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
                    <select
                      aria-label={t("integrations.docProductLabel")}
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
                  ) : null}
                  <textarea
                    rows={5}
                    required
                    minLength={30}
                    maxLength={40000}
                    placeholder={t("integrations.docContentPlaceholder")}
                    value={docContent}
                    onChange={(e) => setDocContent(e.target.value)}
                    className="jp-input"
                  />
                  <Button type="submit" disabled={creatingDoc} className="min-h-control-md">
                    {creatingDoc ? t("integrations.savingCta") : t("integrations.addDocumentCta")}
                  </Button>
                </form>
              </details>
            </div>
          )}
        </div>
      </SideDrawer>
  );
}
