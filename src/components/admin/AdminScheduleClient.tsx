"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState, type FormEvent } from "react";
import {
  AdminListToolbar,
  AdminPagination,
  AdminRestoreButton,
  AdminTrashToggle,
  ConfirmInlineAction,
  EmptyStateCard,
  handleIntegerKeyDown,
  HelpTooltip,
  sanitizeIntegerInput,
  SegmentedControl,
  useAdminToast,
} from "@/components/admin/ui";
import { Calendar } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { validateFormOnSubmit } from "@/components/ui/form-validation";
import { useFieldValidation } from "@/components/ui/use-field-validation";
import { COMMON_TIMEZONES, formatBookingDateTime } from "@/domain/booking/timezone";
import type {
  AvailabilityBlockRecord,
  AvailabilityRuleRecord,
  BookingPolicySettings,
  OutboxQueueSummary,
} from "@/domain/booking/types";
import type { SupportedLocale } from "@/domain/identity/types";

export interface SerializedAdminBooking {
  readonly id: string;
  readonly studentName: string;
  readonly studentEmail: string;
  readonly discipline: "ITALIAN" | "PORTUGUESE";
  readonly startsAt: string;
  readonly endsAt: string;
  readonly status: string;
  readonly meetingProvider: "ZOOM" | "GOOGLE_MEET";
  readonly meetingJoinUrl: string | null;
}

export interface SerializedRule {
  readonly id: string;
  readonly weekday: number;
  readonly startTimeLocal: string;
  readonly endTimeLocal: string;
  readonly timezone: string;
  readonly slotDurationMinutes: number;
  readonly bufferMinutes: number;
  readonly deletedAt?: string | null;
}

export interface SerializedBlock {
  readonly id: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly reason: string;
  readonly deletedAt?: string | null;
}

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
  const [policy, setPolicy] = useState<BookingPolicySettings>(initialPolicy);
  const [defaultMeetingProvider, setDefaultMeetingProvider] = useState<"ZOOM" | "GOOGLE_MEET">(
    initialPolicy.defaultMeetingProvider,
  );
  const [rescheduleMinHours, setRescheduleMinHours] = useState(
    String(initialPolicy.rescheduleMinHours),
  );
  const [minLeadHours, setMinLeadHours] = useState(String(initialPolicy.minLeadHours));
  const [fallbackMeetingUrl, setFallbackMeetingUrl] = useState(
    initialPolicy.fallbackMeetingUrl ?? "",
  );
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [rules, setRules] = useState<readonly SerializedRule[]>(initialRules);
  const [newWeekday, setNewWeekday] = useState("1");
  const [newStartTime, setNewStartTime] = useState("09:00");
  const [newEndTime, setNewEndTime] = useState("12:00");
  const [newRuleTz, setNewRuleTz] = useState("America/Sao_Paulo");
  const [newDuration, setNewDuration] = useState("60");
  const [newBuffer, setNewBuffer] = useState("15");
  const [addingRule, setAddingRule] = useState(false);

  const [blocks, setBlocks] = useState<readonly SerializedBlock[]>(initialBlocks);
  const [blockStart, setBlockStart] = useState("");
  const [blockEnd, setBlockEnd] = useState("");
  const [blockReason, setBlockReason] = useState("");
  const [addingBlock, setAddingBlock] = useState(false);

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

  const visibleRules = useMemo(
    () => rules.filter((r) => (showTrashRules ? Boolean(r.deletedAt) : !r.deletedAt)),
    [rules, showTrashRules],
  );
  const visibleBlocks = useMemo(
    () => blocks.filter((b) => (showTrashBlocks ? Boolean(b.deletedAt) : !b.deletedAt)),
    [blocks, showTrashBlocks],
  );

  const [bookingSearch, setBookingSearch] = useState("");
  const [bookingStatusFilter, setBookingStatusFilter] = useState("");
  const [bookingPage, setBookingPage] = useState(1);
  const [bookingPageSize, setBookingPageSize] = useState(10);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return initialBookings.filter((b) => {
      if (bookingStatusFilter && b.status !== bookingStatusFilter) return false;
      if (q && !`${b.studentName} ${b.studentEmail}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [initialBookings, bookingSearch, bookingStatusFilter]);

  const pagedBookings = useMemo(() => {
    const safe = Math.min(bookingPage, Math.max(1, Math.ceil(filteredBookings.length / bookingPageSize)));
    return filteredBookings.slice((safe - 1) * bookingPageSize, safe * bookingPageSize);
  }, [filteredBookings, bookingPage, bookingPageSize]);

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  async function handleSavePolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validateSubmit(event.currentTarget)) return;

    setSavingPolicy(true);
    try {
      const response = await fetch("/api/admin/booking/policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultMeetingProvider,
          rescheduleMinHours: Number.parseInt(rescheduleMinHours, 10),
          minLeadHours: Number.parseInt(minLeadHours, 10),
          ...(fallbackMeetingUrl.trim() ? { fallbackMeetingUrl: fallbackMeetingUrl.trim() } : {}),
        }),
      });
      const data = (await response.json()) as {
        readonly policy?: BookingPolicySettings;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok || !data.policy) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      setPolicy(data.policy);
      pushToast({ tone: "success", title: t("booking.policySavedSuccess") });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handleAddRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateFormOnSubmit(event.currentTarget)) return;
    setAddingRule(true);
    try {
      const response = await fetch("/api/admin/booking/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekday: Number.parseInt(newWeekday, 10),
          startTimeLocal: newStartTime,
          endTimeLocal: newEndTime,
          timezone: newRuleTz,
          slotDurationMinutes: Number.parseInt(newDuration, 10),
          bufferMinutes: Number.parseInt(newBuffer, 10),
        }),
      });
      const data = (await response.json()) as {
        readonly rule?: AvailabilityRuleRecord;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok || !data.rule) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      setRules((prev) => [
        ...prev,
        {
          id: data.rule!.id,
          weekday: data.rule!.weekday,
          startTimeLocal: data.rule!.startTimeLocal,
          endTimeLocal: data.rule!.endTimeLocal,
          timezone: data.rule!.timezone,
          slotDurationMinutes: data.rule!.slotDurationMinutes,
          bufferMinutes: data.rule!.bufferMinutes,
        },
      ]);
      pushToast({ tone: "success", title: t("booking.ruleAddedSuccess") });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
    } finally {
      setAddingRule(false);
    }
  }

  async function handleDeleteRule(ruleId: string) {
    const response = await fetch(`/api/admin/booking/rules/${ruleId}`, { method: "DELETE" });
    if (response.ok) {
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } else {
      pushToast({ tone: "error", title: t("errors.generic") });
    }
  }

  async function handleAddBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateFormOnSubmit(event.currentTarget)) return;
    setAddingBlock(true);
    try {
      const response = await fetch("/api/admin/booking/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startsAt: new Date(blockStart).toISOString(),
          endsAt: new Date(blockEnd).toISOString(),
          reason: blockReason.trim(),
        }),
      });
      const data = (await response.json()) as {
        readonly block?: AvailabilityBlockRecord;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok || !data.block) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      setBlocks((prev) => [
        ...prev,
        {
          id: data.block!.id,
          startsAt:
            data.block!.startsAt instanceof Date
              ? data.block!.startsAt.toISOString()
              : String(data.block!.startsAt),
          endsAt:
            data.block!.endsAt instanceof Date
              ? data.block!.endsAt.toISOString()
              : String(data.block!.endsAt),
          reason: data.block!.reason,
        },
      ]);
      setBlockStart("");
      setBlockEnd("");
      setBlockReason("");
      pushToast({ tone: "success", title: t("booking.blockAddedSuccess") });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
    } finally {
      setAddingBlock(false);
    }
  }

  async function handleDeleteBlock(blockId: string) {
    const response = await fetch(`/api/admin/booking/blocks/${blockId}`, { method: "DELETE" });
    if (response.ok) {
      setBlocks((prev) => prev.filter((b) => b.id !== blockId));
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } else {
      pushToast({ tone: "error", title: t("errors.generic") });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Status das conexões + KPIs unificados da fila de avisos */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span
          className={`rounded-full px-3 py-1 font-semibold ${
            googleCalendarConfigured
              ? "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
              : "bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]"
          }`}
        >
          {googleCalendarConfigured ? t("booking.calendarConnected") : t("booking.calendarDemo")}
        </span>
        <span
          className={`rounded-full px-3 py-1 font-semibold ${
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
          <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--admin-text-muted)]">
            {t("booking.notificationsTitle")} · {t("booking.statPending")}
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-[var(--color-warning-text)] tabular-nums">
            {outboxSummary.pending}
          </p>
        </div>
        <div className="border-t border-[var(--admin-border)] p-4 sm:border-t-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--admin-text-muted)]">
            {t("booking.notificationsTitle")} · {t("booking.statCompleted")}
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-[var(--admin-positive)] tabular-nums">
            {outboxSummary.completed}
          </p>
        </div>
        <div className="border-t border-[var(--admin-border)] p-4 sm:border-t-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--admin-text-muted)]">
            {t("booking.notificationsTitle")} · {t("booking.statErrors")}
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-[var(--admin-alert)] tabular-nums">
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
      {tab === "bookings" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={bookingSearch}
            onSearchChange={(val) => {
              setBookingSearch(val);
              setBookingPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredBookings.length}
            filters={
              <select
                aria-label="Status"
                title="Status"
                value={bookingStatusFilter}
                onChange={(e) => {
                  setBookingStatusFilter(e.target.value);
                  setBookingPage(1);
                }}
                className="jp-input jp-toolbar-select"
              >
                <option value="">{t("adminStudio.filterAll")}</option>
                <option value="CONFIRMED">{t("adminStudio.enums.bookingStatus.CONFIRMED")}</option>
                <option value="COMPLETED">{t("adminStudio.enums.bookingStatus.COMPLETED")}</option>
                <option value="CANCELLED">{t("adminStudio.enums.bookingStatus.CANCELLED")}</option>
                <option value="NO_SHOW">{t("adminStudio.enums.bookingStatus.NO_SHOW")}</option>
              </select>
            }
          />
          {filteredBookings.length === 0 ? (
            <EmptyStateCard
              icon={<Calendar className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("booking.noAdminBookings")}
              description={t("adminStudio.dashboard.scheduleEmptyBody")}
            />
          ) : (
            <>
              <div tabIndex={0} role="region" aria-label={t("booking.bookingsListTitle")} className="jp-table-wrap rounded-none border-0">
                <table className="text-left text-xs">
                  <thead className="text-[var(--color-secondary)]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Aluno</th>
                      <th className="px-4 py-2.5 font-semibold">{t("booking.disciplineLabel")}</th>
                      <th className="px-4 py-2.5 font-semibold">Horário (SP)</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {pagedBookings.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-3 font-medium text-[var(--color-primary)]">
                          {item.studentName}
                        </td>
                        <td className="px-4 py-3 text-[var(--color-secondary)]">
                          {item.discipline === "PORTUGUESE"
                            ? t("catalog.disciplinePortuguese")
                            : t("catalog.disciplineItalian")}
                        </td>
                        <td className="px-4 py-3 text-[var(--color-secondary)] tabular-nums">
                          {formatBookingDateTime(
                            new Date(item.startsAt),
                            new Date(item.endsAt),
                            "America/Sao_Paulo",
                            locale,
                          ).fullLabel}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              item.status === "CONFIRMED" || item.status === "COMPLETED"
                                ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                                : item.status === "CANCELLED" || item.status === "NO_SHOW"
                                  ? "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
                                  : "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
                            }`}
                          >
                            {item.status === "CONFIRMED"
                              ? t("adminStudio.enums.bookingStatus.CONFIRMED")
                              : item.status === "COMPLETED"
                                ? t("adminStudio.enums.bookingStatus.COMPLETED")
                                : item.status === "CANCELLED"
                                  ? t("adminStudio.enums.bookingStatus.CANCELLED")
                                  : item.status === "NO_SHOW"
                                    ? t("adminStudio.enums.bookingStatus.NO_SHOW")
                                    : item.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <AdminPagination
                totalItems={filteredBookings.length}
                page={bookingPage}
                pageSize={bookingPageSize}
                onPageChange={setBookingPage}
                onPageSizeChange={setBookingPageSize}
              />
            </>
          )}
        </section>
      ) : null}

      {/* GRADE SEMANAL */}
      {tab === "rules" ? (
        <section className="jp-bento-card overflow-hidden">
          <div className="flex items-center justify-end border-b border-[var(--admin-border)] px-5 py-3">
            <AdminTrashToggle
              showingTrash={showTrashRules}
              loading={loadingTrashRules}
              onToggle={() => void handleToggleRulesTrash()}
            />
          </div>

          {!showTrashRules ? (
            <form
              noValidate
              onSubmit={(e) => void handleAddRule(e)}
              className="grid grid-cols-2 items-end gap-3 border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-5 md:grid-cols-6"
            >
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-weekday" className="text-xs font-medium text-[var(--color-primary)]">
                  {t("booking.weekdayLabel")}
                </label>
                <select
                  id="rule-weekday"
                  value={newWeekday}
                  onChange={(e) => setNewWeekday(e.target.value)}
                  className="jp-input"
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                    <option key={d} value={d}>
                      {t(`booking.weekdays.${d}` as never)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-start" className="text-xs font-medium text-[var(--color-primary)]">
                  {t("booking.startTimeLabel")}
                </label>
                <input
                  id="rule-start"
                  type="time"
                  required
                  value={newStartTime}
                  onChange={(e) => setNewStartTime(e.target.value)}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-end" className="text-xs font-medium text-[var(--color-primary)]">
                  {t("booking.endTimeLabel")}
                </label>
                <input
                  id="rule-end"
                  type="time"
                  required
                  value={newEndTime}
                  onChange={(e) => setNewEndTime(e.target.value)}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-duration" className="text-xs font-medium text-[var(--color-primary)]">
                  {t("booking.durationLabel")}
                </label>
                <input
                  id="rule-duration"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  required
                  value={newDuration}
                  onKeyDown={handleIntegerKeyDown}
                  onChange={(e) => setNewDuration(sanitizeIntegerInput(e.target.value))}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-buffer" className="text-xs font-medium text-[var(--color-primary)]">
                  {t("booking.bufferLabel")}
                </label>
                <input
                  id="rule-buffer"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  required
                  value={newBuffer}
                  onKeyDown={handleIntegerKeyDown}
                  onChange={(e) => setNewBuffer(sanitizeIntegerInput(e.target.value))}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-tz" className="text-xs font-medium text-[var(--color-primary)]">
                  {t("booking.timezoneLabel")}
                </label>
                <select
                  id="rule-tz"
                  value={newRuleTz}
                  onChange={(e) => setNewRuleTz(e.target.value)}
                  className="jp-input"
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 md:col-span-6">
                <Button type="submit" disabled={addingRule} className="min-h-[44px]">
                  {t("booking.addRuleCta")}
                </Button>
              </div>
            </form>
          ) : null}

          {visibleRules.length === 0 ? (
            <EmptyStateCard
              icon={<Calendar className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={
                showTrashRules
                  ? t("adminStudio.trash.emptyTrashTitle")
                  : t("booking.noAdminBookings")
              }
              description={
                showTrashRules
                  ? t("adminStudio.trash.emptyTrashBody")
                  : t("adminStudio.dashboard.scheduleEmptyBody")
              }
            />
          ) : (
            <ul className="divide-y divide-[var(--color-hairline)]">
              {visibleRules.map((rule) => (
                <li
                  key={rule.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm"
                >
                  <span className="tabular-nums">
                    <strong>{t(`booking.weekdays.${rule.weekday}` as never)}</strong> ·{" "}
                    {rule.startTimeLocal} – {rule.endTimeLocal} ({rule.timezone}) ·{" "}
                    {rule.slotDurationMinutes} min (+{rule.bufferMinutes} min)
                  </span>
                  {rule.deletedAt ? (
                    <AdminRestoreButton
                      itemLabel={`${t(`booking.weekdays.${rule.weekday}` as never)} ${rule.startTimeLocal}`}
                      loading={restoringId === rule.id}
                      onRestore={() => void handleRestoreScheduleItem("AVAILABILITY_RULE", rule.id)}
                    />
                  ) : (
                    <ConfirmInlineAction
                      triggerLabel={t("booking.removeCta")}
                      triggerSrSuffix={`${t(`booking.weekdays.${rule.weekday}` as never)} ${rule.startTimeLocal}`}
                      confirmMessage={t("adminStudio.confirmRemoveRuleMessage")}
                      confirmLabel={t("adminStudio.confirmDeleteCta")}
                      cancelLabel={t("adminStudio.cancelCta")}
                      onConfirm={() => handleDeleteRule(rule.id)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {/* BLOQUEIOS */}
      {tab === "blocks" ? (
        <section className="jp-bento-card overflow-hidden">
          <div className="flex items-center justify-end border-b border-[var(--admin-border)] px-5 py-3">
            <AdminTrashToggle
              showingTrash={showTrashBlocks}
              loading={loadingTrashBlocks}
              onToggle={() => void handleToggleBlocksTrash()}
            />
          </div>

          {!showTrashBlocks ? (
            <form
              noValidate
              onSubmit={(e) => void handleAddBlock(e)}
              className="grid grid-cols-1 items-end gap-3 border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-5 md:grid-cols-4"
            >
              <div className="flex flex-col gap-1">
                <label htmlFor="block-start" className="text-xs font-medium text-[var(--color-primary)]">
                  {t("booking.blockStartLabel")}
                </label>
                <input
                  id="block-start"
                  type="datetime-local"
                  required
                  value={blockStart}
                  onChange={(e) => setBlockStart(e.target.value)}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="block-end" className="text-xs font-medium text-[var(--color-primary)]">
                  {t("booking.blockEndLabel")}
                </label>
                <input
                  id="block-end"
                  type="datetime-local"
                  required
                  value={blockEnd}
                  onChange={(e) => setBlockEnd(e.target.value)}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="block-reason" className="text-xs font-medium text-[var(--color-primary)]">
                  {t("booking.blockReasonLabel")}
                </label>
                <input
                  id="block-reason"
                  type="text"
                  required
                  minLength={3}
                  maxLength={200}
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  className="jp-input"
                />
              </div>
              <Button type="submit" disabled={addingBlock} className="min-h-[44px]">
                {t("booking.addBlockCta")}
              </Button>
            </form>
          ) : null}

          {visibleBlocks.length === 0 ? (
            <EmptyStateCard
              icon={<Calendar className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={
                showTrashBlocks
                  ? t("adminStudio.trash.emptyTrashTitle")
                  : t("booking.noAdminBookings")
              }
              description={
                showTrashBlocks
                  ? t("adminStudio.trash.emptyTrashBody")
                  : t("adminStudio.dashboard.scheduleEmptyBody")
              }
            />
          ) : (
            <ul className="divide-y divide-[var(--color-hairline)]">
              {visibleBlocks.map((block) => (
                <li
                  key={block.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm"
                >
                  <span>
                    <strong>{block.reason}</strong> ·{" "}
                    {formatBookingDateTime(
                      new Date(block.startsAt),
                      new Date(block.endsAt),
                      "America/Sao_Paulo",
                      locale,
                    ).fullLabel}
                  </span>
                  {block.deletedAt ? (
                    <AdminRestoreButton
                      itemLabel={block.reason}
                      loading={restoringId === block.id}
                      onRestore={() => void handleRestoreScheduleItem("AVAILABILITY_BLOCK", block.id)}
                    />
                  ) : (
                    <ConfirmInlineAction
                      triggerLabel={t("booking.removeCta")}
                      triggerSrSuffix={block.reason}
                      confirmMessage={t("adminStudio.confirmRemoveBlockMessage")}
                      confirmLabel={t("adminStudio.confirmDeleteCta")}
                      cancelLabel={t("adminStudio.cancelCta")}
                      onConfirm={() => handleDeleteBlock(block.id)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {/* POLÍTICA E AVISOS */}
      {tab === "policy" ? (
        <section className="jp-bento-card overflow-hidden p-5 sm:p-6">
          <h2 className="text-base font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
            {t("booking.policyTitle")}
          </h2>
          <form
            {...validation.formProps}
            noValidate
            onSubmit={(e) => void handleSavePolicy(e)}
            className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2"
          >
            <div className="flex flex-col gap-1">
              <label htmlFor="policy-provider" className="text-xs font-semibold text-[var(--color-secondary)]">
                {t("booking.defaultProviderLabel")}
              </label>
              <select
                id="policy-provider"
                value={defaultMeetingProvider}
                onChange={(e) => setDefaultMeetingProvider(e.target.value as "ZOOM" | "GOOGLE_MEET")}
                className="jp-input"
              >
                <option value="ZOOM">Zoom</option>
                <option value="GOOGLE_MEET">Google Meet</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <label htmlFor="policy-reschedule" className="text-xs font-semibold text-[var(--admin-text-muted)]">
                  {t("booking.rescheduleMinHoursLabel")}
                </label>
                <HelpTooltip
                  label={t("booking.rescheduleMinHoursLabel")}
                  content={t("adminStudio.tooltips.rescheduleMinHours")}
                />
              </div>
              <input
                id="policy-reschedule"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                aria-invalid={validation.ariaInvalid("policy-reschedule")}
                aria-describedby={validation.describedBy(
                  "policy-reschedule",
                  "policy-reschedule-error",
                )}
                value={rescheduleMinHours}
                onKeyDown={handleIntegerKeyDown}
                onChange={(e) => setRescheduleMinHours(sanitizeIntegerInput(e.target.value))}
                className="jp-input tabular-nums"
              />
              <FieldError
                id="policy-reschedule-error"
                message="Informe um número entre 1 e 168."
              />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <label htmlFor="policy-lead" className="text-xs font-semibold text-[var(--admin-text-muted)]">
                  {t("booking.minLeadHoursLabel")}
                </label>
                <HelpTooltip
                  label={t("booking.minLeadHoursLabel")}
                  content={t("adminStudio.tooltips.minLeadHours")}
                />
              </div>
              <input
                id="policy-lead"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                aria-invalid={validation.ariaInvalid("policy-lead")}
                aria-describedby={validation.describedBy("policy-lead", "policy-lead-error")}
                value={minLeadHours}
                onKeyDown={handleIntegerKeyDown}
                onChange={(e) => setMinLeadHours(sanitizeIntegerInput(e.target.value))}
                className="jp-input tabular-nums"
              />
              <FieldError id="policy-lead-error" message="Informe um número entre 1 e 72." />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="policy-fallback" className="text-xs font-semibold text-[var(--color-secondary)]">
                {t("booking.fallbackUrlLabel")}
              </label>
              <input
                id="policy-fallback"
                type="url"
                placeholder="https://zoom.us/j/..."
                value={fallbackMeetingUrl}
                onChange={(e) => setFallbackMeetingUrl(e.target.value)}
                className="jp-input"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 md:col-span-2">
              <Button type="submit" disabled={savingPolicy} className="min-h-[44px]">
                {t("booking.savePolicyCta")}
              </Button>
              <span className="text-xs text-[var(--color-secondary)]">
                {policy.defaultMeetingProvider === "GOOGLE_MEET" ? "Google Meet" : "Zoom"} ·{" "}
                {policy.rescheduleMinHours}h
              </span>
            </div>
          </form>
        </section>
      ) : null}
    </div>
  );
}
