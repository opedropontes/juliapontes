"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState, type FormEvent } from "react";
import {
  AdminListToolbar,
  AdminPagination,
  buildPagedListUrl,
  ConfirmInlineAction,
  HelpTooltip,
  useAdminPagedList,
  useAdminToast,
  useDebouncedValue,
} from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import type {
  AdminAuditLogRecord,
  AdminPagedResult,
  AdminSiteSettingsView,
  MediaProviderKeyStatus,
  StockMediaProvider,
} from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";

export interface AdminSettingsClientProps {
  readonly locale: SupportedLocale;
  readonly initialSettings: AdminSiteSettingsView;
  readonly initialAuditLogsPage: AdminPagedResult<AdminAuditLogRecord>;
  readonly initialMediaProviders: readonly MediaProviderKeyStatus[];
}

type SettingsSectionId = "channels" | "stock" | "audit";

interface ChannelsDraft {
  readonly whatsappEnabled: boolean;
  readonly whatsappNumber: string;
  readonly whatsappMessagePt: string;
  readonly whatsappMessageIt: string;
  readonly contactEmail: string;
}

/**
 * Painel de Configurações inspirado na Proposta 01:
 * subnavegação lateral agrupada em 3 clusters, rastreamento de alterações não salvas
 * com barra contextual fixa (`Descartar` / `Salvar configurações →`) e confirmação inline.
 */
export function AdminSettingsClient({
  locale,
  initialSettings,
  initialAuditLogsPage,
  initialMediaProviders,
}: AdminSettingsClientProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();

  const [section, setSection] = useState<SettingsSectionId>("channels");
  const [savedChannels, setSavedChannels] = useState<ChannelsDraft>({
    whatsappEnabled: initialSettings.whatsappEnabled,
    whatsappNumber: initialSettings.whatsappNumber ?? "",
    whatsappMessagePt: initialSettings.whatsappMessagePt,
    whatsappMessageIt: initialSettings.whatsappMessageIt,
    contactEmail: initialSettings.contactEmail,
  });
  const [channels, setChannels] = useState<ChannelsDraft>(savedChannels);
  const [saving, setSaving] = useState(false);

  const [mediaProviders, setMediaProviders] =
    useState<readonly MediaProviderKeyStatus[]>(initialMediaProviders);
  const [selectedMediaProvider, setSelectedMediaProvider] =
    useState<StockMediaProvider>("UNSPLASH");
  const [mediaApiKey, setMediaApiKey] = useState("");
  const [savingMediaKey, setSavingMediaKey] = useState(false);

  const [auditFilter, setAuditFilter] = useState("");
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(initialAuditLogsPage.pageSize);
  const auditQuery = useDebouncedValue(auditFilter.trim(), 250);
  const auditUrl = useMemo(
    () =>
      buildPagedListUrl("/api/admin/audit-logs", {
        q: auditQuery,
        page: auditPage,
        pageSize: auditPageSize,
      }),
    [auditQuery, auditPage, auditPageSize],
  );
  const auditLogs = useAdminPagedList(initialAuditLogsPage, auditUrl);

  const isDirty = useMemo(
    () => JSON.stringify(channels) !== JSON.stringify(savedChannels),
    [channels, savedChannels],
  );

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          whatsappEnabled: channels.whatsappEnabled,
          whatsappNumber: channels.whatsappNumber.trim() || null,
          whatsappMessagePt: channels.whatsappMessagePt.trim(),
          whatsappMessageIt: channels.whatsappMessageIt.trim(),
          contactEmail: channels.contactEmail.trim(),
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
      setSavedChannels(channels);
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
    } finally {
      setSaving(false);
    }
  }

  function handleDiscard() {
    setChannels(savedChannels);
    pushToast({ tone: "info", title: t("adminStudio.discardedChangesToast") });
  }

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

  const navClusters: ReadonlyArray<{
    readonly group: string;
    readonly items: ReadonlyArray<{ readonly id: SettingsSectionId; readonly label: string }>;
  }> = [
    {
      group: t("adminStudio.settingsGroupPublic"),
      items: [{ id: "channels", label: t("adminStudio.settingsNavChannels") }],
    },
    {
      group: t("adminStudio.settingsGroupVisual"),
      items: [{ id: "stock", label: t("adminStudio.settingsNavStock") }],
    },
    {
      group: t("adminStudio.settingsGroupAudit"),
      items: [{ id: "audit", label: t("adminStudio.settingsNavAudit") }],
    },
  ];

  function auditResourceLabel(raw: string): string {
    switch (raw) {
      case "order":
        return t("adminStudio.enums.auditResource.order");
      case "blog_post":
        return t("adminStudio.enums.auditResource.blog_post");
      case "free_resource":
        return t("adminStudio.enums.auditResource.free_resource");
      case "media_asset":
        return t("adminStudio.enums.auditResource.media_asset");
      case "course":
        return t("adminStudio.enums.auditResource.course");
      case "coupon":
        return t("adminStudio.enums.auditResource.coupon");
      case "site_settings":
        return t("adminStudio.enums.auditResource.site_settings");
      case "ai_provider":
        return t("adminStudio.enums.auditResource.ai_provider");
      case "booking":
        return t("adminStudio.enums.auditResource.booking");
      case "comment":
        return t("adminStudio.enums.auditResource.comment");
      case "assignment_submission":
      case "submission":
        return t("adminStudio.enums.auditResource.assignment_submission");
      case "certificate":
        return t("adminStudio.enums.auditResource.certificate");
      case "user":
        return t("adminStudio.enums.auditResource.user");
      default: {
        const readable = raw.replaceAll("_", " ").trim();
        return readable ? readable.charAt(0).toUpperCase() + readable.slice(1) : raw;
      }
    }
  }

  return (
    <div className="jp-bento-card overflow-hidden lg:grid lg:grid-cols-[230px_minmax(0,1fr)] lg:divide-x lg:divide-[var(--admin-border)]">
      {/* Subnavegação lateral agrupada */}
      <aside
        aria-label={t("adminStudio.settingsTitle")}
        className="divide-y divide-[var(--admin-border)] border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 lg:border-b-0"
      >
        {navClusters.map((cluster) => (
          <div key={cluster.group} className="space-y-1 p-3.5">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--color-secondary)]">
              {cluster.group}
            </p>
            <ul className="space-y-0.5">
              {cluster.items.map((item) => {
                const active = section === item.id;
                const showDirtyDot = item.id === "channels" && isDirty;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={active ? "page" : undefined}
                      onClick={() => setSection(item.id)}
                      className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between border-l-[3px] px-3 text-left text-sm transition-colors ${
                        active
                          ? "border-[var(--color-brand-primary)] bg-[var(--color-surface)] font-semibold text-[var(--color-brand-primary)]"
                          : "border-transparent text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                      }`}
                    >
                      <span>{item.label}</span>
                      {showDirtyDot ? (
                        <span
                          aria-label={t("adminStudio.unsavedChangesLabel")}
                          className="text-xs text-[var(--color-brand-primary)]"
                        >
                          ●
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </aside>

      {/* Conteúdo principal */}
      <div className="flex min-w-0 flex-col justify-between">
        {section === "channels" ? (
          <form onSubmit={(e) => void handleSaveSettings(e)} className="flex flex-1 flex-col justify-between">
            <div className="space-y-5 p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-hairline)] pb-4">
                <h2 className="text-base font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                  {t("adminStudio.settingsNavChannels")}
                </h2>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    initialSettings.resendConfigured
                      ? "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
                      : "bg-[var(--color-subtle)] text-[var(--color-secondary)]"
                  }`}
                >
                  {t("adminStudio.resendStatusLabel")}:{" "}
                  {initialSettings.resendConfigured
                    ? t("adminStudio.resendConnected")
                    : t("adminStudio.resendDemo")}
                </span>
              </div>

              <label className="flex items-center gap-2.5 text-sm font-medium text-[var(--admin-text)]">
                <input
                  type="checkbox"
                  checked={channels.whatsappEnabled}
                  onChange={(e) =>
                    setChannels((prev) => ({ ...prev, whatsappEnabled: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[var(--admin-accent)]"
                />
                <span>{t("adminStudio.whatsappEnabledLabel")}</span>
                <HelpTooltip
                  label={t("adminStudio.whatsappEnabledLabel")}
                  content={t("adminStudio.tooltips.whatsappButton")}
                />
              </label>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor="cfg-wa-number" className="text-xs font-medium text-[var(--color-primary)]">
                    {t("adminStudio.whatsappNumberLabel")}
                  </label>
                  <input
                    id="cfg-wa-number"
                    type="text"
                    value={channels.whatsappNumber}
                    onChange={(e) =>
                      setChannels((prev) => ({ ...prev, whatsappNumber: e.target.value }))
                    }
                    className="jp-input"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="cfg-contact-email" className="text-xs font-medium text-[var(--color-primary)]">
                    {t("adminStudio.contactEmailLabel")}
                  </label>
                  <input
                    id="cfg-contact-email"
                    type="email"
                    required
                    value={channels.contactEmail}
                    onChange={(e) =>
                      setChannels((prev) => ({ ...prev, contactEmail: e.target.value }))
                    }
                    className="jp-input"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="cfg-wa-pt" className="text-xs font-medium text-[var(--color-primary)]">
                    {t("adminStudio.whatsappMsgPtLabel")}
                  </label>
                  <input
                    id="cfg-wa-pt"
                    type="text"
                    required
                    value={channels.whatsappMessagePt}
                    onChange={(e) =>
                      setChannels((prev) => ({ ...prev, whatsappMessagePt: e.target.value }))
                    }
                    className="jp-input"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="cfg-wa-it" className="text-xs font-medium text-[var(--color-primary)]">
                    {t("adminStudio.whatsappMsgItLabel")}
                  </label>
                  <input
                    id="cfg-wa-it"
                    type="text"
                    required
                    value={channels.whatsappMessageIt}
                    onChange={(e) =>
                      setChannels((prev) => ({ ...prev, whatsappMessageIt: e.target.value }))
                    }
                    className="jp-input"
                  />
                </div>
              </div>
            </div>

            {/* Barra contextual fixa de alterações não salvas */}
            <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-hairline)] bg-[var(--color-canvas)] px-5 py-3.5 sm:px-7">
              <p
                className={`text-xs font-semibold ${
                  isDirty
                    ? "text-[var(--color-brand-primary)]"
                    : "text-[var(--color-success-text)]"
                }`}
              >
                {isDirty
                  ? `● ${t("adminStudio.unsavedChangesLabel")}`
                  : `✓ ${t("adminStudio.syncedSettingsLabel")}`}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                {isDirty ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-[44px]"
                    disabled={saving}
                    onClick={handleDiscard}
                  >
                    {t("adminStudio.discardChangesCta")}
                  </Button>
                ) : null}
                <Button type="submit" disabled={saving || !isDirty} className="min-h-[44px]">
                  {saving ? t("adminStudio.savingCta") : `${t("adminStudio.saveSettingsCta")} →`}
                </Button>
              </div>
            </div>
          </form>
        ) : null}

        {section === "stock" ? (
          <div className="flex flex-col gap-5 p-5 sm:p-7">
            <div className="border-b border-[var(--color-hairline)] pb-4">
              <h2 className="text-base font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                {t("adminStudio.mediaProvidersTitle")}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--color-secondary)]">
                {t("adminStudio.mediaProvidersSubtitle")}
              </p>
            </div>

            <form
              onSubmit={(e) => void handleSaveMediaKey(e)}
              className="flex flex-wrap items-end gap-3 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-4"
            >
              <div className="flex flex-col gap-1">
                <label htmlFor="stock-provider-select" className="text-xs font-medium">
                  Provedor
                </label>
                <select
                  id="stock-provider-select"
                  value={selectedMediaProvider}
                  onChange={(e) => setSelectedMediaProvider(e.target.value as StockMediaProvider)}
                  className="jp-input w-auto min-w-[160px]"
                >
                  <option value="UNSPLASH">Unsplash</option>
                  <option value="PEXELS">Pexels</option>
                  <option value="PIXABAY">Pixabay</option>
                </select>
              </div>
              <div className="flex min-w-[240px] flex-1 flex-col gap-1">
                <label htmlFor="stock-provider-key" className="text-xs font-medium">
                  Chave de acesso
                </label>
                <input
                  id="stock-provider-key"
                  type="password"
                  placeholder="Cole a chave de acesso..."
                  value={mediaApiKey}
                  onChange={(e) => setMediaApiKey(e.target.value)}
                  className="jp-input"
                />
              </div>
              <Button type="submit" disabled={savingMediaKey} className="min-h-[44px]">
                {t("adminStudio.saveCta")}
              </Button>
            </form>

            <ul className="divide-y divide-[var(--color-hairline)] rounded-[var(--radius-sm)] border border-[var(--color-hairline)]">
              {mediaProviders.map((item) => (
                <li
                  key={item.provider}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-sm"
                >
                  <div>
                    <span className="font-medium text-[var(--color-primary)]">
                      {item.displayName}
                    </span>
                    <span className="ms-2 text-xs text-[var(--color-secondary)]">
                      {item.configured ? `${item.keyHint ?? "✓"} (${item.source})` : "Não configurado"}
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
                      onConfirm={() => handleDeleteMediaKey(item.provider)}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {section === "audit" ? (
          <div className="flex flex-col">
            <AdminListToolbar
              searchValue={auditFilter}
              onSearchChange={(val) => {
                setAuditFilter(val);
                setAuditPage(1);
              }}
              searchPlaceholder={t("adminStudio.auditFilterPlaceholder")}
              totalCount={auditLogs.data.total}
              filters={
                <div className="flex items-center gap-1.5">
                  <h2 className="text-sm font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                    {t("auth.admin.activityTitle")}
                  </h2>
                  <HelpTooltip
                    label={t("auth.admin.activityTitle")}
                    content={t("adminStudio.tooltips.auditLog")}
                    align="start"
                  />
                </div>
              }
            />

            {auditLogs.error ? (
              <p
                role="alert"
                className="border-b border-[var(--admin-border)] px-4 py-2 text-xs text-[var(--admin-alert)]"
              >
                {t("errors.generic")}
              </p>
            ) : null}

            <div
              tabIndex={0}
              role="region"
              aria-label={t("auth.admin.activityTitle")}
              aria-busy={auditLogs.loading}
              className="jp-table-wrap rounded-none border-0"
            >
              <table className="text-left text-xs">
                <thead className="text-[var(--color-secondary)]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">{t("auth.admin.colEvent")}</th>
                    <th className="px-4 py-2.5 font-semibold">{t("auth.admin.colResource")}</th>
                    <th className="px-4 py-2.5 font-semibold">Responsável</th>
                    <th className="px-4 py-2.5 font-semibold">{t("auth.admin.colDate")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-hairline)]">
                  {auditLogs.data.items.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 font-medium text-[var(--color-primary)]">
                        {log.action}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--admin-text-muted)]">
                        {auditResourceLabel(log.resourceType)}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--color-secondary)]">
                        {log.actorEmail ?? "Sistema"}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--color-secondary)] tabular-nums">
                        {new Intl.DateTimeFormat(locale === "it" ? "it-IT" : "pt-BR", {
                          dateStyle: "short",
                          timeStyle: "medium",
                          timeZone: "America/Sao_Paulo",
                        }).format(new Date(log.createdAt))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <AdminPagination
              totalItems={auditLogs.data.total}
              page={auditPage}
              pageSize={auditPageSize}
              pageSizeOptions={[15, 30, 50]}
              onPageChange={setAuditPage}
              onPageSizeChange={setAuditPageSize}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
