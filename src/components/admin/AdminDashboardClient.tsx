"use client";

import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Puzzle,
  Sparkles,
  Video,
  Wallet,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  EmptyStateCard,
  HelpTooltip,
  SegmentedControl,
} from "@/components/admin/ui";
import {
  formatReportDateRange,
  formatReportDeltaView,
  reportDeltaToneArrow,
  reportDeltaToneClass,
} from "@/components/admin/commercial/reports/report-ui";
import type { AdminDashboardSnapshot } from "@/domain/admin/types";
import type { SupportedLocale, UserRole } from "@/domain/identity/types";
import { Link } from "@/i18n/navigation";

export interface DashboardModuleSummary {
  readonly id: "tutor" | "zoom" | "asaas" | "media";
  readonly category: "ai" | "video" | "payments" | "images";
  readonly title: string;
  readonly description: string;
  readonly active: boolean;
}

export interface AdminDashboardClientProps {
  readonly locale: SupportedLocale;
  readonly role: UserRole;
  readonly snapshot: AdminDashboardSnapshot;
  readonly modules?: readonly DashboardModuleSummary[];
}

type ModuleFilter = "all" | "ai" | "video" | "payments" | "images";

function formatBrl(cents: number, locale: SupportedLocale): string {
  return new Intl.NumberFormat(locale === "it" ? "it-IT" : "pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

function formatLessonTime(iso: string, locale: SupportedLocale): string {
  return new Intl.DateTimeFormat(locale === "it" ? "it-IT" : "pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));
}

function ModuleIcon({ id }: { readonly id: DashboardModuleSummary["id"] }) {
  switch (id) {
    case "tutor":
      return <Sparkles className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case "zoom":
      return <Video className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case "asaas":
      return <CreditCard className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case "media":
      return <ImageIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
  }
}

/**
 * Painel do Dia em Bento Grid (*Caderno Modular* — Opção 4):
 * Agenda de Hoje + Fila de Atenção + Resumo do Mês (com tooltip) e seção
 * inferior de Módulos e Integrações clicáveis para abrir o drawer direto.
 */
export function AdminDashboardClient({
  locale,
  role,
  snapshot,
  modules = [],
}: AdminDashboardClientProps) {
  const t = useTranslations("adminStudio");
  const tCat = useTranslations("catalog");
  const isAdmin = role === "ADMIN";
  const [moduleFilter, setModuleFilter] = useState<ModuleFilter>("all");

  const filteredModules = useMemo(() => {
    if (moduleFilter === "all") return modules;
    return modules.filter((m) => m.category === moduleFilter);
  }, [moduleFilter, modules]);

  const activeModulesCount = modules.filter((m) => m.active).length;
  const revenueDelta = formatReportDeltaView(snapshot.revenueMonthDeltaPct, locale);

  return (
    <div className="flex flex-col gap-5">
      {/* Linha superior: 3 Bento Cards equilibrados */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Card 1 — Agenda de Hoje / Próximas Aulas */}
        <section className="jp-bento-card flex flex-col p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-body font-semibold text-[var(--admin-text)]">
              <Calendar className="h-4 w-4 text-[var(--admin-accent)]" strokeWidth={1.75} aria-hidden="true" />
              <span>{t("dashboard.scheduleTitle")}</span>
            </h2>
            <span className="rounded-pill bg-[var(--admin-surface-muted)] px-2 py-1 text-meta font-medium text-[var(--admin-text-muted)] tabular-nums">
              {snapshot.upcomingBookingsCount}
            </span>
          </div>

          {snapshot.upcomingBookings.length === 0 ? (
            <div className="flex-1">
              <EmptyStateCard
                icon={<Calendar className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
                title={t("dashboard.scheduleEmptyTitle")}
                description={t("dashboard.scheduleEmptyBody")}
                action={
                  isAdmin ? (
                    <Link
                      href="/admin/ensino/aulas-101"
                      className="inline-flex min-h-control-md items-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-medium text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)]"
                    >
                      {t("dashboard.scheduleManageCta")}
                    </Link>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-[var(--admin-border)]/70">
              {snapshot.upcomingBookings.map((booking) => (
                <li key={booking.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-body font-semibold text-[var(--admin-text)]">
                      {formatLessonTime(booking.startsAt, locale)} · {booking.studentName}
                    </p>
                    <p className="text-meta text-[var(--admin-text-muted)]">
                      {booking.discipline === "PORTUGUESE"
                        ? tCat("disciplinePortuguese")
                        : tCat("disciplineItalian")}
                    </p>
                  </div>
                  {booking.meetingJoinUrl ? (
                    <a
                      href={booking.meetingJoinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-control-md shrink-0 items-center gap-1 rounded-control bg-[var(--admin-accent)] px-3 text-meta font-medium text-[var(--admin-on-accent)] hover:bg-[var(--admin-accent-hover)]"
                    >
                      <span>{t("dashboard.scheduleOpenRoom")}</span>
                      <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  ) : (
                    <Link
                      href="/admin/ensino/aulas-101"
                      className="inline-flex min-h-control-md shrink-0 items-center rounded-control border border-[var(--admin-border-strong)] px-3 text-meta font-medium text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)]"
                    >
                      {t("dashboard.scheduleManageCta")}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Card 2 — Fila de Atenção */}
        <section className="jp-bento-card flex flex-col p-5">
          <div className="mb-4 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-[var(--admin-alert)]" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-body font-semibold text-[var(--admin-text)]">
              {t("dashboard.attentionTitle")}
            </h2>
          </div>

          <ul className="divide-y divide-[var(--admin-border)]/70">
            <li>
              <Link
                href="/admin/ensino/cursos"
                className="flex min-h-control-lg items-center justify-between gap-3 py-2.5 text-body transition-colors hover:text-[var(--admin-accent)]"
              >
                <span className="inline-flex items-center gap-2.5">
                  {snapshot.pendingSubmissionsCount > 0 ? (
                    <span className="h-2.5 w-2.5 shrink-0 rounded-pill bg-[var(--admin-alert)]" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--admin-positive)]" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span className="text-[var(--admin-text)]">
                    {snapshot.pendingSubmissionsCount > 0
                      ? t("dashboard.attentionSubmissions", { count: snapshot.pendingSubmissionsCount })
                      : t("dashboard.attentionSubmissionsZero")}
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[var(--admin-text-muted)]" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link
                href="/admin/ensino/cursos"
                className="flex min-h-control-lg items-center justify-between gap-3 py-2.5 text-body transition-colors hover:text-[var(--admin-accent)]"
              >
                <span className="inline-flex items-center gap-2.5">
                  {snapshot.flaggedCommentsCount > 0 ? (
                    <span className="h-2.5 w-2.5 shrink-0 rounded-pill bg-[var(--admin-alert)]" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--admin-positive)]" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span className="text-[var(--admin-text)]">
                    {snapshot.flaggedCommentsCount > 0
                      ? t("dashboard.attentionComments", { count: snapshot.flaggedCommentsCount })
                      : t("dashboard.attentionCommentsZero")}
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[var(--admin-text-muted)]" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </li>
            {isAdmin ? (
              <li>
                <Link
                  href="/admin/comercial/condicoes"
                  className="flex min-h-control-lg items-center justify-between gap-3 py-2.5 text-body transition-colors hover:text-[var(--admin-accent)]"
                >
                  <span className="inline-flex items-center gap-2.5">
                    {snapshot.contactMessagesCount > 0 ? (
                      <span className="h-2.5 w-2.5 shrink-0 rounded-pill bg-[var(--admin-accent)]" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--admin-positive)]" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span className="text-[var(--admin-text)]">
                      {snapshot.contactMessagesCount > 0
                        ? t("dashboard.attentionContacts", { count: snapshot.contactMessagesCount })
                        : t("dashboard.attentionContactsZero")}
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--admin-text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </li>
            ) : null}
          </ul>
        </section>

        {/* Card 3 — Resumo do Mês (ADMIN) ou Resumo Editorial (SUPPORT/EDITOR) */}
        <section className="jp-bento-card flex flex-col justify-between p-5">
          {isAdmin ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <h2 className="inline-flex items-center gap-2 text-body font-semibold text-[var(--admin-text)]">
                  <Wallet className="h-4 w-4 text-[var(--admin-accent)]" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t("dashboard.summaryTitle")}</span>
                </h2>
                <HelpTooltip
                  label={t("dashboard.summaryTooltipLabel")}
                  content={t("dashboard.summaryTooltipText")}
                />
              </div>

              <div className="my-4 flex flex-col gap-2">
                <p className="text-section font-semibold tracking-[-0.02em] text-[var(--admin-text)] tabular-nums">
                  {formatBrl(snapshot.revenueMonthCents, locale)}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-meta">
                  <span
                    className={`inline-flex items-center gap-1 rounded-pill px-2 py-1 font-semibold tabular-nums ${reportDeltaToneClass(revenueDelta.tone)}`}
                  >
                    <span aria-hidden="true">{reportDeltaToneArrow(revenueDelta.tone)}</span>
                    <span>{revenueDelta.label}</span>
                  </span>
                  <span className="text-[var(--admin-text-muted)] tabular-nums">
                    {t("reports.previousValue", {
                      value: formatBrl(snapshot.revenuePreviousMonthCents, locale),
                    })}
                  </span>
                </p>
                <p className="text-meta text-[var(--admin-text-muted)] tabular-nums">
                  {t("dashboard.summaryPeriod", {
                    period: formatReportDateRange(snapshot.period.from, snapshot.period.to, locale),
                  })}
                </p>
              </div>

              <p className="text-meta text-[var(--admin-text-muted)] tabular-nums">
                {t("dashboard.summaryMeta", {
                  orders: snapshot.paidOrdersMonthCount,
                  students: snapshot.activeStudentsCount,
                  posts: snapshot.publishedPostsCount,
                })}
              </p>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[var(--admin-accent)]" strokeWidth={1.75} aria-hidden="true" />
                <h2 className="text-body font-semibold text-[var(--admin-text)]">
                  {t("dashboard.editorSummaryTitle")}
                </h2>
              </div>

              <div className="my-4">
                <p className="text-section font-semibold tracking-[-0.02em] text-[var(--admin-text)] tabular-nums">
                  {snapshot.publishedPostsCount}
                </p>
              </div>

              <p className="text-meta text-[var(--admin-text-muted)] tabular-nums">
                {t("dashboard.editorSummaryMeta", {
                  posts: snapshot.publishedPostsCount,
                  resources: snapshot.freeResourcesCount,
                  media: snapshot.mediaAssetsCount,
                })}
              </p>
            </>
          )}
        </section>
      </div>

      {/* Seção inferior Bento: Módulos e Integrações (somente ADMIN) */}
      {isAdmin && modules.length > 0 ? (
        <section className="jp-bento-card flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="inline-flex items-center gap-2 text-block font-semibold text-[var(--admin-text)]">
                <Puzzle className="h-4 w-4 text-[var(--admin-accent)]" strokeWidth={1.75} aria-hidden="true" />
                <span>{t("dashboard.modulesTitle")}</span>
              </h2>
              <p className="mt-0.5 text-meta text-[var(--admin-text-muted)] tabular-nums">
                {t("dashboard.modulesActiveCount", {
                  active: activeModulesCount,
                  total: modules.length,
                })}
              </p>
            </div>

            <SegmentedControl<ModuleFilter>
              label={t("dashboard.modulesTitle")}
              value={moduleFilter}
              onChange={setModuleFilter}
              options={[
                { value: "all", label: t("dashboard.modulesFilterAll") },
                { value: "ai", label: t("dashboard.modulesFilterAi") },
                { value: "video", label: t("dashboard.modulesFilterVideo") },
                { value: "payments", label: t("dashboard.modulesFilterPayments") },
                { value: "images", label: t("dashboard.modulesFilterImages") },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {filteredModules.map((mod) => (
              <Link
                key={mod.id}
                href={`/admin/integracoes?modulo=${mod.id}`}
                className="group flex flex-col justify-between gap-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/45 p-4 transition-all hover:border-[var(--admin-accent)]/45 hover:bg-[var(--admin-surface)] hover:shadow-[var(--admin-shadow)]"
              >
                <div className="space-y-2.5">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-pill bg-[var(--admin-surface)] text-[var(--admin-accent)] shadow-xs ring-1 ring-[var(--admin-border)]">
                    <ModuleIcon id={mod.id} />
                  </span>
                  <div>
                    <p className="text-body font-semibold text-[var(--admin-text)]">{mod.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-meta leading-relaxed text-[var(--admin-text-muted)]">
                      {mod.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[var(--admin-border)]/70 pt-3 text-meta">
                  <span
                    className={`inline-flex items-center gap-2 rounded-pill px-3 py-1 font-semibold ${
                      mod.active
                        ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                        : "bg-[var(--admin-surface)] text-[var(--admin-text-muted)] ring-1 ring-[var(--admin-border)]"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-pill ${
                        mod.active ? "bg-[var(--admin-positive)]" : "bg-[var(--admin-text-muted)]"
                      }`}
                      aria-hidden="true"
                    />
                    {mod.active
                      ? t("dashboard.modulesStatusActive")
                      : t("dashboard.modulesStatusSetup")}
                  </span>
                  <ArrowRight
                    className="h-4 w-4 text-[var(--admin-text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--admin-accent)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
