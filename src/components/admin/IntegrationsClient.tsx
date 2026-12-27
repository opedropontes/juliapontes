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
import { useRef, useState, type FormEvent } from "react";
import type { IntegrationModuleId } from "@/application/contracts/admin.contracts";
import {
  ConfirmInlineAction,
  handleIntegerKeyDown,
  HelpTooltip,
  ModuleSwitch,
  sanitizeIntegerInput,
  SegmentedControl,
  SideDrawer,
  useAdminToast,
} from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import { validateFormOnSubmit } from "@/components/ui/form-validation";
import { useFieldValidation } from "@/components/ui/use-field-validation";
import type { MediaProviderKeyStatus, StockMediaProvider } from "@/domain/admin/types";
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
import { Link } from "@/i18n/navigation";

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

  // Estado Bancos de Imagens
  const [mediaProviders, setMediaProviders] =
    useState<readonly MediaProviderKeyStatus[]>(initialMediaProviders);
  const [selectedMediaProvider, setSelectedMediaProvider] =
    useState<StockMediaProvider>("UNSPLASH");
  const [mediaApiKey, setMediaApiKey] = useState("");
  const [savingMediaKey, setSavingMediaKey] = useState(false);

  // Estado Política de Agenda / Salas Zoom
  const [defaultMeetingProvider, setDefaultMeetingProvider] = useState<"ZOOM" | "GOOGLE_MEET">(
    initialBookingPolicy.defaultMeetingProvider,
  );
  const [rescheduleMinHours, setRescheduleMinHours] = useState(
    String(initialBookingPolicy.rescheduleMinHours),
  );
  const [minLeadHours, setMinLeadHours] = useState(String(initialBookingPolicy.minLeadHours));
  const [fallbackMeetingUrl, setFallbackMeetingUrl] = useState(
    initialBookingPolicy.fallbackMeetingUrl ?? "",
  );
  const [savingPolicy, setSavingPolicy] = useState(false);

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  const configuredAiProviders = overview.providers.filter((p) => p.configured);
  const configuredMediaCount = mediaProviders.filter((m) => m.configured).length;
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

  // Handlers Bancos de Imagens
  async function handleSaveMediaKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mediaApiKey.trim().length < 8) return;
    setSavingMediaKey(true);
    try {
      const res = await fetch(`/api/admin/integrations/media/${selectedMediaProvider}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: mediaApiKey.trim() }),
      });
      const data = (await res.json()) as {
        readonly providers?: readonly MediaProviderKeyStatus[];
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok || !data.providers) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      setMediaProviders(data.providers);
      setMediaApiKey("");
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } finally {
      setSavingMediaKey(false);
    }
  }

  async function handleDeleteMediaKey(provider: StockMediaProvider) {
    const res = await fetch(`/api/admin/integrations/media/${provider}`, { method: "DELETE" });
    const data = (await res.json()) as { readonly providers?: readonly MediaProviderKeyStatus[] };
    if (res.ok && data.providers) {
      setMediaProviders(data.providers);
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } else {
      pushToast({ tone: "error", title: t("errors.generic") });
    }
  }

  // Handler Política de Agenda / Vídeo
  async function handleSaveBookingPolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateFormOnSubmit(event.currentTarget)) return;
    setSavingPolicy(true);
    try {
      const res = await fetch("/api/admin/booking/policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultMeetingProvider,
          rescheduleMinHours: Number.parseInt(rescheduleMinHours, 10),
          minLeadHours: Number.parseInt(minLeadHours, 10),
          ...(fallbackMeetingUrl.trim() ? { fallbackMeetingUrl: fallbackMeetingUrl.trim() } : {}),
        }),
      });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      pushToast({ tone: "success", title: t("booking.policySavedSuccess") });
    } finally {
      setSavingPolicy(false);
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

  const selectedEntry = overview.providers.find((p) => p.provider === selectedProviderToAdd);
  const isAdding = busyProvider === selectedProviderToAdd;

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
          <span className="rounded-full bg-[var(--admin-positive-soft)] px-3 py-1 text-xs font-semibold text-[var(--admin-positive)] tabular-nums">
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
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]">
                  {mod.icon}
                </span>
                <ModuleSwitch
                  checked={mod.active}
                  onChange={() => mod.onSwitch()}
                  label={t("adminStudio.hub.switchLabel", { name: mod.title })}
                />
              </div>

              <div>
                <h2 className="text-base font-semibold text-[var(--admin-text)]">{mod.title}</h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--admin-text-muted)]">
                  {mod.description}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--admin-border)]/70 pt-3">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  mod.active
                    ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                    : "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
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
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--admin-accent)] group-hover:underline group-hover:underline-offset-4"
              >
                <span>{t("adminStudio.hub.configureCta")}</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}
      </div>

      {/* DRAWER 1: Tutor de Idiomas (IA) — mantém 100% da UX aprovada */}
      <SideDrawer
        open={openModule === "tutor"}
        onClose={() => setOpenModule(null)}
        title={t("adminStudio.hub.moduleTutorTitle")}
        subtitle={t("adminStudio.hub.moduleTutorDesc")}
        icon={<Sparkles className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        badge={
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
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
              <section className="flex flex-col gap-3 rounded-[14px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-4">
                <h3 className="text-sm font-semibold text-[var(--admin-text)]">
                  {t("integrations.providersTitle")}
                </h3>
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
                      className="text-xs font-medium text-[var(--admin-text)]"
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
                      className="text-xs font-medium text-[var(--admin-text)]"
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
                        className="min-h-[42px] rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-3 text-xs font-medium text-[var(--admin-text)]"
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
                        className="text-xs font-medium text-[var(--admin-text)]"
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

                  <Button type="submit" disabled={isAdding} className="min-h-[44px] w-full">
                    {isAdding
                      ? t("integrations.savingCta")
                      : selectedEntry?.configured
                        ? t("integrations.updateKeyCta")
                        : t("integrations.addProviderCta")}
                  </Button>
                </form>

                {/* Lista de provedores configurados */}
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-semibold text-[var(--admin-text-muted)]">
                    {t("integrations.configuredListTitle", { count: configuredAiProviders.length })}
                  </p>
                  {configuredAiProviders.length === 0 ? (
                    <p className="rounded-[10px] border border-dashed border-[var(--admin-border)] bg-[var(--admin-surface)] p-3 text-xs text-[var(--admin-text-muted)]">
                      {t("integrations.configuredListEmpty")}
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {configuredAiProviders.map((item) => {
                        const isRowBusy = busyProvider === item.provider;
                        return (
                          <li
                            key={item.provider}
                            className="flex flex-col gap-2.5 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-[var(--admin-text)]">
                                {item.displayName}
                              </span>
                              <span className="rounded-full bg-[var(--admin-positive-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--admin-positive)]">
                                {item.source === "DATABASE"
                                  ? t("integrations.statusConnectedDb")
                                  : t("integrations.statusConnectedEnv")}
                              </span>
                            </div>
                            {item.keyHint ? (
                              <p className="text-xs text-[var(--admin-text-muted)] tabular-nums">
                                {t("integrations.activeKeyLabel")}: <code>{item.keyHint}</code>
                              </p>
                            ) : null}
                            {item.lastTestStatus ? (
                              <p
                                className={`text-xs ${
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
                                className="min-h-[36px]"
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
                                className="min-h-[36px]"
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
                className="flex flex-col gap-4 rounded-[14px] border border-[var(--admin-border)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--admin-text)]">
                    {t("integrations.routingTitle")}
                  </h3>
                  <HelpTooltip
                    label={t("adminStudio.hub.quotaTooltipLabel")}
                    content={t("adminStudio.hub.quotaTooltipText")}
                  />
                </div>

                <label className="flex items-center gap-2.5 text-sm font-medium text-[var(--admin-text)]">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--admin-accent)]"
                  />
                  <span>{t("integrations.enabledLabel")}</span>
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="chat-provider-select" className="text-xs font-medium">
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
                    <label htmlFor="chat-model-input" className="text-xs font-medium">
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
                    <label htmlFor="embedding-provider-select" className="text-xs font-medium">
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
                    <label htmlFor="embedding-model-input" className="text-xs font-medium">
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
                    <label htmlFor="quota-student-input" className="text-xs font-medium">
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
                    <label htmlFor="quota-global-input" className="text-xs font-medium">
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

                <Button type="submit" disabled={savingSettings} className="min-h-[44px] w-full">
                  {savingSettings ? t("integrations.savingCta") : t("integrations.saveSettingsCta")}
                </Button>
              </form>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[var(--admin-text-muted)]">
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
                <div className="rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] p-3">
                  <p className="text-[11px] text-[var(--admin-text-muted)]">{t("integrations.statTotal")}</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{overview.knowledgeStats.totalDocuments}</p>
                </div>
                <div className="rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-positive-soft)] p-3">
                  <p className="text-[11px] text-[var(--admin-positive)]">{t("integrations.statReady")}</p>
                  <p className="mt-1 text-lg font-semibold text-[var(--admin-positive)] tabular-nums">{overview.knowledgeStats.readyDocuments}</p>
                </div>
                <div className="rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] p-3">
                  <p className="text-[11px] text-[var(--admin-text-muted)]">{t("integrations.statPending")}</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{overview.knowledgeStats.pendingDocuments}</p>
                </div>
                <div className="rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-alert-soft)] p-3">
                  <p className="text-[11px] text-[var(--admin-alert)]">{t("integrations.statFailed")}</p>
                  <p className="mt-1 text-lg font-semibold text-[var(--admin-alert)] tabular-nums">{overview.knowledgeStats.failedDocuments}</p>
                </div>
              </div>

              {documents.length > 0 ? (
                <ul className="divide-y divide-[var(--admin-border)] rounded-[12px] border border-[var(--admin-border)]">
                  {documents.map((doc) => (
                    <li key={doc.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[var(--admin-text)]">{doc.title}</p>
                        <p className="text-[var(--admin-text-muted)]">
                          {doc.scopeType === "GLOBAL_PAID"
                            ? t("integrations.scopeGlobalPaid")
                            : (doc.productTitle ?? t("integrations.scopeProductSpecific"))}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-[var(--admin-surface-muted)] px-2 py-0.5 text-[11px] font-semibold">
                        {docStatusLabel(doc.indexStatus)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}

              <details className="rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-3.5">
                <summary className="cursor-pointer text-xs font-semibold text-[var(--admin-accent)]">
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
                  <Button type="submit" disabled={creatingDoc} className="min-h-[42px]">
                    {creatingDoc ? t("integrations.savingCta") : t("integrations.addDocumentCta")}
                  </Button>
                </form>
              </details>
            </div>
          )}
        </div>
      </SideDrawer>

      {/* DRAWER 2: Bancos de Imagens */}
      <SideDrawer
        open={openModule === "media"}
        onClose={() => setOpenModule(null)}
        title={t("adminStudio.hub.moduleMediaTitle")}
        subtitle={t("adminStudio.mediaProvidersSubtitle")}
        icon={<ImageIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        closeLabel={t("adminStudio.hub.closeDrawerLabel")}
      >
        <div className="flex flex-col gap-5">
          <form
            onSubmit={(e) => void handleSaveMediaKey(e)}
            className="flex flex-col gap-3 rounded-[14px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-4"
          >
            <div className="flex flex-col gap-1">
              <label htmlFor="hub-media-provider" className="text-xs font-medium">
                {t("integrations.providerSelectLabel")}
              </label>
              <select
                id="hub-media-provider"
                value={selectedMediaProvider}
                onChange={(e) => setSelectedMediaProvider(e.target.value as StockMediaProvider)}
                className="jp-input"
              >
                <option value="UNSPLASH">Unsplash</option>
                <option value="PEXELS">Pexels</option>
                <option value="PIXABAY">Pixabay</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="hub-media-key" className="text-xs font-medium">
                {t("integrations.apiKeyInputLabel")}
              </label>
              <input
                id="hub-media-key"
                type="password"
                placeholder={t("integrations.apiKeyPlaceholder")}
                value={mediaApiKey}
                onChange={(e) => setMediaApiKey(e.target.value)}
                className="jp-input"
              />
            </div>
            <Button type="submit" disabled={savingMediaKey} className="min-h-[44px]">
              {t("adminStudio.saveCta")}
            </Button>
          </form>

          <ul className="space-y-2">
            {mediaProviders.map((item) => (
              <li
                key={item.provider}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--admin-border)] p-3.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-[var(--admin-text)]">{item.displayName}</p>
                  <p className="text-xs text-[var(--admin-text-muted)]">
                    {item.configured ? `${item.keyHint ?? "✓"} (${item.source})` : t("adminStudio.hub.statusPending")}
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
                    onConfirm={() => handleDeleteMediaKey(item.provider)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      </SideDrawer>

      {/* DRAWER 3 & 4: Salas Zoom / Google Agenda */}
      <SideDrawer
        open={openModule === "zoom" || openModule === "calendar"}
        onClose={() => setOpenModule(null)}
        title={
          openModule === "calendar"
            ? t("adminStudio.hub.moduleCalendarTitle")
            : t("adminStudio.hub.moduleZoomTitle")
        }
        subtitle={
          openModule === "calendar"
            ? t("adminStudio.hub.moduleCalendarDesc")
            : t("adminStudio.hub.moduleZoomDesc")
        }
        icon={
          openModule === "calendar" ? (
            <Calendar className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Video className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          )
        }
        closeLabel={t("adminStudio.hub.closeDrawerLabel")}
      >
        <form noValidate onSubmit={(e) => void handleSaveBookingPolicy(e)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="hub-meeting-provider" className="text-xs font-medium">
              {t("adminStudio.hub.zoomProviderLabel")}
            </label>
            <select
              id="hub-meeting-provider"
              value={defaultMeetingProvider}
              onChange={(e) => setDefaultMeetingProvider(e.target.value as "ZOOM" | "GOOGLE_MEET")}
              className="jp-input"
            >
              <option value="ZOOM">Zoom</option>
              <option value="GOOGLE_MEET">Google Meet</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <label htmlFor="hub-lead-hours" className="text-xs font-medium">
                  {t("booking.minLeadHoursLabel")}
                </label>
                <HelpTooltip
                  label={t("booking.minLeadHoursLabel")}
                  content={t("adminStudio.tooltips.minLeadHours")}
                />
              </div>
              <input
                id="hub-lead-hours"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                value={minLeadHours}
                onKeyDown={handleIntegerKeyDown}
                onChange={(e) => setMinLeadHours(sanitizeIntegerInput(e.target.value))}
                className="jp-input tabular-nums"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <label htmlFor="hub-reschedule-hours" className="text-xs font-medium">
                  {t("booking.rescheduleMinHoursLabel")}
                </label>
                <HelpTooltip
                  label={t("booking.rescheduleMinHoursLabel")}
                  content={t("adminStudio.tooltips.rescheduleMinHours")}
                />
              </div>
              <input
                id="hub-reschedule-hours"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                value={rescheduleMinHours}
                onKeyDown={handleIntegerKeyDown}
                onChange={(e) => setRescheduleMinHours(sanitizeIntegerInput(e.target.value))}
                className="jp-input tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="hub-fallback-url" className="text-xs font-medium">
              {t("adminStudio.hub.fallbackMeetingLabel")}
            </label>
            <input
              id="hub-fallback-url"
              type="url"
              placeholder="https://zoom.us/j/..."
              value={fallbackMeetingUrl}
              onChange={(e) => setFallbackMeetingUrl(e.target.value)}
              className="jp-input"
            />
            <p className="text-xs text-[var(--admin-text-muted)]">
              {t("adminStudio.hub.fallbackMeetingHelp")}
            </p>
          </div>

          <Button type="submit" disabled={savingPolicy} className="min-h-[44px]">
            {t("adminStudio.hub.saveSchedulePrefsCta")}
          </Button>

          <Link
            href="/admin/agenda"
            className="inline-flex min-h-[40px] items-center justify-center rounded-[10px] border border-[var(--admin-border)] text-xs font-medium text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)]"
          >
            {t("adminStudio.hub.openFullScheduleCta")} →
          </Link>
        </form>
      </SideDrawer>

      {/* DRAWER 5: Pagamentos Asaas */}
      <SideDrawer
        open={openModule === "asaas"}
        onClose={() => setOpenModule(null)}
        title={t("adminStudio.hub.moduleAsaasTitle")}
        subtitle={t("adminStudio.hub.moduleAsaasDesc")}
        icon={<CreditCard className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        closeLabel={t("adminStudio.hub.closeDrawerLabel")}
      >
        <div className="flex flex-col gap-4">
          <div className="rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-4 text-sm">
            <p className="text-xs font-medium text-[var(--admin-text-muted)]">
              {t("adminStudio.hub.asaasEnvLabel")}
            </p>
            <p className="mt-1 font-semibold text-[var(--admin-text)]">
              {asaasSandbox
                ? t("adminStudio.hub.asaasEnvSandbox")
                : t("adminStudio.hub.asaasEnvProduction")}
            </p>
          </div>
          <EditorialCallout tone="info">{t("adminStudio.hub.asaasNote")}</EditorialCallout>
          <Link
            href="/admin/comercial"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-[var(--admin-accent)] px-4 text-sm font-medium text-[var(--admin-on-accent)] hover:bg-[var(--admin-accent-hover)]"
          >
            {t("adminStudio.hub.openCommercialCta")} →
          </Link>
        </div>
      </SideDrawer>

      {/* DRAWER 6: Envio de E-mails */}
      <SideDrawer
        open={openModule === "email"}
        onClose={() => setOpenModule(null)}
        title={t("adminStudio.hub.moduleEmailTitle")}
        subtitle={t("adminStudio.hub.moduleEmailDesc")}
        icon={<Mail className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        closeLabel={t("adminStudio.hub.closeDrawerLabel")}
      >
        <div className="flex flex-col gap-4">
          <div className="space-y-3 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-4 text-sm">
            <div>
              <p className="text-xs font-medium text-[var(--admin-text-muted)]">
                {t("adminStudio.hub.emailSenderLabel")}
              </p>
              <p className="mt-0.5 font-semibold text-[var(--admin-text)]">
                {resendConfigured
                  ? t("adminStudio.resendConnected")
                  : t("adminStudio.resendDemo")}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-[var(--admin-text-muted)]">
                {t("adminStudio.hub.emailContactLabel")}
              </p>
              <p className="mt-0.5 font-medium text-[var(--admin-text)]">{contactEmail}</p>
            </div>
          </div>
          <EditorialCallout tone="info">{t("adminStudio.hub.emailNote")}</EditorialCallout>
          <Link
            href="/admin/configuracoes"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-[var(--admin-accent)] px-4 text-sm font-medium text-[var(--admin-on-accent)] hover:bg-[var(--admin-accent-hover)]"
          >
            {t("adminStudio.hub.openSettingsCta")} →
          </Link>
        </div>
      </SideDrawer>
    </div>
  );
}
