"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, type ReactNode } from "react";
import { SegmentedControl } from "@/components/admin/ui";
import type { AgendaEvent, AgendaEventKind } from "@/domain/admin/agenda";
import {
  AGENDA_TIMEZONE,
  getMonthGridCells,
  getSaoPauloToday,
  getWeekDayKeys,
  groupAgendaEventsByDateKey,
  shiftAgendaAnchor,
  type AgendaView,
} from "@/domain/admin/agenda-calendar";
import { Link, useRouter } from "@/i18n/navigation";

/** Máximo de chips visíveis por dia na grade mensal (o excedente aparece no hover). */
const MAX_MONTH_CHIPS = 3;

export interface AgendaClientProps {
  /** Eventos do período (já ordenados por `startsAt` pelo `AgendaService`). */
  readonly events: readonly AgendaEvent[];
  /** Visão resolvida no server component (`week` | `month`). */
  readonly view: AgendaView;
  /** Âncora `YYYY-MM-DD` (data civil em São Paulo) que define o período exibido. */
  readonly anchorIso: string;
}

interface KindStyle {
  /** Classes do badge/chip do evento (borda + fundo suave + texto legível nos 3 temas). */
  readonly chipClass: string;
}

const KIND_STYLES: Readonly<Record<AgendaEventKind, KindStyle>> = {
  LESSON_101: {
    chipClass:
      "border-[var(--admin-accent)] bg-[var(--admin-accent)]/10 text-[var(--admin-text)]",
  },
  LIVE_CLASS: {
    chipClass:
      "border-[var(--admin-positive)] bg-[var(--admin-positive)]/10 text-[var(--admin-text)]",
  },
  CORRECTION_DUE: {
    chipClass:
      "border-[var(--admin-alert)] bg-[var(--admin-alert-soft)] text-[var(--admin-text)]",
  },
  GOOGLE_CALENDAR: {
    chipClass:
      "border-[var(--admin-border)] bg-[var(--admin-surface-muted)] text-[var(--admin-text)]",
  },
};

function toNoonUtc(dateKey: string): Date {
  return new Date(`${dateKey}T12:00:00.000Z`);
}

function isExternalHref(href: string): boolean {
  return /^https?:\/\//u.test(href);
}

function formatTime(instantIso: string, intlLocale: string): string {
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: AGENDA_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instantIso));
}

function formatDayNumber(dateKey: string, intlLocale: string): string {
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: AGENDA_TIMEZONE,
    day: "2-digit",
  }).format(toNoonUtc(dateKey));
}

function formatDayMonth(dateKey: string, intlLocale: string): string {
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: AGENDA_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
  }).format(toNoonUtc(dateKey));
}

function formatWeekdayShort(dateKey: string, intlLocale: string): string {
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: AGENDA_TIMEZONE,
    weekday: "short",
  })
    .format(toNoonUtc(dateKey))
    .replace(/\.+$/u, "");
}

function formatWeekdayLong(dateKey: string, intlLocale: string): string {
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: AGENDA_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(toNoonUtc(dateKey));
}

function formatWeekRangeLabel(anchorIso: string, intlLocale: string): string {
  const days = getWeekDayKeys(anchorIso);
  const formatter = new Intl.DateTimeFormat(intlLocale, {
    timeZone: AGENDA_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const first = days[0] ?? anchorIso;
  const last = days[6] ?? anchorIso;
  return `${formatter.format(toNoonUtc(first))} – ${formatter.format(toNoonUtc(last))}`;
}

function formatMonthLabel(anchorIso: string, intlLocale: string): string {
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: AGENDA_TIMEZONE,
    month: "long",
    year: "numeric",
  }).format(toNoonUtc(anchorIso));
}

/**
 * Agenda do Estúdio (Estúdio IA v3 — Fase D, `juliapontes#124`): visão **Semana** (7 colunas
 * segunda → domingo, cada dia com hora + título + badge por kind) e visão **Mês** (grade 7×N
 * com o número do dia, até 3 chips e hover/focus revelando todos os eventos).
 *
 * O cabeçalho traz o `SegmentedControl` Semana | Mês e a navegação ‹ Hoje ›; qualquer mudança
 * de visão ou período atualiza `?view=&date=` via `router.push` (o server component recalcula
 * o intervalo em São Paulo e rebusca os eventos). Clicar num evento navega para o `href`
 * (interno via `Link` i18n; externo, como o Google Agenda, em nova aba).
 *
 * @param props `events` (eventos do período), `view` (`week` | `month`) e `anchorIso` (`YYYY-MM-DD`).
 * @returns Grade da Agenda com `data-view="week|month"` no container e `data-day` em cada dia.
 * @throws Nunca lança — eventos sem `href` renderizam como card não clicável.
 * @example
 * <AgendaClient events={events} view="week" anchorIso="2026-12-30" />
 */
export function AgendaClient({ events, view, anchorIso }: AgendaClientProps): ReactNode {
  const t = useTranslations("adminStudio");
  const locale = useLocale();
  const router = useRouter();
  const intlLocale = locale === "it" ? "it-IT" : "pt-BR";

  const grouped = useMemo(() => groupAgendaEventsByDateKey(events), [events]);
  const weekDays = useMemo(
    () => (view === "week" ? getWeekDayKeys(anchorIso) : []),
    [view, anchorIso],
  );
  const monthCells = useMemo(
    () => (view === "month" ? getMonthGridCells(anchorIso) : []),
    [view, anchorIso],
  );
  const weekdayHeaders = useMemo(
    () => getWeekDayKeys(anchorIso).map((dayKey) => formatWeekdayShort(dayKey, intlLocale)),
    [anchorIso, intlLocale],
  );

  const navigate = (nextView: AgendaView, nextAnchor: string): void => {
    router.push(`/admin/agenda?view=${nextView}&date=${nextAnchor}`);
  };

  const kindLabel = (kind: AgendaEventKind): string => {
    switch (kind) {
      case "LESSON_101":
        return t("agenda.kinds.lesson101");
      case "LIVE_CLASS":
        return t("agenda.kinds.liveClass");
      case "CORRECTION_DUE":
        return t("agenda.kinds.correctionDue");
      case "GOOGLE_CALENDAR":
        return t("agenda.kinds.googleCalendar");
    }
  };

  const renderEventLink = (
    event: AgendaEvent,
    className: string,
    content: ReactNode,
  ): ReactNode => {
    if (!event.href) {
      return (
        <div className={className} data-event-kind={event.kind}>
          {content}
        </div>
      );
    }
    if (isExternalHref(event.href)) {
      return (
        <a
          href={event.href}
          target="_blank"
          rel="noopener noreferrer"
          className={className}
          data-event-kind={event.kind}
        >
          {content}
        </a>
      );
    }
    return (
      <Link href={event.href} className={className} data-event-kind={event.kind}>
        {content}
      </Link>
    );
  };

  const overdueBadge = (event: AgendaEvent): ReactNode =>
    event.overdue ? (
      <span className="rounded-pill border border-[var(--admin-alert)] bg-[var(--admin-alert-soft)] px-1.5 py-0.5 text-meta font-semibold text-[var(--admin-alert)]">
        {t("agenda.overdue")}
      </span>
    ) : null;

  const renderWeekEvent = (event: AgendaEvent): ReactNode => {
    const style = KIND_STYLES[event.kind];
    return renderEventLink(
      event,
      "flex flex-col gap-1 rounded-sm border border-[var(--admin-border-strong)] bg-[var(--admin-surface-muted)] p-2 transition-colors hover:border-[var(--admin-accent)]",
      <>
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-meta font-semibold tabular-nums text-[var(--admin-text)]">
            {formatTime(event.startsAt, intlLocale)}
          </span>
          <span
            className={`rounded-pill border px-1.5 py-0.5 text-meta font-medium ${style.chipClass}`}
          >
            {kindLabel(event.kind)}
          </span>
          {overdueBadge(event)}
        </span>
        <span className="text-meta font-medium text-[var(--admin-text)]">{event.title}</span>
      </>,
    );
  };

  const renderMonthChip = (event: AgendaEvent): ReactNode => {
    const style = KIND_STYLES[event.kind];
    const overdueClass = event.overdue
      ? "border-[var(--admin-alert)] bg-[var(--admin-alert-soft)] text-[var(--admin-text)]"
      : style.chipClass;
    return renderEventLink(
      event,
      `block truncate rounded-pill border px-1.5 py-0.5 text-meta font-medium ${overdueClass}`,
      event.title,
    );
  };

  const rangeLabel =
    view === "week"
      ? formatWeekRangeLabel(anchorIso, intlLocale)
      : formatMonthLabel(anchorIso, intlLocale);

  const navButtonClass =
    "inline-flex min-h-control-md min-w-control-md cursor-pointer items-center justify-center rounded-pill border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-semibold text-[var(--admin-text)] transition-colors hover:border-[var(--admin-accent)] hover:bg-[var(--admin-surface-muted)]";

  return (
    <div data-view={view} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 text-body font-semibold text-[var(--admin-text)]">
          <CalendarDays
            className="h-4 w-4 text-[var(--admin-accent)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{rangeLabel}</span>
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl<AgendaView>
            label={t("agenda.viewLabel")}
            options={[
              { value: "week", label: t("agenda.week") },
              { value: "month", label: t("agenda.month") },
            ]}
            value={view}
            onChange={(next) => navigate(next, anchorIso)}
          />
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              aria-label={t("agenda.prev")}
              title={t("agenda.prev")}
              onClick={() => navigate(view, shiftAgendaAnchor(view, anchorIso, -1))}
              className={navButtonClass}
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => navigate(view, getSaoPauloToday())}
              className={navButtonClass}
            >
              {t("agenda.today")}
            </button>
            <button
              type="button"
              aria-label={t("agenda.next")}
              title={t("agenda.next")}
              onClick={() => navigate(view, shiftAgendaAnchor(view, anchorIso, 1))}
              className={navButtonClass}
            >
              <ChevronRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {events.length === 0 ? (
        <p
          role="status"
          className="jp-bento-card px-4 py-3 text-meta text-[var(--admin-text-muted)]"
        >
          {t("agenda.empty")}
        </p>
      ) : null}

      {view === "week" ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
          {weekDays.map((dayKey) => {
            const dayEvents = grouped.get(dayKey) ?? [];
            return (
              <section
                key={dayKey}
                data-day={dayKey}
                aria-label={formatWeekdayLong(dayKey, intlLocale)}
                className="jp-bento-card flex min-h-[140px] flex-col gap-2 p-3"
              >
                <header className="flex items-baseline justify-between gap-2 border-b border-[var(--admin-border)] pb-1.5">
                  <span className="text-meta font-semibold uppercase tracking-wide text-[var(--admin-text-muted)]">
                    {formatWeekdayShort(dayKey, intlLocale)}
                  </span>
                  <span className="text-meta font-semibold tabular-nums text-[var(--admin-text)]">
                    {formatDayMonth(dayKey, intlLocale)}
                  </span>
                </header>
                {dayEvents.length > 0 ? (
                  <ul className="flex flex-col gap-1.5">
                    {dayEvents.map((event) => (
                      <li key={event.id}>{renderWeekEvent(event)}</li>
                    ))}
                  </ul>
                ) : null}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-7 gap-1.5" aria-hidden="true">
            {weekdayHeaders.map((label) => (
              <div
                key={label}
                className="px-1 text-meta font-semibold uppercase tracking-wide text-[var(--admin-text-muted)]"
              >
                {label}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {monthCells.map((cell, index) => {
              if (cell === null) {
                return (
                  <div
                    key={`blank-${index}`}
                    aria-hidden="true"
                    className="min-h-[96px] rounded-sm border border-dashed border-[var(--admin-border)]"
                  />
                );
              }
              const dayEvents = grouped.get(cell) ?? [];
              const allTitles = dayEvents.map((event) => event.title).join(" · ");
              const hiddenCount = dayEvents.length - MAX_MONTH_CHIPS;
              return (
                <div
                  key={cell}
                  data-day={cell}
                  title={allTitles.length > 0 ? allTitles : undefined}
                  aria-label={formatWeekdayLong(cell, intlLocale)}
                  className="group relative flex min-h-[96px] flex-col gap-1 rounded-sm border border-[var(--admin-border)] bg-[var(--admin-surface)] p-1.5"
                >
                  <span className="text-meta font-semibold tabular-nums text-[var(--admin-text-muted)]">
                    {formatDayNumber(cell, intlLocale)}
                  </span>
                  <div className="flex flex-col gap-1">
                    {dayEvents.slice(0, MAX_MONTH_CHIPS).map((event) => (
                      <div key={event.id}>{renderMonthChip(event)}</div>
                    ))}
                    {hiddenCount > 0 ? (
                      <span className="text-meta font-semibold tabular-nums text-[var(--admin-text-muted)]">
                        {`+${hiddenCount}`}
                      </span>
                    ) : null}
                  </div>
                  {hiddenCount > 0 ? (
                    <div className="absolute left-1 top-full z-20 hidden w-56 flex-col gap-1 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-2 shadow-lg group-hover:flex group-focus-within:flex">
                      {dayEvents.map((event) => (
                        <div key={event.id}>{renderMonthChip(event)}</div>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
