import type { BookingService } from "@/application/booking/booking.service";
import {
  computeCorrectionDueDate,
  type AgendaEvent,
  type AgendaRange,
} from "@/domain/admin/agenda";
import { parseStoredGeneralSettings } from "@/domain/admin/general-settings";
import { assertPermission, hasPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor, SupportedLocale } from "@/domain/identity/types";
import type { AgendaRepositoryPort } from "@/domain/ports/agenda.ports";
import type { CalendarProviderPort } from "@/domain/ports/booking.ports";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { LiveClassesRepositoryPort } from "@/domain/ports/live-classes.ports";
import type { LoggerPort } from "@/domain/ports/logger.port";
import type { PrivateLessonBookingRecord } from "@/domain/booking/types";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

export type { AgendaEvent, AgendaEventKind, AgendaRange } from "@/domain/admin/agenda";

/** Hrefs canônicos das páginas do Estúdio para onde cada tipo de evento navega. */
const AGENDA_HREFS = Object.freeze({
  LESSON_101: "/admin/ensino/aulas-101",
  LIVE_CLASS: "/admin/ensino/aulas-ao-vivo",
  CORRECTION_DUE: "/admin/ensino/correcoes",
});

const INVALID_RANGE = (): AppError =>
  createAppError("VALIDATION_ERROR", 400, "adminStudio.agenda.errors.invalidRange");

export interface AgendaServiceDeps {
  readonly bookingService: Pick<BookingService, "listAdminBookingsInRange">;
  readonly liveClassesRepo: Pick<LiveClassesRepositoryPort, "listLiveClassesInRange">;
  readonly agendaRepo: AgendaRepositoryPort;
  readonly calendarPort: CalendarProviderPort;
  readonly clock: ClockPort;
  readonly logger: LoggerPort;
}

/**
 * Casos de uso da Agenda do Estúdio (Estúdio IA v3 — Fase D, `juliapontes#124`): compõe em uma
 * lista única e ordenada por `startsAt` os eventos de quatro fontes:
 * - `LESSON_101` — reservas de aulas particulares (`booking:manage_schedule`);
 * - `LIVE_CLASS` — Aulas Ao Vivo (`booking:manage_schedule`);
 * - `CORRECTION_DUE` — vencimentos das correções pendentes (`lms:grade_assignments`), calculados
 *   como `submittedAt + correctionDeadlineDays` (setting "Gerais", default 7);
 * - `GOOGLE_CALENDAR` — eventos do Google Agenda (`booking:manage_schedule`), somente quando a
 *   integração está configurada; qualquer falha degrada para lista vazia + `warn`.
 *
 * **RBAC:** a entrada exige `admin:access_studio` (ADMIN com 2FA ou EDITOR); fontes cujas
 * permissões o ator não possui são omitidas (defesa em profundidade).
 *
 * @example
 * const service = new AgendaService(deps);
 * const res = await service.getAgendaEvents(admin, { fromIso, toIso });
 * if (res.ok) res.data.map((e) => `${e.kind}:${e.title}`);
 */
export class AgendaService {
  constructor(private readonly deps: AgendaServiceDeps) {}

  /**
   * Compõe a agenda no intervalo `[fromIso, toIso]` (inclusivo), ordenada por `startsAt`.
   *
   * @param actor Ator autenticado; exige `admin:access_studio` (ADMIN com 2FA ou EDITOR).
   * @param range Intervalo ISO-8601 (`fromIso < toIso`); datas inválidas → `400 VALIDATION_ERROR`.
   * @returns Eventos dos 4 kinds permitidos ao ator, ordenados por `startsAt` (empate por `id`).
   * @throws Nunca lança — erros de RBAC/validação viram `Result`; falha do Google degrada para [].
   * @example
   * const res = await service.getAgendaEvents(admin, { fromIso, toIso });
   * if (res.ok) res.data.filter((e) => e.overdue);
   */
  async getAgendaEvents(
    actor: AuthenticatedActor | null,
    range: AgendaRange,
  ): Promise<Result<readonly AgendaEvent[], AppError>> {
    const auth = assertPermission(actor, "admin:access_studio");
    if (!auth.ok) return auth;

    const from = new Date(range.fromIso);
    const to = new Date(range.toIso);
    if (
      Number.isNaN(from.getTime()) ||
      Number.isNaN(to.getTime()) ||
      to.getTime() <= from.getTime()
    ) {
      return err(INVALID_RANGE());
    }

    const role = auth.data.user.role;
    const canSchedule = hasPermission(role, "booking:manage_schedule");
    const canGrade = hasPermission(role, "lms:grade_assignments");
    const locale = auth.data.user.preferredLocale;
    const fromIso = from.toISOString();
    const toIso = to.toISOString();

    const [bookingsRes, liveClasses, corrections, calendarEvents] = await Promise.all([
      canSchedule
        ? this.deps.bookingService.listAdminBookingsInRange(auth.data, fromIso, toIso)
        : Promise.resolve(ok<readonly PrivateLessonBookingRecord[]>([])),
      canSchedule
        ? this.deps.liveClassesRepo.listLiveClassesInRange(from, to)
        : Promise.resolve<readonly never[]>([]),
      canGrade ? this.loadPendingCorrections(from, to, locale) : Promise.resolve([]),
      canSchedule ? this.loadCalendarEvents(from, to) : Promise.resolve([]),
    ]);

    if (!bookingsRes.ok) return bookingsRes;

    const events: AgendaEvent[] = [];
    for (const booking of bookingsRes.data) {
      events.push(
        Object.freeze({
          id: `lesson101:${booking.id}`,
          kind: "LESSON_101",
          title: booking.studentName ?? booking.studentEmail ?? booking.id,
          startsAt: booking.startsAt.toISOString(),
          endsAt: booking.endsAt.toISOString(),
          href: AGENDA_HREFS.LESSON_101,
        }),
      );
    }
    for (const liveClass of liveClasses) {
      events.push(
        Object.freeze({
          id: `live-class:${liveClass.id}`,
          kind: "LIVE_CLASS",
          title: locale === "it" ? liveClass.titleIt : liveClass.titlePt,
          startsAt: liveClass.startsAt.toISOString(),
          endsAt: liveClass.endsAt.toISOString(),
          href: AGENDA_HREFS.LIVE_CLASS,
        }),
      );
    }
    events.push(...corrections, ...calendarEvents);

    events.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
    return ok(Object.freeze(events));
  }

  /**
   * Monta os eventos `CORRECTION_DUE`: `due = submittedAt + correctionDeadlineDays`
   * (setting "Gerais", default 7), somente os que caem em `[from, to]`; `overdue` quando
   * `due < now`.
   */
  private async loadPendingCorrections(
    from: Date,
    to: Date,
    locale: SupportedLocale,
  ): Promise<readonly AgendaEvent[]> {
    const [rawSettings, pending] = await Promise.all([
      this.deps.agendaRepo.getGeneralSettingsValue(),
      this.deps.agendaRepo.listPendingSubmissions(),
    ]);
    const { correctionDeadlineDays } = parseStoredGeneralSettings(rawSettings);
    const nowMs = this.deps.clock.now().getTime();
    const events: AgendaEvent[] = [];
    for (const submission of pending) {
      const due = computeCorrectionDueDate(submission.submittedAt, correctionDeadlineDays);
      if (due.getTime() < from.getTime() || due.getTime() > to.getTime()) continue;
      const assignmentTitle =
        locale === "it" ? submission.assignmentTitleIt : submission.assignmentTitlePt;
      events.push(
        Object.freeze({
          id: `correction:${submission.id}`,
          kind: "CORRECTION_DUE",
          title: `${submission.studentName} — ${assignmentTitle}`,
          startsAt: due.toISOString(),
          href: AGENDA_HREFS.CORRECTION_DUE,
          ...(due.getTime() < nowMs ? { overdue: true } : {}),
        }),
      );
    }
    return events;
  }

  /**
   * Lista os eventos do Google Agenda quando a integração está configurada e o adaptador
   * implementa `listCalendarEvents`; erro/timeout → lista vazia + `warn` (nunca quebra a página).
   */
  private async loadCalendarEvents(from: Date, to: Date): Promise<readonly AgendaEvent[]> {
    const { calendarPort, logger } = this.deps;
    if (!calendarPort.isConfigured() || typeof calendarPort.listCalendarEvents !== "function") {
      return [];
    }
    try {
      const res = await calendarPort.listCalendarEvents({ fromUtc: from, toUtc: to });
      if (!res.ok) {
        logger.warn("agenda.google_calendar_unavailable", {
          code: res.error.code,
          httpStatus: res.error.httpStatus,
        });
        return [];
      }
      return res.data.map((item) =>
        Object.freeze({
          id: `google-calendar:${item.id}`,
          kind: "GOOGLE_CALENDAR" as const,
          title: item.title,
          startsAt: item.startsAt.toISOString(),
          ...(item.endsAt ? { endsAt: item.endsAt.toISOString() } : {}),
          ...(item.htmlLink ? { href: item.htmlLink } : {}),
        }),
      );
    } catch (error) {
      logger.warn("agenda.google_calendar_unavailable", {
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }
}
