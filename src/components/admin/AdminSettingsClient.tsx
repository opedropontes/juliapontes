"use client";

import { useTranslations } from "next-intl";
import { useTranslateKey } from "@/i18n/translate-key";
import { useMemo, useState, type FormEvent } from "react";
import {
  AdminListToolbar,
  AdminLoadingStatus,
  AdminPagination,
  buildPagedListUrl,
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
} from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";

export interface AdminSettingsClientProps {
  readonly locale: SupportedLocale;
  /** Seção exibida ao abrir a página (padrão: a primeira permitida em `sections`). */
  readonly initialSection?: SettingsSectionId;
  /** Seções permitidas nesta página; com uma só, o switcher lateral é omitido (padrão: todas). */
  readonly sections?: readonly SettingsSectionId[];
  /** Configurações atuais do site — exibidas na seção `channels` (WhatsApp e Contato). */
  readonly initialSettings?: AdminSiteSettingsView;
  /** Primeira página do registro de atividades — exibida na seção `audit`. */
  readonly initialAuditLogsPage?: AdminPagedResult<AdminAuditLogRecord>;
}

/**
 * Seções do painel de Configurações do Estúdio.
 * A gestão de bancos de imagens (`stock`) vive em `/admin/integracoes` desde a Fase B3 (#122).
 */
export type SettingsSectionId = "channels" | "audit";

const ALL_SETTINGS_SECTIONS: readonly SettingsSectionId[] = ["channels", "audit"];

const EMPTY_SETTINGS: AdminSiteSettingsView = {
  whatsappEnabled: false,
  whatsappNumber: null,
  whatsappMessagePt: "",
  whatsappMessageIt: "",
  contactEmail: "",
  resendConfigured: false,
};

const EMPTY_AUDIT_PAGE: AdminPagedResult<AdminAuditLogRecord> = {
  items: [],
  total: 0,
  page: 1,
  pageSize: 15,
};

interface ChannelsDraft {
  readonly whatsappEnabled: boolean;
  readonly whatsappNumber: string;
  readonly whatsappMessagePt: string;
  readonly whatsappMessageIt: string;
  readonly contactEmail: string;
}

/** Converte as configurações do site no rascunho editável dos canais públicos. */
function toChannelsDraft(settings: AdminSiteSettingsView): ChannelsDraft {
  return {
    whatsappEnabled: settings.whatsappEnabled,
    whatsappNumber: settings.whatsappNumber ?? "",
    whatsappMessagePt: settings.whatsappMessagePt,
    whatsappMessageIt: settings.whatsappMessageIt,
    contactEmail: settings.contactEmail,
  };
}

/**
 * Painel de Configurações do Estúdio:
 * seções `channels` (WhatsApp e Contato) e `audit` (Registro de Atividades) com subnavegação
 * lateral agrupada, rastreamento de alterações não salvas com barra contextual fixa
 * (`Descartar` / `Salvar configurações →`) e paginação.
 *
 * @param props Locale, seção inicial, seções permitidas e os dados iniciais de cada seção.
 * @returns Painel de configurações (o switcher lateral só aparece com mais de uma seção).
 * @throws Nunca lança — falhas de API viram toast de erro.
 * @example
 * <AdminSettingsClient locale="pt" initialSection="channels" sections={["channels"]} initialSettings={settings} />
 */
export function AdminSettingsClient({
  locale,
  initialSection = "channels",
  sections,
  initialSettings,
  initialAuditLogsPage,
}: AdminSettingsClientProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();

  const allowedSections = useMemo<readonly SettingsSectionId[]>(() => {
    const requested = sections ?? ALL_SETTINGS_SECTIONS;
    const unique = [...new Set(requested)].filter((id) => ALL_SETTINGS_SECTIONS.includes(id));
    return unique.length > 0 ? unique : ALL_SETTINGS_SECTIONS;
  }, [sections]);

  const [section, setSection] = useState<SettingsSectionId>(() =>
    allowedSections.includes(initialSection) ? initialSection : (allowedSections[0] ?? "channels"),
  );

  const settings = initialSettings ?? EMPTY_SETTINGS;
  const [savedChannels, setSavedChannels] = useState<ChannelsDraft>(() => toChannelsDraft(settings));
  const [channels, setChannels] = useState<ChannelsDraft>(savedChannels);
  const [saving, setSaving] = useState(false);

  const auditInitialPage = initialAuditLogsPage ?? EMPTY_AUDIT_PAGE;
  const [auditFilter, setAuditFilter] = useState("");
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(auditInitialPage.pageSize);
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
  const auditLogs = useAdminPagedList<AdminAuditLogRecord>(auditInitialPage, auditUrl);

  const isDirty = useMemo(
    () => JSON.stringify(channels) !== JSON.stringify(savedChannels),
    [channels, savedChannels],
  );

  const translateKey = useTranslateKey();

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

  const navClusters: ReadonlyArray<{
    readonly group: string;
    readonly items: ReadonlyArray<{ readonly id: SettingsSectionId; readonly label: string }>;
  }> = [
    ...(allowedSections.includes("channels")
      ? [
          {
            group: t("adminStudio.settingsGroupPublic"),
            items: [{ id: "channels" as const, label: t("adminStudio.settingsNavChannels") }],
          },
        ]
      : []),
    ...(allowedSections.includes("audit")
      ? [
          {
            group: t("adminStudio.settingsGroupAudit"),
            items: [{ id: "audit" as const, label: t("adminStudio.settingsNavAudit") }],
          },
        ]
      : []),
  ];

  const showSwitcher = navClusters.length > 1;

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
    <div
      className={`jp-bento-card overflow-hidden${
        showSwitcher
          ? " lg:grid lg:grid-cols-[230px_minmax(0,1fr)] lg:divide-x lg:divide-[var(--admin-border)]"
          : ""
      }`}
    >
      {/* Subnavegação lateral agrupada (omitida quando a página expõe uma única seção) */}
      {showSwitcher ? (
        <aside
          aria-label={t("adminStudio.settingsTitle")}
          className="divide-y divide-[var(--admin-border)] border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 lg:border-b-0"
        >
          {navClusters.map((cluster) => (
            <div key={cluster.group} className="space-y-1 p-3.5">
              <p className="px-3 pb-1 text-meta font-semibold uppercase tracking-[0.08em] text-[var(--color-secondary)]">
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
                        className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between border-l-[3px] px-3 text-left text-body transition-colors ${
                          active
                            ? "border-[var(--color-brand-primary)] bg-[var(--color-surface)] font-semibold text-[var(--color-brand-primary)]"
                            : "border-transparent text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                        }`}
                      >
                        <span>{item.label}</span>
                        {showDirtyDot ? (
                          <span
                            aria-label={t("adminStudio.unsavedChangesLabel")}
                            className="text-meta text-[var(--color-brand-primary)]"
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
      ) : null}

      {/* Conteúdo principal */}
      <div className="flex min-w-0 flex-col justify-between">
        {section === "channels" && initialSettings ? (
          <form onSubmit={(e) => void handleSaveSettings(e)} className="flex flex-1 flex-col justify-between">
            <div className="space-y-5 p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-hairline)] pb-4">
                <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                  {t("adminStudio.settingsNavChannels")}
                </h2>
                <span
                  className={`rounded-pill px-3 py-1 text-meta font-medium ${
                    settings.resendConfigured
                      ? "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
                      : "bg-[var(--color-subtle)] text-[var(--color-secondary)]"
                  }`}
                >
                  {t("adminStudio.resendStatusLabel")}:{" "}
                  {settings.resendConfigured
                    ? t("adminStudio.resendConnected")
                    : t("adminStudio.resendDemo")}
                </span>
              </div>

              <label className="flex items-center gap-2.5 text-body font-medium text-[var(--admin-text)]">
                <input
                  type="checkbox"
                  checked={channels.whatsappEnabled}
                  onChange={(e) =>
                    setChannels((prev) => ({ ...prev, whatsappEnabled: e.target.checked }))
                  }
                  className="h-6 w-6 accent-[var(--admin-accent)]"
                />
                <span>{t("adminStudio.whatsappEnabledLabel")}</span>
                <HelpTooltip
                  label={t("adminStudio.whatsappEnabledLabel")}
                  content={t("adminStudio.tooltips.whatsappButton")}
                />
              </label>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor="cfg-wa-number" className="text-meta font-medium text-[var(--color-primary)]">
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
                  <label htmlFor="cfg-contact-email" className="text-meta font-medium text-[var(--color-primary)]">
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
                  <label htmlFor="cfg-wa-pt" className="text-meta font-medium text-[var(--color-primary)]">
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
                  <label htmlFor="cfg-wa-it" className="text-meta font-medium text-[var(--color-primary)]">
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
                className={`text-meta font-semibold ${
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
                  <h2 className="text-body font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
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
                className="border-b border-[var(--admin-border)] px-4 py-2 text-meta text-[var(--admin-alert)]"
              >
                {t("errors.generic")}
              </p>
            ) : null}

            <AdminLoadingStatus loading={auditLogs.loading} />

            <div
              tabIndex={0}
              role="region"
              aria-label={t("auth.admin.activityTitle")}
              aria-busy={auditLogs.loading}
              className="jp-table-wrap rounded-none border-0"
            >
              <table className="text-left text-meta">
                <caption className="visually-hidden">{t("auth.admin.activityTitle")}</caption>
                <thead className="text-[var(--color-secondary)]">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">{t("auth.admin.colEvent")}</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">{t("auth.admin.colResource")}</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.responsible")}</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">{t("auth.admin.colDate")}</th>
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
                        {log.actorEmail ?? t("adminStudio.systemActorLabel")}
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
