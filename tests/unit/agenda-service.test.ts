import { describe, expect, it, vi } from "vitest";
import { AgendaService, type AgendaServiceDeps } from "@/application/admin/agenda.service";
import { computeCorrectionDueDate } from "@/domain/admin/agenda";
import type { ExternalCalendarEvent, PrivateLessonBookingRecord } from "@/domain/booking/types";
import type { AuthenticatedActor, SupportedLocale, UserRole } from "@/domain/identity/types";
import type { AgendaRepositoryPort, PendingSubmissionRecord } from "@/domain/ports/agenda.ports";
import type { CalendarProviderPort } from "@/domain/ports/booking.ports";
import { createAppError, err, ok } from "@/domain/shared/result";
import type { LiveClassRecord } from "@/domain/teaching/types";

const NOW = new Date("2026-12-30T12:00:00.000Z");
// Semana civil em America/Sao_Paulo (UTC-3): segunda 2026-12-28 00:00 → domingo 2027-01-03 23:59:59.999.
const RANGE = { fromIso: "2026-12-28T03:00:00.000Z", toIso: "2027-01-04T02:59:59.999Z" };
const WIDE_RANGE = { fromIso: "2026-12-20T00:00:00.000Z", toIso: "2027-01-04T23:59:59.999Z" };

const BOOKING_ID = "01950a00-0000-7000-8000-000000000101";
const LIVE_CLASS_ID = "01950a00-0000-7000-8000-000000000201";
const SUBMISSION_ID = "01950a00-0000-7000-8000-000000000301";
const STUDENT_USER_ID = "01950a00-0000-7000-8000-000000000401";

function makeActor(
  role: UserRole,
  options: { twoFactorVerified?: boolean; locale?: SupportedLocale; id?: string } = {},
): AuthenticatedActor {
  const twoFactorVerified = options.twoFactorVerified ?? role === "ADMIN";
  const id = options.id ?? `${role.toLowerCase()}-1`;
  return {
    sessionId: "sessao-teste",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: twoFactorVerified ? NOW : null,
    user: {
      id,
      name: "Ator Teste",
      email: `${id}@juliapontes.test`,
      passwordHash: null,
      emailVerifiedAt: NOW,
      role,
      preferredLocale: options.locale ?? "pt",
      phone: null,
      birthDate: null,
      guardianName: null,
      guardianEmail: null,
      guardianConsentAt: null,
      acceptedTermsAt: NOW,
      marketingConsentAt: null,
      anonymizedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
  };
}

const ADMIN = makeActor("ADMIN");
const ADMIN_IT = makeActor("ADMIN", { locale: "it", id: "admin-it" });
const ADMIN_NO_2FA = makeActor("ADMIN", { twoFactorVerified: false });
const EDITOR = makeActor("EDITOR");
const STUDENT = makeActor("STUDENT");

function bookingRecord(overrides: Partial<PrivateLessonBookingRecord> = {}): PrivateLessonBookingRecord {
  return {
    id: BOOKING_ID,
    studentUserId: STUDENT_USER_ID,
    studentName: "Maria Rossi",
    studentEmail: "maria@juliapontes.test",
    discipline: "ITALIAN",
    startsAt: new Date("2026-12-29T14:00:00.000Z"),
    endsAt: new Date("2026-12-29T15:00:00.000Z"),
    studentTimezone: "America/Sao_Paulo",
    status: "CONFIRMED",
    holdExpiresAt: null,
    meetingProvider: "ZOOM",
    meetingJoinUrl: null,
    meetingExternalId: null,
    googleCalendarEventId: null,
    studentNotes: null,
    idempotencyKey: "idem-agenda-1",
    rescheduledFromBookingId: null,
    canceledAt: null,
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
    updatedAt: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function liveClassRecord(overrides: Partial<LiveClassRecord> = {}): LiveClassRecord {
  return {
    id: LIVE_CLASS_ID,
    titlePt: "Aula aberta: pronúncia",
    titleIt: "Lezione aperta: pronuncia",
    descriptionPt: "Encontro ao vivo.",
    descriptionIt: "Incontro dal vivo.",
    startsAt: new Date("2027-01-02T22:30:00.000Z"),
    endsAt: new Date("2027-01-02T23:59:00.000Z"),
    meetingProvider: "ZOOM",
    meetingUrl: "https://zoom.us/j/123456789",
    maxSeats: 30,
    enrolledCount: 0,
    productId: null,
    status: "PUBLISHED",
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    links: [],
    ...overrides,
  };
}

function pendingSubmission(overrides: Partial<PendingSubmissionRecord> = {}): PendingSubmissionRecord {
  return {
    id: SUBMISSION_ID,
    assignmentTitlePt: "Redação 3",
    assignmentTitleIt: "Tema 3",
    studentName: "Maria Rossi",
    // + 7 dias (default) = 2026-12-31T12:00:00.000Z, dentro de RANGE e no futuro em relação a NOW.
    submittedAt: new Date("2026-12-24T12:00:00.000Z"),
    ...overrides,
  };
}

function gcalEvent(overrides: Partial<ExternalCalendarEvent> = {}): ExternalCalendarEvent {
  return {
    id: "gcal-evt-1",
    title: "Reunião do Circolo",
    startsAt: new Date("2026-12-30T15:00:00.000Z"),
    endsAt: new Date("2026-12-30T16:00:00.000Z"),
    htmlLink: "https://www.google.com/calendar/event?eid=abc",
    ...overrides,
  };
}

function makeCalendarPort(overrides: Partial<CalendarProviderPort> = {}): CalendarProviderPort {
  return {
    isConfigured: () => true,
    listBusyIntervals: vi.fn(async () => ok([])),
    createCalendarEvent: vi.fn(async () => ok({ eventId: "gcal-1", googleMeetUrl: null })),
    deleteCalendarEvent: vi.fn(async () => ok(undefined)),
    listCalendarEvents: vi.fn(async () => ok([gcalEvent()])),
    ...overrides,
  };
}

function makeLogger() {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

function makeService(overrides: Partial<AgendaServiceDeps> = {}) {
  const deps: AgendaServiceDeps = {
    bookingService: { listAdminBookingsInRange: vi.fn(async () => ok([bookingRecord()])) },
    liveClassesRepo: {
      listLiveClassesInRange: vi.fn(async (): Promise<readonly LiveClassRecord[]> => [liveClassRecord()]),
    },
    agendaRepo: {
      listPendingSubmissions: vi.fn(async () => [pendingSubmission()]),
      getGeneralSettingsValue: vi.fn(async () => undefined),
    },
    calendarPort: makeCalendarPort(),
    clock: { now: () => NOW },
    logger: makeLogger(),
    ...overrides,
  };
  return { service: new AgendaService(deps), deps };
}

describe("domain/admin/agenda — computeCorrectionDueDate", () => {
  it("calcula o vencimento como submissão + X dias (ms)", () => {
    const submittedAt = new Date("2026-12-20T10:00:00.000Z");
    expect(computeCorrectionDueDate(submittedAt, 7).toISOString()).toBe("2026-12-27T10:00:00.000Z");
    expect(computeCorrectionDueDate(submittedAt, 1).toISOString()).toBe("2026-12-21T10:00:00.000Z");
    expect(computeCorrectionDueDate(submittedAt, 90).toISOString()).toBe("2027-03-20T10:00:00.000Z");
  });
});

describe("AgendaService — getAgendaEvents (Estúdio IA v3 · Fase D3)", () => {
  it("exige admin:access_studio (sem ator → 401; STUDENT → 403; ADMIN sem 2FA → TWO_FACTOR_REQUIRED) sem consultar fontes", async () => {
    const cases = [
      [null, "UNAUTHORIZED", 401],
      [STUDENT, "FORBIDDEN", 403],
      [ADMIN_NO_2FA, "TWO_FACTOR_REQUIRED", 403],
    ] as const;

    for (const [actor, code, httpStatus] of cases) {
      const { service, deps } = makeService();
      const res = await service.getAgendaEvents(actor, RANGE);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe(code);
        expect(res.error.httpStatus).toBe(httpStatus);
      }
      expect(deps.bookingService.listAdminBookingsInRange).not.toHaveBeenCalled();
      expect(deps.liveClassesRepo.listLiveClassesInRange).not.toHaveBeenCalled();
      expect(deps.agendaRepo.listPendingSubmissions).not.toHaveBeenCalled();
      expect(deps.calendarPort.listCalendarEvents).not.toHaveBeenCalled();
    }
  });

  it("recusa intervalo inválido (data malformada ou fim antes do início) com VALIDATION_ERROR 400", async () => {
    for (const range of [
      { fromIso: "não-é-data", toIso: RANGE.toIso },
      { fromIso: RANGE.fromIso, toIso: "lixo" },
      { fromIso: RANGE.toIso, toIso: RANGE.fromIso },
    ]) {
      const { service, deps } = makeService();
      const res = await service.getAgendaEvents(ADMIN, range);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("VALIDATION_ERROR");
        expect(res.error.httpStatus).toBe(400);
        expect(res.error.messageKey).toBe("adminStudio.agenda.errors.invalidRange");
      }
      expect(deps.bookingService.listAdminBookingsInRange).not.toHaveBeenCalled();
      expect(deps.liveClassesRepo.listLiveClassesInRange).not.toHaveBeenCalled();
      expect(deps.agendaRepo.listPendingSubmissions).not.toHaveBeenCalled();
    }
  });

  it("compõe os 4 kinds (LESSON_101, LIVE_CLASS, CORRECTION_DUE, GOOGLE_CALENDAR) ordenados por startsAt", async () => {
    const { service, deps } = makeService();

    const res = await service.getAgendaEvents(ADMIN, RANGE);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data).toEqual([
      {
        id: `lesson101:${BOOKING_ID}`,
        kind: "LESSON_101",
        title: "Maria Rossi",
        startsAt: "2026-12-29T14:00:00.000Z",
        endsAt: "2026-12-29T15:00:00.000Z",
        href: "/admin/ensino/aulas-101",
      },
      {
        id: "google-calendar:gcal-evt-1",
        kind: "GOOGLE_CALENDAR",
        title: "Reunião do Circolo",
        startsAt: "2026-12-30T15:00:00.000Z",
        endsAt: "2026-12-30T16:00:00.000Z",
        href: "https://www.google.com/calendar/event?eid=abc",
      },
      {
        id: `correction:${SUBMISSION_ID}`,
        kind: "CORRECTION_DUE",
        title: "Maria Rossi — Redação 3",
        startsAt: "2026-12-31T12:00:00.000Z",
        href: "/admin/ensino/correcoes",
      },
      {
        id: `live-class:${LIVE_CLASS_ID}`,
        kind: "LIVE_CLASS",
        title: "Aula aberta: pronúncia",
        startsAt: "2027-01-02T22:30:00.000Z",
        endsAt: "2027-01-02T23:59:00.000Z",
        href: "/admin/ensino/aulas-ao-vivo",
      },
    ]);
    expect(res.data.find((e) => e.kind === "CORRECTION_DUE")?.overdue).toBeUndefined();

    expect(deps.bookingService.listAdminBookingsInRange).toHaveBeenCalledWith(
      ADMIN,
      RANGE.fromIso,
      RANGE.toIso,
    );
    expect(deps.liveClassesRepo.listLiveClassesInRange).toHaveBeenCalledWith(
      new Date(RANGE.fromIso),
      new Date(RANGE.toIso),
    );
    expect(deps.calendarPort.listCalendarEvents).toHaveBeenCalledWith({
      fromUtc: new Date(RANGE.fromIso),
      toUtc: new Date(RANGE.toIso),
    });
  });

  it("calcula o vencimento com o default de 7 dias e descarta submissões com due fora do intervalo", async () => {
    const agendaRepo: AgendaRepositoryPort = {
      listPendingSubmissions: vi.fn(async () => [
        pendingSubmission({ id: "dentro", submittedAt: new Date("2026-12-24T12:00:00.000Z") }),
        pendingSubmission({ id: "fora", submittedAt: new Date("2026-12-10T12:00:00.000Z") }),
      ]),
      getGeneralSettingsValue: vi.fn(async () => undefined),
    };
    const { service } = makeService({ agendaRepo });

    const res = await service.getAgendaEvents(ADMIN, RANGE);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(
      res.data.filter((e) => e.kind === "CORRECTION_DUE").map((e) => [e.id, e.startsAt]),
    ).toEqual([["correction:dentro", "2026-12-31T12:00:00.000Z"]]);
  });

  it("usa o prazo persistido no setting Gerais (ex.: 10 dias)", async () => {
    const agendaRepo: AgendaRepositoryPort = {
      listPendingSubmissions: vi.fn(async () => [
        pendingSubmission({ submittedAt: new Date("2026-12-21T09:00:00.000Z") }),
      ]),
      getGeneralSettingsValue: vi.fn(async () => ({ correctionDeadlineDays: 10 })),
    };
    const { service } = makeService({ agendaRepo });

    const res = await service.getAgendaEvents(ADMIN, RANGE);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const due = res.data.find((e) => e.kind === "CORRECTION_DUE");
    // 2026-12-21T09:00Z + 10 dias = 2026-12-31T09:00Z (com o default 7 seria 28/12, também no range — por isso o horário prova os 10 dias).
    expect(due?.startsAt).toBe("2026-12-31T09:00:00.000Z");
  });

  it("marca overdue quando due < now e omite a marca quando o vencimento está no futuro", async () => {
    const agendaRepo: AgendaRepositoryPort = {
      listPendingSubmissions: vi.fn(async () => [
        pendingSubmission({ id: "atrasada", submittedAt: new Date("2026-12-20T12:00:00.000Z") }),
        pendingSubmission({ id: "futura", submittedAt: new Date("2026-12-26T12:00:00.000Z") }),
      ]),
      getGeneralSettingsValue: vi.fn(async () => undefined),
    };
    const { service } = makeService({ agendaRepo });

    const res = await service.getAgendaEvents(ADMIN, WIDE_RANGE);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const events = res.data.filter((e) => e.kind === "CORRECTION_DUE");
    expect(events.map((e) => [e.id, e.startsAt, e.overdue])).toEqual([
      ["correction:atrasada", "2026-12-27T12:00:00.000Z", true],
      ["correction:futura", "2027-01-02T12:00:00.000Z", undefined],
    ]);
    expect(events[0]?.overdue).toBe(true);
    expect(events[1]?.overdue).toBeUndefined();
  });

  it("traduz títulos conforme o locale do ator (it)", async () => {
    const { service } = makeService();

    const res = await service.getAgendaEvents(ADMIN_IT, RANGE);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.find((e) => e.kind === "LIVE_CLASS")?.title).toBe("Lezione aperta: pronuncia");
    expect(res.data.find((e) => e.kind === "CORRECTION_DUE")?.title).toBe("Maria Rossi — Tema 3");
  });

  it("falha do Google (Result err) vira lista vazia de GOOGLE_CALENDAR + log warn, sem quebrar a agenda", async () => {
    const logger = makeLogger();
    const calendarPort = makeCalendarPort({
      listCalendarEvents: vi.fn(async () =>
        err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable")),
      ),
    });
    const { service } = makeService({ calendarPort, logger });

    const res = await service.getAgendaEvents(ADMIN, RANGE);

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.some((e) => e.kind === "GOOGLE_CALENDAR")).toBe(false);
      expect(res.data).toHaveLength(3);
    }
    expect(logger.warn).toHaveBeenCalledWith(
      "agenda.google_calendar_unavailable",
      expect.objectContaining({ code: "EXTERNAL_PROVIDER_ERROR", httpStatus: 502 }),
    );
  });

  it("exceção/timeout do Google também vira lista vazia + log warn", async () => {
    const logger = makeLogger();
    const calendarPort = makeCalendarPort({
      listCalendarEvents: vi.fn(async () => {
        throw new Error("timeout");
      }),
    });
    const { service } = makeService({ calendarPort, logger });

    const res = await service.getAgendaEvents(ADMIN, RANGE);

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.some((e) => e.kind === "GOOGLE_CALENDAR")).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      "agenda.google_calendar_unavailable",
      expect.objectContaining({ error: "timeout" }),
    );
  });

  it("não consulta o Google quando a integração não está configurada", async () => {
    const listCalendarEvents = vi.fn(async () => ok([gcalEvent()]));
    const calendarPort = makeCalendarPort({ isConfigured: () => false, listCalendarEvents });
    const { service } = makeService({ calendarPort });

    const res = await service.getAgendaEvents(ADMIN, RANGE);

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.some((e) => e.kind === "GOOGLE_CALENDAR")).toBe(false);
    expect(listCalendarEvents).not.toHaveBeenCalled();
  });

  it("ignora o Google quando o adaptador não implementa listCalendarEvents", async () => {
    const calendarPort = makeCalendarPort({ listCalendarEvents: undefined });
    const { service } = makeService({ calendarPort });

    const res = await service.getAgendaEvents(ADMIN, RANGE);

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.some((e) => e.kind === "GOOGLE_CALENDAR")).toBe(false);
  });

  it("evento do Google sem htmlLink/endsAt fica sem href e sem endsAt", async () => {
    const calendarPort = makeCalendarPort({
      listCalendarEvents: vi.fn(async () => ok([gcalEvent({ endsAt: null, htmlLink: null })])),
    });
    const { service } = makeService({ calendarPort });

    const res = await service.getAgendaEvents(ADMIN, RANGE);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const event = res.data.find((e) => e.kind === "GOOGLE_CALENDAR");
    expect(event).toEqual({
      id: "google-calendar:gcal-evt-1",
      kind: "GOOGLE_CALENDAR",
      title: "Reunião do Circolo",
      startsAt: "2026-12-30T15:00:00.000Z",
    });
    expect(event?.href).toBeUndefined();
    expect(event?.endsAt).toBeUndefined();
  });

  it("EDITOR (admin:access_studio sem booking:manage_schedule/lms:grade_assignments) não recebe as fontes restritas", async () => {
    const { service, deps } = makeService();

    const res = await service.getAgendaEvents(EDITOR, RANGE);

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual([]);
    expect(deps.bookingService.listAdminBookingsInRange).not.toHaveBeenCalled();
    expect(deps.liveClassesRepo.listLiveClassesInRange).not.toHaveBeenCalled();
    expect(deps.agendaRepo.listPendingSubmissions).not.toHaveBeenCalled();
    expect(deps.calendarPort.listCalendarEvents).not.toHaveBeenCalled();
  });

  it("propaga erro inesperado da fonte de Aulas 101 (não esconde falha de banco)", async () => {
    const bookingService = {
      listAdminBookingsInRange: vi.fn(async () =>
        err(createAppError("INTERNAL_ERROR", 500, "errors.unavailable")),
      ),
    };
    const { service } = makeService({ bookingService });

    const res = await service.getAgendaEvents(ADMIN, RANGE);

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("INTERNAL_ERROR");
  });

  it("usa studentEmail como título quando o nome do aluno não vem no registro", async () => {
    const bookingService = {
      listAdminBookingsInRange: vi.fn(async () =>
        ok([bookingRecord({ studentName: undefined, studentEmail: "maria@juliapontes.test" })]),
      ),
    };
    const { service } = makeService({ bookingService });

    const res = await service.getAgendaEvents(ADMIN, RANGE);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.find((e) => e.kind === "LESSON_101")?.title).toBe("maria@juliapontes.test");
  });
});
