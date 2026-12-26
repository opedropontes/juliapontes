"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import { validateFormOnSubmit } from "@/components/ui/form-validation";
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
}

export interface SerializedBlock {
  readonly id: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly reason: string;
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

  const [feedback, setFeedback] = useState<{
    readonly tone: "success" | "danger" | "info";
    readonly text: string;
  } | null>(null);

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  async function handleSavePolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateFormOnSubmit(event.currentTarget)) return;

    setSavingPolicy(true);
    setFeedback(null);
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
        setFeedback({
          tone: "danger",
          text: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      setPolicy(data.policy);
      setFeedback({ tone: "success", text: t("booking.policySavedSuccess") });
    } catch {
      setFeedback({ tone: "danger", text: t("errors.generic") });
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handleAddRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateFormOnSubmit(event.currentTarget)) return;
    setAddingRule(true);
    setFeedback(null);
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
        setFeedback({
          tone: "danger",
          text: translateKey(data.error?.messageKey ?? "errors.generic"),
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
      setFeedback({ tone: "success", text: t("booking.ruleAddedSuccess") });
    } catch {
      setFeedback({ tone: "danger", text: t("errors.generic") });
    } finally {
      setAddingRule(false);
    }
  }

  async function handleDeleteRule(ruleId: string) {
    setFeedback(null);
    const response = await fetch(`/api/admin/booking/rules/${ruleId}`, { method: "DELETE" });
    if (response.ok) {
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
    }
  }

  async function handleAddBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateFormOnSubmit(event.currentTarget)) return;
    setAddingBlock(true);
    setFeedback(null);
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
        setFeedback({
          tone: "danger",
          text: translateKey(data.error?.messageKey ?? "errors.generic"),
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
      setFeedback({ tone: "success", text: t("booking.blockAddedSuccess") });
    } catch {
      setFeedback({ tone: "danger", text: t("errors.generic") });
    } finally {
      setAddingBlock(false);
    }
  }

  async function handleDeleteBlock(blockId: string) {
    setFeedback(null);
    const response = await fetch(`/api/admin/booking/blocks/${blockId}`, { method: "DELETE" });
    if (response.ok) {
      setBlocks((prev) => prev.filter((b) => b.id !== blockId));
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-3 text-xs">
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

      {feedback ? (
        <div role="status" aria-live="polite">
          <EditorialCallout tone={feedback.tone}>{feedback.text}</EditorialCallout>
        </div>
      ) : null}

      {/* Resumo da fila de avisos */}
      <section className="grid grid-cols-3 gap-4">
        <div className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
          <p className="text-xs text-[var(--color-secondary)]">
            {t("booking.notificationsTitle")} · {t("booking.statPending")}
          </p>
          <p className="mt-1 text-2xl font-semibold text-[var(--color-warning-text)] tabular-nums">
            {outboxSummary.pending}
          </p>
        </div>
        <div className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
          <p className="text-xs text-[var(--color-secondary)]">
            {t("booking.notificationsTitle")} · {t("booking.statCompleted")}
          </p>
          <p className="mt-1 text-2xl font-semibold text-[var(--color-success-text)] tabular-nums">
            {outboxSummary.completed}
          </p>
        </div>
        <div className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
          <p className="text-xs text-[var(--color-secondary)]">
            {t("booking.notificationsTitle")} · {t("booking.statErrors")}
          </p>
          <p className="mt-1 text-2xl font-semibold text-[var(--color-danger-text)] tabular-nums">
            {outboxSummary.deadLetter}
          </p>
        </div>
      </section>

      {/* Política */}
      <section className="rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
        <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
          {t("booking.policyTitle")}
        </h2>
        <form
          noValidate
          onSubmit={handleSavePolicy}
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
            <label htmlFor="policy-reschedule" className="text-xs font-semibold text-[var(--color-secondary)]">
              {t("booking.rescheduleMinHoursLabel")}
            </label>
            <input
              id="policy-reschedule"
              type="number"
              min={1}
              max={168}
              required
              value={rescheduleMinHours}
              onChange={(e) => setRescheduleMinHours(e.target.value)}
              className="jp-input tabular-nums"
            />
            <FieldError message="Informe um número entre 1 e 168." />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="policy-lead" className="text-xs font-semibold text-[var(--color-secondary)]">
              {t("booking.minLeadHoursLabel")}
            </label>
            <input
              id="policy-lead"
              type="number"
              min={1}
              max={72}
              required
              value={minLeadHours}
              onChange={(e) => setMinLeadHours(e.target.value)}
              className="jp-input tabular-nums"
            />
            <FieldError message="Informe um número entre 1 e 72." />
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

          <div className="md:col-span-2">
            <Button type="submit" disabled={savingPolicy}>
              {t("booking.savePolicyCta")}
            </Button>
            <span className="ml-3 text-xs text-[var(--color-secondary)]">
              {policy.defaultMeetingProvider === "GOOGLE_MEET" ? "Google Meet" : "Zoom"} ·{" "}
              {policy.rescheduleMinHours}h
            </span>
          </div>
        </form>
      </section>

      {/* Grade semanal */}
      <section className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
        <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
          {t("booking.rulesTitle")}
        </h2>

        <form
          noValidate
          onSubmit={handleAddRule}
          className="grid grid-cols-2 items-end gap-3 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4 md:grid-cols-6"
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
              type="number"
              min={30}
              max={120}
              required
              value={newDuration}
              onChange={(e) => setNewDuration(e.target.value)}
              className="jp-input tabular-nums"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="rule-buffer" className="text-xs font-medium text-[var(--color-primary)]">
              {t("booking.bufferLabel")}
            </label>
            <input
              id="rule-buffer"
              type="number"
              min={0}
              max={60}
              required
              value={newBuffer}
              onChange={(e) => setNewBuffer(e.target.value)}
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
            <Button type="submit" disabled={addingRule}>
              {t("booking.addRuleCta")}
            </Button>
          </div>
        </form>

        <ul className="divide-y divide-[var(--color-hairline)] rounded-[var(--radius-sm)] border border-[var(--color-hairline)]">
          {rules.map((rule) => (
            <li key={rule.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm">
              <span className="tabular-nums">
                <strong>{t(`booking.weekdays.${rule.weekday}` as never)}</strong> ·{" "}
                {rule.startTimeLocal} – {rule.endTimeLocal} ({rule.timezone}) ·{" "}
                {rule.slotDurationMinutes} min (+{rule.bufferMinutes} min)
              </span>
              <Button
                type="button"
                variant="quiet"
                size="sm"
                className="text-[var(--color-danger-text)]"
                onClick={() => void handleDeleteRule(rule.id)}
              >
                {t("booking.removeCta")}
              </Button>
            </li>
          ))}
        </ul>
      </section>

      {/* Bloqueios manuais */}
      <section className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
        <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
          {t("booking.blocksTitle")}
        </h2>

        <form
          noValidate
          onSubmit={handleAddBlock}
          className="grid grid-cols-1 items-end gap-3 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4 md:grid-cols-4"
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
          <Button type="submit" disabled={addingBlock}>
            {t("booking.addBlockCta")}
          </Button>
        </form>

        {blocks.length > 0 ? (
          <ul className="divide-y divide-[var(--color-hairline)] rounded-[var(--radius-sm)] border border-[var(--color-hairline)]">
            {blocks.map((block) => (
              <li key={block.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm">
                <span>
                  <strong>{block.reason}</strong> ·{" "}
                  {formatBookingDateTime(
                    new Date(block.startsAt),
                    new Date(block.endsAt),
                    "America/Sao_Paulo",
                    locale,
                  ).fullLabel}
                </span>
                <Button
                  type="button"
                  variant="quiet"
                  size="sm"
                  className="text-[var(--color-danger-text)]"
                  onClick={() => void handleDeleteBlock(block.id)}
                >
                  {t("booking.removeCta")}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {/* Reservas registradas */}
      <section className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
        <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
          {t("booking.bookingsListTitle")}
        </h2>
        {initialBookings.length === 0 ? (
          <p className="text-sm text-[var(--color-secondary)]">{t("booking.noAdminBookings")}</p>
        ) : (
          <div className="overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--color-hairline)]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--color-hairline)] bg-[var(--color-subtle)] text-[var(--color-secondary)]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Aluno</th>
                  <th className="px-3 py-2 font-semibold">{t("booking.disciplineLabel")}</th>
                  <th className="px-3 py-2 font-semibold">Horário (SP)</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)]">
                {initialBookings.map((item) => (
                  <tr key={item.id}>
                    <td className="px-3 py-2 font-medium text-[var(--color-primary)]">
                      {item.studentName}
                    </td>
                    <td className="px-3 py-2 text-[var(--color-secondary)]">
                      {item.discipline === "PORTUGUESE"
                        ? t("catalog.disciplinePortuguese")
                        : t("catalog.disciplineItalian")}
                    </td>
                    <td className="px-3 py-2 text-[var(--color-secondary)] tabular-nums">
                      {formatBookingDateTime(
                        new Date(item.startsAt),
                        new Date(item.endsAt),
                        "America/Sao_Paulo",
                        locale,
                      ).fullLabel}
                    </td>
                    <td className="px-3 py-2 text-[var(--color-primary)]">{item.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
