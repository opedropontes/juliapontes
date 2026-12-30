"use client";

import {
  ArrowRight,
  Calendar,
  CreditCard,
  Image as ImageIcon,
  Mail,
  Sparkles,
  Video,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useTranslateKey } from "@/i18n/translate-key";
import { useRef, useState, type FormEvent } from "react";
import type { IntegrationModuleId } from "@/application/contracts/admin.contracts";
import {
  HelpTooltip,
  ModuleSwitch,
  SegmentedControl,
  useAdminToast,
} from "@/components/admin/ui";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { validateFormOnSubmit } from "@/components/ui/form-validation";
import { useFieldValidation } from "@/components/ui/use-field-validation";
import { useBookingPolicyForm } from "@/components/admin/booking/useBookingPolicyForm";
import { SchedulingDrawer } from "@/components/admin/integrations/SchedulingDrawer";
import { HubDrawers } from "@/components/admin/integrations/HubDrawers";
import { StockProvidersPanel } from "@/components/admin/integrations/StockProvidersPanel";
import { TutorAiDrawer, type TutorAiDrawerModel } from "@/components/admin/integrations/TutorAiDrawer";
import { useMediaProviderKeys } from "@/components/admin/media/useMediaProviderKeys";
import type { MediaProviderKeyStatus } from "@/domain/admin/types";
import type {
  AiEmbeddingProviderId,
  AiIntegrationsOverview,
  AiProviderId,
  IntegrationProviderPublicStatus,
  RagDocumentRecord,
} from "@/domain/ai-tutor/types";
import type { BookingPolicySettings } from "@/domain/booking/types";
import type { ProductDiscipline } from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";

export type { IntegrationModuleId };

type CategoryFilter = "all" | "ai" | "schedule" | "payments" | "media" | "email";

export interface IntegrationsClientProps {
  readonly locale: SupportedLocale;
  readonly initialOverview: AiIntegrationsOverview;
  readonly initialDocuments: readonly RagDocumentRecord[];
  readonly products: readonly {
    readonly id: string;
    readonly title: string;
    readonly discipline: ProductDiscipline;
  }[];
  readonly initialMediaProviders: readonly MediaProviderKeyStatus[];
  readonly initialBookingPolicy: BookingPolicySettings;
  readonly googleCalendarConfigured: boolean;
  readonly zoomConfigured: boolean;
  readonly asaasConfigured: boolean;
  readonly asaasSandbox: boolean;
  readonly resendConfigured: boolean;
  readonly contactEmail: string;
  readonly initialModule?: IntegrationModuleId | null;
}

/**
 * Hub Modular de Integrações (*Caderno Modular* — Opção 4):
 * grade de 6 cards com interruptor (`ModuleSwitch`), filtro por categoria,
 * tooltip contextual (`?`) e `SideDrawer` nativo à direita para configurar
 * cada módulo sem sair da tela.
 */
export function IntegrationsClient({
  locale,
  initialOverview,
  initialDocuments,
  products,
  initialMediaProviders,
  initialBookingPolicy,
  googleCalendarConfigured,
  zoomConfigured,
  asaasConfigured,
  asaasSandbox,
  resendConfigured,
  contactEmail,
  initialModule = null,
}: IntegrationsClientProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();
  const validation = useFieldValidation();

  const [category, setCategory] = useState<CategoryFilter>("all");
  const [openModule, setOpenModule] = useState<IntegrationModuleId | null>(initialModule);
  const [tutorDrawerTab, setTutorDrawerTab] = useState<"providers" | "knowledge">("providers");

  // Estado Tutor de Idiomas (IA)
  const [overview, setOverview] = useState<AiIntegrationsOverview>(initialOverview);
  const [documents, setDocuments] = useState<readonly RagDocumentRecord[]>(initialDocuments);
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

  // Adicionar provedor de IA (UX preservada: dropdown + chave -> lista configurada abaixo)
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

  // Base de estudos do Tutor
  const [reindexing, setReindexing] = useState(false);
  const [docTitle, setDocTitle] = useState("");
  const [docDiscipline, setDocDiscipline] = useState<ProductDiscipline>("ITALIAN");
  const [docScope, setDocScope] = useState<"GLOBAL_PAID" | "PRODUCT_SPECIFIC">("GLOBAL_PAID");
  const [docProductId, setDocProductId] = useState<string>(products[0]?.id ?? "");
  const [docContent, setDocContent] = useState("");
  const [docFormKey, setDocFormKey] = useState(0);
  const [creatingDoc, setCreatingDoc] = useState(false);

  const mediaKeys = useMediaProviderKeys(initialMediaProviders);

  // Estado Política de Agenda / Salas Zoom (hook compartilhado com /admin/agenda)
  const bookingPolicy = useBookingPolicyForm({ initialPolicy: initialBookingPolicy });

  const translateKey = useTranslateKey();

  const configuredAiProviders = overview.providers.filter((p) => p.configured);
  const configuredMediaCount = mediaKeys.providers.filter((m) => m.configured).length;
  const tutorActive = enabled && configuredAiProviders.length > 0;
  const mediaActive = configuredMediaCount > 0;

  const selectedChatCatalog = overview.providers.find((p) => p.provider === chatProvider);
  const embeddingProviders = overview.providers.filter((p) => p.supportsEmbeddings);
  const selectedEmbeddingCatalog = embeddingProviders.find(
    (p) => p.provider === embeddingProvider,
  );

  // Handlers Tutor IA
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

  async function saveAiSettingsPayload(nextEnabled: boolean, showToggleToast = false) {
    setSavingSettings(true);
    try {
      const response = await fetch("/api/admin/integrations/ai/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: nextEnabled,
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
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      setOverview(data);
      setEnabled(data.settings.enabled);
      pushToast({
        tone: "success",
        title: showToggleToast
          ? nextEnabled
            ? t("adminStudio.hub.tutorEnabledToast")
            : t("adminStudio.hub.tutorDisabledToast")
          : t("integrations.settingsSavedSuccess"),
      });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateFormOnSubmit(event.currentTarget)) return;
    await saveAiSettingsPayload(enabled, false);
  }

  async function handleTutorSwitch(nextChecked: boolean) {
    if (nextChecked && configuredAiProviders.length === 0) {
      pushToast({ tone: "info", title: t("adminStudio.hub.tutorNeedsKeyToast") });
      setTutorDrawerTab("providers");
      setOpenModule("tutor");
      return;
    }
    await saveAiSettingsPayload(nextChecked, true);
  }

  async function handleAddOrUpdateProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!validation.validateSubmit(form)) return;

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
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }

      setOverview(data);
      setNewApiKey("");
      setShowNewApiKey(false);
      form.reset();
      validation.reset();
      setProviderFormKey((prev) => prev + 1);
      pushToast({
        tone: "success",
        title: t("integrations.keySavedSuccess", { provider: providerItem.displayName }),
      });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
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
    validation.reset();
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
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "integrations.errors.testFailed"),
        });
        return;
      }

      if (data.overview) setOverview(data.overview);
      pushToast({
        tone: "success",
        title: `${t("integrations.testSuccessPrefix")} ${data.okMessage ?? providerItem.displayName}`,
      });
    } catch {
      pushToast({ tone: "error", title: t("integrations.errors.unreachable") });
    } finally {
      setBusyProvider(null);
    }
  }

  async function handleRemoveProviderKey(target: IntegrationProviderPublicStatus) {
    setBusyProvider(target.provider);
    try {
      const response = await fetch(`/api/admin/integrations/ai/providers/${target.provider}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as AiIntegrationsOverview & {
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      setOverview(data);
      pushToast({
        tone: "info",
        title: t("integrations.keyRemovedSuccess", { provider: target.displayName }),
      });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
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
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      const [ovRes, docsRes] = await Promise.all([
        fetch("/api/admin/integrations/ai"),
        fetch(`/api/admin/ai-tutor/documents?locale=${locale}`),
      ]);
      if (ovRes.ok) setOverview((await ovRes.json()) as AiIntegrationsOverview);
      if (docsRes.ok) {
        const docsPayload = (await docsRes.json()) as {
          readonly documents: readonly RagDocumentRecord[];
        };
        setDocuments(docsPayload.documents);
      }
      pushToast({
        tone: "success",
        title: t("integrations.reindexSuccess", { indexed: data.indexed ?? 0 }),
      });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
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
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      const [ovRes, docsRes] = await Promise.all([
        fetch("/api/admin/integrations/ai"),
        fetch(`/api/admin/ai-tutor/documents?locale=${locale}`),
      ]);
      if (ovRes.ok) setOverview((await ovRes.json()) as AiIntegrationsOverview);
      if (docsRes.ok) {
        const docsPayload = (await docsRes.json()) as {
          readonly documents: readonly RagDocumentRecord[];
        };
        setDocuments(docsPayload.documents);
      }
      form.reset();
      setDocTitle("");
      setDocContent("");
      setDocFormKey((prev) => prev + 1);
      pushToast({ tone: "success", title: t("integrations.documentCreatedSuccess") });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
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

  const modules: ReadonlyArray<{
    readonly id: IntegrationModuleId;
    readonly category: Exclude<CategoryFilter, "all">;
    readonly title: string;
    readonly description: string;
    readonly active: boolean;
    readonly configured: boolean;
    readonly statusText: string;
    readonly icon: React.ReactNode;
    readonly onSwitch: () => void;
  }> = [
    {
      id: "tutor",
      category: "ai",
      title: t("adminStudio.hub.moduleTutorTitle"),
      description: t("adminStudio.hub.moduleTutorDesc"),
      active: tutorActive,
      configured: configuredAiProviders.length > 0,
      statusText: tutorActive
        ? t("adminStudio.hub.statusActive")
        : configuredAiProviders.length > 0
          ? t("adminStudio.hub.statusOff")
          : t("adminStudio.hub.statusPending"),
      icon: <Sparkles className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />,
      onSwitch: () => void handleTutorSwitch(!enabled),
    },
    {
      id: "media",
      category: "media",
      title: t("adminStudio.hub.moduleMediaTitle"),
      description: t("adminStudio.hub.moduleMediaDesc"),
      active: mediaActive,
      configured: mediaActive,
      statusText: mediaActive
        ? t("adminStudio.hub.mediaCountLabel", { count: configuredMediaCount })
        : t("adminStudio.hub.statusPending"),
      icon: <ImageIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />,
      onSwitch: () => setOpenModule("media"),
    },
    {
      id: "zoom",
      category: "schedule",
      title: t("adminStudio.hub.moduleZoomTitle"),
      description: t("adminStudio.hub.moduleZoomDesc"),
      active: zoomConfigured,
      configured: zoomConfigured,
      statusText: zoomConfigured
        ? t("adminStudio.hub.statusActive")
        : t("adminStudio.hub.statusPending"),
      icon: <Video className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />,
      onSwitch: () => setOpenModule("zoom"),
    },
    {
      id: "calendar",
      category: "schedule",
      title: t("adminStudio.hub.moduleCalendarTitle"),
      description: t("adminStudio.hub.moduleCalendarDesc"),
      active: googleCalendarConfigured,
      configured: googleCalendarConfigured,
      statusText: googleCalendarConfigured
        ? t("adminStudio.hub.statusActive")
        : t("adminStudio.hub.statusPending"),
      icon: <Calendar className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />,
      onSwitch: () => setOpenModule("calendar"),
    },
    {
      id: "asaas",
      category: "payments",
      title: t("adminStudio.hub.moduleAsaasTitle"),
      description: t("adminStudio.hub.moduleAsaasDesc"),
      active: asaasConfigured,
      configured: asaasConfigured,
      statusText: asaasConfigured
        ? t("adminStudio.hub.statusActive")
        : t("adminStudio.hub.statusPending"),
      icon: <CreditCard className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />,
      onSwitch: () => setOpenModule("asaas"),
    },
    {
      id: "email",
      category: "email",
      title: t("adminStudio.hub.moduleEmailTitle"),
      description: t("adminStudio.hub.moduleEmailDesc"),
      active: resendConfigured,
      configured: resendConfigured,
      statusText: resendConfigured
        ? t("adminStudio.hub.statusActive")
        : t("adminStudio.hub.statusPending"),
      icon: <Mail className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />,
      onSwitch: () => setOpenModule("email"),
    },
  ];

  const visibleModules =
    category === "all" ? modules : modules.filter((m) => m.category === category);
  const activeCount = modules.filter((m) => m.active).length;

  const tutorModel: TutorAiDrawerModel = {
    tutorActive,
    tutorDrawerTab,
    setTutorDrawerTab,
    overview,
    documents,
    enabled,
    setEnabled,
    chatProvider,
    chatModel,
    setChatModel,
    embeddingProvider,
    embeddingModel,
    setEmbeddingModel,
    dailyQuotaPerStudent,
    setDailyQuotaPerStudent,
    globalDailyQuota,
    setGlobalDailyQuota,
    savingSettings,
    selectedProviderToAdd,
    setSelectedProviderToAdd,
    newApiKey,
    setNewApiKey,
    showNewApiKey,
    setShowNewApiKey,
    customBaseUrl,
    setCustomBaseUrl,
    providerFormKey,
    apiKeyInputRef,
    busyProvider,
    reindexing,
    docTitle,
    docDiscipline,
    docScope,
    docProductId,
    docContent,
    docFormKey,
    creatingDoc,
    setDocTitle,
    setDocDiscipline,
    setDocScope,
    setDocProductId,
    setDocContent,
    configuredAiProviders,
    selectedChatCatalog,
    embeddingProviders,
    selectedEmbeddingCatalog,
    products,
    docStatusLabel,
    validation,
    handleChatProviderChange,
    handleEmbeddingProviderChange,
    handleSaveSettings,
    handleAddOrUpdateProvider,
    handleSelectProviderForReplace,
    handleTestProvider,
    handleRemoveProviderKey,
    handleReindexKnowledge,
    handleCreateDocument,
  };

  return (
    <div className="flex flex-col gap-5">
      {overview.localDemoModeActive ? (
        <EditorialCallout tone="warning">{t("integrations.localDemoNotice")}</EditorialCallout>
      ) : null}

      {/* Barra superior de filtros + contador + tooltip de ajuda */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<CategoryFilter>
          label={t("integrations.title")}
          value={category}
          onChange={setCategory}
          options={[
            { value: "all", label: t("adminStudio.hub.categoryAll") },
            { value: "ai", label: t("adminStudio.hub.categoryAi") },
            { value: "schedule", label: t("adminStudio.hub.categorySchedule") },
            { value: "payments", label: t("adminStudio.hub.categoryPayments") },
            { value: "media", label: t("adminStudio.hub.categoryMedia") },
            { value: "email", label: t("adminStudio.hub.categoryEmail") },
          ]}
        />

        <div className="flex items-center gap-2">
          <span className="rounded-pill bg-[var(--admin-positive-soft)] px-3 py-1 text-meta font-semibold text-[var(--admin-positive)] tabular-nums">
            {t("adminStudio.hub.activeCounter", {
              active: activeCount,
              total: modules.length,
            })}
          </span>
          <HelpTooltip
            label={t("adminStudio.hub.headerTooltipLabel")}
            content={t("adminStudio.hub.headerTooltipText")}
          />
        </div>
      </div>

      {/* Grade modular de 6 cards com interruptor + clique para abrir SideDrawer */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visibleModules.map((mod) => (
          <article
            key={mod.id}
            onClick={() => setOpenModule(mod.id)}
            className={`jp-bento-card group flex cursor-pointer flex-col justify-between gap-5 p-5 transition-all hover:border-[var(--admin-accent)]/45 hover:shadow-[var(--admin-shadow-elevated)] ${
              openModule === mod.id ? "ring-2 ring-[var(--admin-accent)]/35" : ""
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-card bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]">
                  {mod.icon}
                </span>
                <ModuleSwitch
                  checked={mod.active}
                  onChange={() => mod.onSwitch()}
                  label={t("adminStudio.hub.switchLabel", { name: mod.title })}
                />
              </div>

              <div>
                <h2 className="text-block font-semibold text-[var(--admin-text)]">{mod.title}</h2>
                <p className="mt-1 text-meta leading-relaxed text-[var(--admin-text-muted)]">
                  {mod.description}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--admin-border)]/70 pt-3">
              <span
                className={`inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-meta font-semibold ${
                  mod.active
                    ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                    : "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-pill ${
                    mod.active ? "bg-[var(--admin-positive)]" : "bg-[var(--admin-text-muted)]"
                  }`}
                  aria-hidden="true"
                />
                {mod.statusText}
              </span>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenModule(mod.id);
                }}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 text-meta font-semibold text-[var(--admin-accent)] group-hover:underline group-hover:underline-offset-4"
              >
                <span>{t("adminStudio.hub.configureCta")}</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}
      </div>

      {/* Seção Bancos de imagens (Fase B3, #122): gestão das chaves antes em Configurações */}
      <StockProvidersPanel mediaKeys={mediaKeys} />

      <TutorAiDrawer open={openModule === "tutor"} onClose={() => setOpenModule(null)} model={tutorModel} />

      <SchedulingDrawer
        mode={openModule === "zoom" || openModule === "calendar" ? (openModule === "calendar" ? "calendar" : "zoom") : null}
        onClose={() => setOpenModule(null)}
        policy={bookingPolicy}
      />

      <HubDrawers
        openModule={openModule}
        onClose={() => setOpenModule(null)}
        mediaKeys={mediaKeys}
        asaasSandbox={asaasSandbox}
        resendConfigured={resendConfigured}
        contactEmail={contactEmail}
      />
    </div>
  );
}
