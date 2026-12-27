"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import {
  COMMON_TIMEZONES,
  formatBookingDateTime,
  formatCalendarDayHeader,
  isValidIanaTimeZone,
} from "@/domain/booking/timezone";
import type {
  AvailableSlot,
  BookingDiscipline,
  BookingPolicySettings,
  BookingStatus,
  PrivateLessonBookingRecord,
} from "@/domain/booking/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { Link } from "@/i18n/navigation";

export interface SerializedBookingItem {
  readonly id: string;
  readonly discipline: BookingDiscipline;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly studentTimezone: string;
  readonly status: BookingStatus;
  readonly meetingProvider: "ZOOM" | "GOOGLE_MEET";
  readonly meetingJoinUrl: string | null;
  readonly studentNotes: string | null;
}

export interface StudentBookingClientProps {
  readonly locale: SupportedLocale;
  readonly initialCreditBalance: number;
  readonly initialPolicy: BookingPolicySettings;
  readonly initialBookings: readonly SerializedBookingItem[];
}

function serializeBooking(record: PrivateLessonBookingRecord): SerializedBookingItem {
  return {
    id: record.id,
    discipline: record.discipline,
    startsAt:
      record.startsAt instanceof Date ? record.startsAt.toISOString() : String(record.startsAt),
    endsAt: record.endsAt instanceof Date ? record.endsAt.toISOString() : String(record.endsAt),
    studentTimezone: record.studentTimezone,
    status: record.status,
    meetingProvider: record.meetingProvider,
    meetingJoinUrl: record.meetingJoinUrl,
    studentNotes: record.studentNotes,
  };
}

export function StudentBookingClient({
  locale,
  initialCreditBalance,
  initialPolicy,
  initialBookings,
}: StudentBookingClientProps) {
  const t = useTranslations();

  const [creditBalance, setCreditBalance] = useState(initialCreditBalance);
  const [policy] = useState<BookingPolicySettings>(initialPolicy);
  const [bookings, setBookings] = useState<readonly SerializedBookingItem[]>(initialBookings);

  const [discipline, setDiscipline] = useState<BookingDiscipline>("ITALIAN");
  const [timezone, setTimezone] = useState<string>("America/Sao_Paulo");
  const [notes, setNotes] = useState("");
  const [slots, setSlots] = useState<readonly AvailableSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [selectedSlotStartUtc, setSelectedSlotStartUtc] = useState<string | null>(null);
  const [submittingReserve, setSubmittingReserve] = useState(false);

  const [feedback, setFeedback] = useState<{
    readonly tone: "success" | "danger" | "info";
    readonly text: string;
  } | null>(null);

  // Modais nativos <dialog> para Reagendar e Cancelar (Modern Web Guidance)
  const rescheduleDialogRef = useRef<HTMLDialogElement | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<SerializedBookingItem | null>(null);
  const [rescheduleNewStartUtc, setRescheduleNewStartUtc] = useState<string | null>(null);
  const [submittingReschedule, setSubmittingReschedule] = useState(false);

  const cancelDialogRef = useRef<HTMLDialogElement | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SerializedBookingItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [submittingCancel, setSubmittingCancel] = useState(false);

  const translateKey = useCallback(
    (key: string): string => {
      try {
        if (key === "booking.errors.windowClosed") {
          return t(key as never, { minHours: policy.rescheduleMinHours } as never);
        }
        return t(key as never);
      } catch {
        return t("errors.generic");
      }
    },
    [policy.rescheduleMinHours, t],
  );

  const fetchSlots = useCallback(
    async (tz: string) => {
      setLoadingSlots(true);
      try {
        const now = new Date();
        const to = new Date(now.getTime() + 14 * 24 * 3_600_000);
        const query = new URLSearchParams({
          from: now.toISOString(),
          to: to.toISOString(),
          timezone: tz,
          locale,
        });
        const response = await fetch(`/api/booking/slots?${query.toString()}`);
        const data = (await response.json()) as {
          readonly slots?: readonly AvailableSlot[];
          readonly error?: { readonly messageKey?: string };
        };
        if (!response.ok || !data.slots) {
          setSlots([]);
          setFeedback({
            tone: "danger",
            text: translateKey(data.error?.messageKey ?? "booking.errors.calendarUnavailable"),
          });
          return;
        }
        setSlots(data.slots);
      } catch {
        setSlots([]);
        setFeedback({ tone: "danger", text: t("booking.errors.calendarUnavailable") });
      } finally {
        setLoadingSlots(false);
      }
    },
    [locale, t, translateKey],
  );

  // Carregamento inicial assíncrono no fuso detectado (sem setState síncrono em effect)
  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      let initialTz = "America/Sao_Paulo";
      try {
        const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (detected && isValidIanaTimeZone(detected)) {
          initialTz = detected;
        }
      } catch {
        // mantém America/Sao_Paulo
      }

      const now = new Date();
      const to = new Date(now.getTime() + 14 * 24 * 3_600_000);
      const query = new URLSearchParams({
        from: now.toISOString(),
        to: to.toISOString(),
        timezone: initialTz,
        locale,
      });

      try {
        const response = await fetch(`/api/booking/slots?${query.toString()}`);
        const data = (await response.json()) as {
          readonly slots?: readonly AvailableSlot[];
          readonly error?: { readonly messageKey?: string };
        };
        if (!active) return;
        setTimezone(initialTz);
        if (!response.ok || !data.slots) {
          setSlots([]);
          setFeedback({
            tone: "danger",
            text: translateKey(data.error?.messageKey ?? "booking.errors.calendarUnavailable"),
          });
          return;
        }
        setSlots(data.slots);
      } catch {
        if (!active) return;
        setSlots([]);
        setFeedback({ tone: "danger", text: t("booking.errors.calendarUnavailable") });
      } finally {
        if (active) setLoadingSlots(false);
      }
    };

    void loadInitial();
    return () => {
      active = false;
    };
  }, [locale, t, translateKey]);

  const timezoneOptions = useMemo(() => {
    const base = [...COMMON_TIMEZONES] as string[];
    if (!base.includes(timezone)) {
      base.unshift(timezone);
    }
    return base;
  }, [timezone]);

  const slotsByDay = useMemo(() => {
    const grouped = new Map<
      string,
      {
        readonly dayLabel: string;
        readonly weekdayLabel: string;
        readonly dayMonthLabel: string;
        readonly items: AvailableSlot[];
      }
    >();
    for (const slot of slots) {
      const existing = grouped.get(slot.dateKeyLocal);
      if (existing) {
        existing.items.push(slot);
      } else {
        const header = formatCalendarDayHeader(new Date(slot.startAtUtc), timezone, locale);
        grouped.set(slot.dateKeyLocal, {
          dayLabel: slot.dayLabelLocal,
          weekdayLabel: header.weekdayLabel,
          dayMonthLabel: header.dayMonthLabel,
          items: [slot],
        });
      }
    }
    return [...grouped.entries()].slice(0, 14);
  }, [slots, timezone, locale]);

  const selectedSlot = useMemo(
    () => slots.find((s) => s.startAtUtc === selectedSlotStartUtc) ?? null,
    [slots, selectedSlotStartUtc],
  );

  const statusLabel = (status: BookingStatus): string => {
    switch (status) {
      case "CONFIRMED":
        return t("booking.statusConfirmed");
      case "HOLD":
        return t("booking.statusHold");
      case "RESCHEDULED":
        return t("booking.statusRescheduled");
      case "CANCELED_BY_STUDENT":
        return t("booking.statusCanceledStudent");
      case "CANCELED_BY_TEACHER":
        return t("booking.statusCanceledTeacher");
      case "COMPLETED":
        return t("booking.statusCompleted");
      case "NO_SHOW":
        return t("booking.statusNoShow");
    }
  };

  async function refreshBookingsAndSlots() {
    const [dashRes] = await Promise.all([
      fetch("/api/booking/my-bookings", { cache: "no-store" }),
      fetchSlots(timezone),
    ]);
    if (dashRes.ok) {
      const payload = (await dashRes.json()) as {
        readonly creditBalance: number;
        readonly bookings: readonly PrivateLessonBookingRecord[];
      };
      setCreditBalance(payload.creditBalance);
      setBookings(payload.bookings.map(serializeBooking));
    }
  }

  async function handleConfirmReserve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSlot) return;

    setSubmittingReserve(true);
    setFeedback(null);
    try {
      const idempotencyKey = crypto.randomUUID();
      const response = await fetch("/api/booking/reserve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startAtUtc: selectedSlot.startAtUtc,
          durationMinutes: selectedSlot.durationMinutes,
          discipline,
          studentTimezone: timezone,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          idempotencyKey,
          locale,
        }),
      });
      const data = (await response.json()) as {
        readonly booking?: PrivateLessonBookingRecord;
        readonly creditBalance?: number;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok || !data.booking) {
        setFeedback({
          tone: "danger",
          text: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        await fetchSlots(timezone);
        return;
      }

      setSelectedSlotStartUtc(null);
      setNotes("");
      await refreshBookingsAndSlots();
      setFeedback({ tone: "success", text: t("booking.bookingConfirmedSuccess") });
    } catch {
      setFeedback({ tone: "danger", text: t("errors.generic") });
    } finally {
      setSubmittingReserve(false);
    }
  }

  function openRescheduleDialog(item: SerializedBookingItem) {
    setRescheduleTarget(item);
    setRescheduleNewStartUtc(null);
    rescheduleDialogRef.current?.showModal();
  }

  async function handleConfirmReschedule() {
    if (!rescheduleTarget || !rescheduleNewStartUtc) return;
    setSubmittingReschedule(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/booking/${rescheduleTarget.id}/reschedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newStartAtUtc: rescheduleNewStartUtc,
          studentTimezone: timezone,
          locale,
        }),
      });
      const data = (await response.json()) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        rescheduleDialogRef.current?.close();
        setRescheduleTarget(null);
        setFeedback({
          tone: "danger",
          text: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      await refreshBookingsAndSlots();
      rescheduleDialogRef.current?.close();
      setRescheduleTarget(null);
      setFeedback({ tone: "success", text: t("booking.rescheduledSuccess") });
    } catch {
      setFeedback({ tone: "danger", text: t("errors.generic") });
    } finally {
      setSubmittingReschedule(false);
    }
  }

  function openCancelDialog(item: SerializedBookingItem) {
    setCancelTarget(item);
    setCancelReason("");
    cancelDialogRef.current?.showModal();
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    setSubmittingCancel(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/booking/${cancelTarget.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(cancelReason.trim() ? { reason: cancelReason.trim() } : {}),
          locale,
        }),
      });
      const data = (await response.json()) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        cancelDialogRef.current?.close();
        setCancelTarget(null);
        setFeedback({
          tone: "danger",
          text: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      await refreshBookingsAndSlots();
      cancelDialogRef.current?.close();
      setCancelTarget(null);
      setFeedback({ tone: "info", text: t("booking.canceledSuccess") });
    } catch {
      setFeedback({ tone: "danger", text: t("errors.generic") });
    } finally {
      setSubmittingCancel(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Faixa de saldo e controles de disciplina/fuso */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="booking-discipline-select"
              className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
            >
              {t("booking.disciplineLabel")}
            </label>
            <select
              id="booking-discipline-select"
              value={discipline}
              onChange={(e) => setDiscipline(e.target.value as BookingDiscipline)}
              className="jp-input min-w-[220px]"
            >
              <option value="ITALIAN">{t("booking.disciplineItalian")}</option>
              <option value="PORTUGUESE">{t("booking.disciplinePortuguese")}</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="booking-timezone-select"
              className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
            >
              {t("booking.timezoneLabel")}
            </label>
            <select
              id="booking-timezone-select"
              value={timezone}
              onChange={(e) => {
                const nextTz = e.target.value;
                setTimezone(nextTz);
                void fetchSlots(nextTz);
              }}
              className="jp-input min-w-[210px]"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            data-testid="booking-credits-badge"
            className="rounded-full bg-[var(--color-subtle)] px-4 py-1.5 text-xs font-medium text-[var(--color-primary)] tabular-nums"
          >
            {t("booking.creditsBalance")}:{" "}
            <strong className="text-[var(--color-brand-primary)]">
              {t("booking.creditsCount", { count: creditBalance })}
            </strong>
          </span>
          {creditBalance <= 0 ? (
            <Link
              href="/cursos?formato=PRIVATE_LESSON_PACK"
              className="rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-3.5 py-2 text-xs font-medium text-[var(--color-onbrand)]"
            >
              {t("booking.buyCreditsCta")} →
            </Link>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <div role="status" aria-live="polite">
          <EditorialCallout tone={feedback.tone}>{feedback.text}</EditorialCallout>
        </div>
      ) : null}

      {creditBalance <= 0 ? (
        <EditorialCallout tone="warning">{t("booking.noCreditsNotice")}</EditorialCallout>
      ) : null}

      {/* Grade de horários livres */}
      <section className="flex flex-col gap-5 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
            {t("booking.availableSlotsTitle")}
          </h2>
          <p className="text-xs text-[var(--color-secondary)]">
            {t("booking.policyHint", { hours: policy.rescheduleMinHours })}
          </p>
        </div>

        {loadingSlots ? (
          <div className="jp-calendar-columns" aria-busy="true">
            <div className="jp-skeleton h-40 rounded-[var(--radius-sm)]" />
            <div className="jp-skeleton h-40 rounded-[var(--radius-sm)]" />
            <div className="jp-skeleton h-40 rounded-[var(--radius-sm)]" />
            <div className="jp-skeleton h-40 rounded-[var(--radius-sm)]" />
            <div className="jp-skeleton h-40 rounded-[var(--radius-sm)]" />
          </div>
        ) : slotsByDay.length === 0 ? (
          <p className="text-sm text-[var(--color-secondary)]">{t("booking.noSlotsFound")}</p>
        ) : (
          <div className="jp-calendar-columns">
            {slotsByDay.map(([dateKey, group]) => {
              const hasSelected = group.items.some((s) => s.startAtUtc === selectedSlotStartUtc);
              return (
                <div
                  key={dateKey}
                  role="group"
                  aria-labelledby={`day-col-${dateKey}`}
                  className={`jp-calendar-day-col overflow-clip rounded-[var(--radius-sm)] border bg-[var(--color-canvas)] ${
                    hasSelected
                      ? "border-[var(--color-brand-primary)]/60"
                      : "border-[var(--color-hairline)]"
                  }`}
                >
                  <div className="border-b border-[var(--color-hairline)] bg-[var(--color-subtle)]/55 px-3 py-2.5">
                    <h3 id={`day-col-${dateKey}`} className="flex flex-col gap-0.5">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]">
                        {group.weekdayLabel}
                      </span>
                      <span className="font-[family-name:var(--font-serif)] text-lg font-medium leading-tight text-[var(--color-primary)] tabular-nums">
                        {group.dayMonthLabel}
                      </span>
                    </h3>
                  </div>
                  <div className="flex flex-col gap-1.5 p-2.5">
                    {group.items.map((slot) => {
                      const isSelected = selectedSlotStartUtc === slot.startAtUtc;
                      return (
                        <button
                          key={slot.startAtUtc}
                          type="button"
                          disabled={creditBalance <= 0}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedSlotStartUtc(slot.startAtUtc)}
                          className={`w-full rounded-[var(--radius-sm)] border px-2.5 py-2 text-center text-xs font-medium tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                            isSelected
                              ? "border-[var(--color-brand-primary)] bg-[var(--color-brand-primary)] text-[var(--color-onbrand)]"
                              : "border-[var(--color-hairline)] bg-[var(--color-surface)] text-[var(--color-primary)] hover:border-[var(--color-brand-primary)]"
                          }`}
                        >
                          {slot.timeRangeLocal}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {selectedSlot ? (
          <form
            onSubmit={(event) => void handleConfirmReserve(event)}
            className="mt-2 flex flex-col gap-4 rounded-[var(--radius-sm)] border border-[var(--color-brand-primary)]/30 bg-[var(--color-canvas)] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium text-[var(--color-primary)]">
                {t("booking.selectedSlotLabel")}:{" "}
                <strong className="text-[var(--color-brand-primary)]">
                  {selectedSlot.dayLabelLocal}, {selectedSlot.timeRangeLocal} ({timezone})
                </strong>
              </span>
              <span className="text-xs text-[var(--color-secondary)]">
                {discipline === "PORTUGUESE"
                  ? t("booking.disciplinePortuguese")
                  : t("booking.disciplineItalian")}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="booking-notes-input" className="text-xs font-medium text-[var(--color-primary)]">
                {t("booking.notesLabel")}
              </label>
              <textarea
                id="booking-notes-input"
                rows={2}
                maxLength={500}
                placeholder={t("booking.notesPlaceholder")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="jp-input"
              />
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={submittingReserve || creditBalance <= 0}>
                {submittingReserve ? t("booking.confirmingCta") : t("booking.confirmBookingCta")}
              </Button>
            </div>
          </form>
        ) : null}
      </section>

      {/* Lista de aulas agendadas */}
      <section className="flex flex-col gap-4 border-t border-[var(--color-hairline)] pt-8">
        <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
          {t("booking.myBookingsTitle")}
        </h2>

        {bookings.length === 0 ? (
          <p className="text-sm text-[var(--color-secondary)]">{t("booking.myBookingsEmpty")}</p>
        ) : (
          <ul className="divide-y divide-[var(--color-hairline)] rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)]">
            {bookings.map((item) => {
              const formatted = formatBookingDateTime(
                new Date(item.startsAt),
                new Date(item.endsAt),
                timezone,
                locale,
              );
              const isConfirmed = item.status === "CONFIRMED";
              const msRemaining = Date.parse(item.startsAt) - new Date().getTime();
              const canModify = isConfirmed && msRemaining >= policy.rescheduleMinHours * 3_600_000;

              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-5"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-[family-name:var(--font-serif)] text-lg font-medium text-[var(--color-primary)]">
                        {formatted.dayLabelLocal}, {formatted.timeRangeLocal}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isConfirmed
                            ? "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
                            : "bg-[var(--color-subtle)] text-[var(--color-secondary)]"
                        }`}
                      >
                        {statusLabel(item.status)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--color-secondary)]">
                      {item.discipline === "PORTUGUESE"
                        ? t("catalog.disciplinePortuguese")
                        : t("catalog.disciplineItalian")}{" "}
                      · {item.meetingProvider === "GOOGLE_MEET" ? "Google Meet" : "Zoom"} ·{" "}
                      {timezone}
                    </p>
                    {item.studentNotes ? (
                      <p className="mt-0.5 text-xs text-[var(--color-secondary)]">
                        {item.studentNotes}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isConfirmed ? (
                      item.meetingJoinUrl ? (
                        <a
                          href={item.meetingJoinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-[var(--radius-sm)] bg-[var(--color-brand-secondary)] px-3.5 py-2 text-xs font-medium text-[var(--color-onbrand)]"
                        >
                          {t("booking.joinMeetingCta")}
                        </a>
                      ) : (
                        <span className="text-xs text-[var(--color-secondary)]">
                          {t("booking.meetingPending")}
                        </span>
                      )
                    ) : null}

                    {canModify ? (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openRescheduleDialog(item)}
                        >
                          {t("booking.rescheduleCta")}
                        </Button>
                        <Button
                          type="button"
                          variant="quiet"
                          size="sm"
                          className="text-[var(--color-danger-text)]"
                          onClick={() => openCancelDialog(item)}
                        >
                          {t("booking.cancelCta")}
                        </Button>
                      </>
                    ) : isConfirmed ? (
                      <span className="text-xs text-[var(--color-warning-text)]">
                        {t("booking.windowClosedBadge", { hours: policy.rescheduleMinHours })}
                      </span>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Modal nativo <dialog>: Reagendar */}
      <dialog
        ref={rescheduleDialogRef}
        aria-labelledby="reschedule-title"
        className="jp-dialog jp-dialog-wide"
      >
        <div className="flex flex-col gap-4 p-6">
          <h1
            id="reschedule-title"
            className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]"
          >
            {t("booking.rescheduleDialogTitle")}
          </h1>
          <p className="text-sm text-[var(--color-secondary)]">
            {t("booking.rescheduleDialogSubtitle")}
          </p>

          <div className="jp-calendar-scroll pr-1">
            <div className="jp-calendar-columns-compact">
              {slotsByDay.map(([dateKey, group]) => {
                const hasSelected = group.items.some((s) => s.startAtUtc === rescheduleNewStartUtc);
                return (
                  <div
                    key={dateKey}
                    className={`jp-calendar-day-col overflow-clip rounded-[var(--radius-sm)] border bg-[var(--color-canvas)] ${
                      hasSelected
                        ? "border-[var(--color-brand-primary)]/60"
                        : "border-[var(--color-hairline)]"
                    }`}
                  >
                    <div className="border-b border-[var(--color-hairline)] bg-[var(--color-subtle)]/55 px-2.5 py-2">
                      <p className="flex flex-col gap-0.5">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]">
                          {group.weekdayLabel}
                        </span>
                        <span className="font-[family-name:var(--font-serif)] text-base font-medium leading-tight text-[var(--color-primary)] tabular-nums">
                          {group.dayMonthLabel}
                        </span>
                      </p>
                    </div>
                    <div className="flex flex-col gap-1.5 p-2">
                      {group.items.map((slot) => (
                        <button
                          key={slot.startAtUtc}
                          type="button"
                          onClick={() => setRescheduleNewStartUtc(slot.startAtUtc)}
                          className={`w-full rounded-[var(--radius-sm)] border px-2 py-1.5 text-center text-xs font-medium tabular-nums transition-colors ${
                            rescheduleNewStartUtc === slot.startAtUtc
                              ? "border-[var(--color-brand-primary)] bg-[var(--color-brand-primary)] text-[var(--color-onbrand)]"
                              : "border-[var(--color-hairline)] bg-[var(--color-surface)] text-[var(--color-primary)] hover:border-[var(--color-brand-primary)]"
                          }`}
                        >
                          {slot.timeRangeLocal}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => {
                rescheduleDialogRef.current?.close();
                setRescheduleTarget(null);
              }}
            >
              {t("booking.keepLessonCta")}
            </Button>
            <Button
              type="button"
              disabled={!rescheduleNewStartUtc || submittingReschedule}
              onClick={() => void handleConfirmReschedule()}
            >
              {submittingReschedule
                ? t("booking.reschedulingCta")
                : t("booking.confirmRescheduleCta")}
            </Button>
          </div>
        </div>
      </dialog>

      {/* Modal nativo <dialog>: Cancelar aula */}
      <dialog ref={cancelDialogRef} aria-labelledby="cancel-booking-title" className="jp-dialog">
        <div className="flex flex-col gap-4 p-6">
          <h1
            id="cancel-booking-title"
            className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]"
          >
            {t("booking.cancelDialogTitle")}
          </h1>
          <p className="text-sm leading-6 text-[var(--color-secondary)]">
            {t("booking.cancelDialogBody")}
          </p>

          <div className="flex flex-col gap-1">
            <label htmlFor="cancel-reason" className="text-xs font-medium text-[var(--color-primary)]">
              {t("booking.cancelReasonLabel")}
            </label>
            <input
              id="cancel-reason"
              type="text"
              maxLength={300}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="jp-input"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => {
                cancelDialogRef.current?.close();
                setCancelTarget(null);
              }}
            >
              {t("booking.keepLessonCta")}
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={submittingCancel}
              onClick={() => void handleConfirmCancel()}
            >
              {submittingCancel ? t("booking.cancelingCta") : t("booking.confirmCancelCta")}
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
