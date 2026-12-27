"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useBookingPolicyForm } from "@/components/admin/booking/useBookingPolicyForm";
import { SegmentedControl, useAdminToast } from "@/components/admin/ui";
import { useFieldValidation } from "@/components/ui/use-field-validation";
import type { BookingPolicySettings, OutboxQueueSummary } from "@/domain/booking/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { ScheduleBlocksPanel } from "./schedule/ScheduleBlocksPanel";
import { ScheduleBookingsPanel } from "./schedule/ScheduleBookingsPanel";
import { SchedulePolicyPanel } from "./schedule/SchedulePolicyPanel";
import { ScheduleRulesPanel } from "./schedule/ScheduleRulesPanel";
import type { SerializedAdminBooking, SerializedBlock, SerializedRule } from "./schedule/types";

export type { SerializedAdminBooking, SerializedBlock, SerializedRule };

export interface AdminScheduleClientProps {
  readonly locale: SupportedLocale;
  readonly initialPolicy: BookingPolicySettings;
  readonly initialRules: readonly SerializedRule[];
  readonly initialBlocks: readonly SerializedBlock[];
  readonly initialBookings: readonly SerializedAdminBooking[];
  readonly outboxSummary: OutboxQueueSummary;
  readonly googleCalendarConfigured: boolean;
  readonly zoomConfigured: boolean;
}

type ScheduleTab = "bookings" | "rules" | "blocks" | "policy";

/**
 * Painel de Agenda (`/admin/agenda`): orquestrador das abas Reservas, Grade semanal,
 * Bloqueios e Política e avisos (DT-07).
 *
 * Mantém no nível superior as regras/bloqueios (compartilhados entre as abas e a lixeira), os
 * estados de lixeira/restauração e o controlador de política de agenda (`useBookingPolicyForm`);
 * cada aba é renderizada pelo seu painel em `src/components/admin/schedule/`.
 *
 * @param props Dados iniciais carregados pelo Server Component.
 * @returns KPIs de conexões/fila + seletor de abas + painel da aba ativa.
 * @throws Nunca lança.
 * @example
 * <AdminScheduleClient locale={locale} initialPolicy={p} initialRules={r} initialBlocks={b}
 *   initialBookings={bk} outboxSummary={o} googleCalendarConfigured zoomConfigured />
 */
export function AdminScheduleClient({
  locale,
  initialPolicy,
  initialRules,
  initialBlocks,
  initialBookings,
  outboxSummary,
  googleCalendarConfigured,
  zoomConfigured,
}: AdminScheduleClientProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();

  const [tab, setTab] = useState<ScheduleTab>("bookings");
  const validation = useFieldValidation();
  const bookingPolicy = useBookingPolicyForm({
    initialPolicy,
    validate: validation.validateSubmit,
  });

  const [rules, setRules] = useState<readonly SerializedRule[]>(initialRules);
  const [blocks, setBlocks] = useState<readonly SerializedBlock[]>(initialBlocks);
  const [showTrashRules, setShowTrashRules] = useState(false);
  const [loadingTrashRules, setLoadingTrashRules] = useState(false);
  const [showTrashBlocks, setShowTrashBlocks] = useState(false);
  const [loadingTrashBlocks, setLoadingTrashBlocks] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  async function refreshSchedule(includeDeleted: boolean) {
    const res = await fetch(
      includeDeleted
        ? "/api/admin/booking/schedule?includeDeleted=1"
        : "/api/admin/booking/schedule",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as {
        readonly rules?: readonly SerializedRule[];
        readonly blocks?: readonly SerializedBlock[];
      };
      if (data.rules) setRules(data.rules);
      if (data.blocks) setBlocks(data.blocks);
    }
  }

  async function handleToggleRulesTrash() {
    const next = !showTrashRules;
    setLoadingTrashRules(true);
    try {
      await refreshSchedule(next || showTrashBlocks);
      setShowTrashRules(next);
    } finally {
      setLoadingTrashRules(false);
    }
  }

  async function handleToggleBlocksTrash() {
    const next = !showTrashBlocks;
    setLoadingTrashBlocks(true);
    try {
      await refreshSchedule(next || showTrashRules);
      setShowTrashBlocks(next);
    } finally {
      setLoadingTrashBlocks(false);
    }
  }

  async function handleRestoreScheduleItem(
    entityType: "AVAILABILITY_RULE" | "AVAILABILITY_BLOCK",
    id: string,
  ) {
    setRestoringId(id);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType, id }),
      });
      if (res.ok) {
        await refreshSchedule(showTrashRules || showTrashBlocks);
        pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Status das conexões + KPIs unificados da fila de avisos */}
      <div className="flex flex-wrap items-center gap-2 text-meta">
        <span
          className={`rounded-pill px-3 py-1 font-semibold ${
            googleCalendarConfigured
              ? "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
              : "bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]"
          }`}
        >
          {googleCalendarConfigured ? t("booking.calendarConnected") : t("booking.calendarDemo")}
        </span>
        <span
          className={`rounded-pill px-3 py-1 font-semibold ${
            zoomConfigured
              ? "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
              : "bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]"
          }`}
        >
          {zoomConfigured ? t("booking.zoomConnected") : t("booking.zoomDemo")}
        </span>
      </div>

      <section className="jp-bento-card grid grid-cols-1 overflow-hidden sm:grid-cols-3 sm:divide-x sm:divide-[var(--admin-border)]">
        <div className="p-4">
          <p className="text-meta font-semibold uppercase tracking-[0.07em] text-[var(--admin-text-muted)]">
            {t("booking.notificationsTitle")} · {t("booking.statPending")}
          </p>
          <p className="mt-1 text-section font-semibold tracking-[-0.02em] text-[var(--color-warning-text)] tabular-nums">
            {outboxSummary.pending}
          </p>
        </div>
        <div className="border-t border-[var(--admin-border)] p-4 sm:border-t-0">
          <p className="text-meta font-semibold uppercase tracking-[0.07em] text-[var(--admin-text-muted)]">
            {t("booking.notificationsTitle")} · {t("booking.statCompleted")}
          </p>
          <p className="mt-1 text-section font-semibold tracking-[-0.02em] text-[var(--admin-positive)] tabular-nums">
            {outboxSummary.completed}
          </p>
        </div>
        <div className="border-t border-[var(--admin-border)] p-4 sm:border-t-0">
          <p className="text-meta font-semibold uppercase tracking-[0.07em] text-[var(--admin-text-muted)]">
            {t("booking.notificationsTitle")} · {t("booking.statErrors")}
          </p>
          <p className="mt-1 text-section font-semibold tracking-[-0.02em] text-[var(--admin-alert)] tabular-nums">
            {outboxSummary.deadLetter}
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<ScheduleTab>
          label={t("booking.adminTitle")}
          value={tab}
          onChange={setTab}
          options={[
            {
              value: "bookings",
              label: t("adminStudio.scheduleTabBookings"),
              badge: initialBookings.length,
            },
            {
              value: "rules",
              label: t("adminStudio.scheduleTabRules"),
              badge: rules.length,
            },
            {
              value: "blocks",
              label: t("adminStudio.scheduleTabBlocks"),
              badge: blocks.length,
            },
            {
              value: "policy",
              label: t("adminStudio.scheduleTabPolicy"),
            },
          ]}
        />
      </div>

      {/* RESERVAS */}
      {tab === "bookings" ? <ScheduleBookingsPanel locale={locale} bookings={initialBookings} /> : null}

      {/* GRADE SEMANAL */}
      {tab === "rules" ? (
        <ScheduleRulesPanel
          rules={rules}
          setRules={setRules}
          showTrashRules={showTrashRules}
          loadingTrashRules={loadingTrashRules}
          onToggleTrash={() => void handleToggleRulesTrash()}
          restoringId={restoringId}
          onRestore={(entityType, id) => void handleRestoreScheduleItem(entityType, id)}
        />
      ) : null}

      {/* BLOQUEIOS */}
      {tab === "blocks" ? (
        <ScheduleBlocksPanel
          locale={locale}
          blocks={blocks}
          setBlocks={setBlocks}
          showTrashBlocks={showTrashBlocks}
          loadingTrashBlocks={loadingTrashBlocks}
          onToggleTrash={() => void handleToggleBlocksTrash()}
          restoringId={restoringId}
          onRestore={(entityType, id) => void handleRestoreScheduleItem(entityType, id)}
        />
      ) : null}

      {/* POLÍTICA E AVISOS */}
      {tab === "policy" ? (
        <SchedulePolicyPanel
          policyForm={bookingPolicy}
          validation={validation}
          handleSavePolicy={bookingPolicy.savePolicy}
        />
      ) : null}
    </div>
  );
}
