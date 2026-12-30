import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AgendaService } from "@/application/admin/agenda.service";
import { BookingService } from "@/application/booking/booking.service";
import type { ExternalCalendarEvent } from "@/domain/booking/types";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import type { CalendarProviderPort } from "@/domain/ports/booking.ports";
import { ok } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAgendaRepository } from "@/infrastructure/admin/pg-agenda.repository";
import { PgBookingRepository } from "@/infrastructure/booking/pg-booking.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  assignmentSubmissions,
  liveClasses,
  privateLessonBookings,
  users,
} from "@/infrastructure/db/schema";
import { seedInitialCatalog } from "@/infrastructure/db/seed-catalog";
import { SEED_LMS_IDS, seedInitialLms } from "@/infrastructure/db/seed-lms";
import { createLogger } from "@/infrastructure/logging/logger";
import { PgLiveClassesRepository } from "@/infrastructure/teaching/pg-live-classes.repository";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Agenda do Estúdio (Fase D3: range de Aulas 101, Aulas Ao Vivo e correções)",
  () => {
    const NOW = new Date("2026-12-30T12:00:00.000Z");
    const FROM = new Date("2026-12-28T03:00:00.000Z");
    const TO = new Date("2027-01-04T02:59:59.999Z");
    const createdUserIds: string[] = [];
    const createdBookingIds: string[] = [];
    const createdLiveClassIds: string[] = [];
    const logger = createLogger({ level: "debug", sink: () => undefined });

    async function createActor(
      suffix: string,
      role: UserRole,
      twoFactorVerified = role === "ADMIN",
    ): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7();
      const email = `agenda-int-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@juliapontes.test`;
      const name = `Usuario Agenda ${suffix}`;
      await db.insert(users).values({
        id,
        name,
        email,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(id);
      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: role === "ADMIN",
        twoFactorVerifiedAt: twoFactorVerified ? now : null,
        user: {
          id,
          name,
          email,
          passwordHash: null,
          emailVerifiedAt: now,
          role,
          preferredLocale: "pt",
          phone: null,
          birthDate: null,
          guardianName: null,
          guardianEmail: null,
          guardianConsentAt: null,
          acceptedTermsAt: now,
          marketingConsentAt: null,
          anonymizedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      };
    }

    async function insertBooking(
      studentUserId: string,
      startsAt: Date,
      endsAt: Date,
    ): Promise<string> {
      const { db } = getDb(databaseUrl!);
      const id = generateUuidV7();
      await db.insert(privateLessonBookings).values({
        id,
        studentUserId,
        discipline: "ITALIAN",
        startsAt,
        endsAt,
        slotRange: `["${startsAt.toISOString()}","${endsAt.toISOString()}")`,
        studentTimezone: "America/Sao_Paulo",
        status: "CONFIRMED",
        meetingProvider: "ZOOM",
        idempotencyKey: `agenda-int-${id}`,
        createdAt: NOW,
        updatedAt: NOW,
      });
      createdBookingIds.push(id);
      return id;
    }

    async function insertLiveClass(
      startsAt: Date,
      endsAt: Date,
      options: { deletedAt?: Date | null; titlePt?: string } = {},
    ): Promise<string> {
      const { db } = getDb(databaseUrl!);
      const id = generateUuidV7();
      await db.insert(liveClasses).values({
        id,
        titlePt: options.titlePt ?? "Aula ao vivo de integração",
        titleIt: "Lezione dal vivo di integrazione",
        startsAt,
        endsAt,
        meetingProvider: "ZOOM",
        status: "PUBLISHED",
        deletedAt: options.deletedAt ?? null,
      });
      createdLiveClassIds.push(id);
      return id;
    }

    beforeAll(async () => {
      if (!databaseUrl) return;
      await seedInitialCatalog(databaseUrl);
      await seedInitialLms(databaseUrl);
    });

    afterAll(async () => {
      if (!databaseUrl) return;
      const { db } = getDb(databaseUrl);
      if (createdLiveClassIds.length > 0) {
        await db.delete(liveClasses).where(inArray(liveClasses.id, createdLiveClassIds));
      }
      if (createdUserIds.length > 0) {
        await db
          .delete(assignmentSubmissions)
          .where(inArray(assignmentSubmissions.userId, createdUserIds));
        await db
          .delete(privateLessonBookings)
          .where(inArray(privateLessonBookings.studentUserId, createdUserIds));
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await closeDb();
    });

    it("listAdminBookingsInRange aplica starts_at BETWEEN (inclusivo), ordena por starts_at e hidrata o aluno", async () => {
      const student = await createActor("bookings", "STUDENT");
      const inRangeEarly = await insertBooking(
        student.user.id,
        new Date("2026-12-29T14:00:00.000Z"),
        new Date("2026-12-29T15:00:00.000Z"),
      );
      const inRangeLate = await insertBooking(
        student.user.id,
        new Date("2027-01-02T10:00:00.000Z"),
        new Date("2027-01-02T11:00:00.000Z"),
      );
      const atBoundary = await insertBooking(
        student.user.id,
        FROM,
        new Date(FROM.getTime() + 3_600_000),
      );
      const outside = await insertBooking(
        student.user.id,
        new Date("2027-01-10T10:00:00.000Z"),
        new Date("2027-01-10T11:00:00.000Z"),
      );

      const repo = new PgBookingRepository(databaseUrl!);
      const list = await repo.listAdminBookingsInRange(FROM, TO);
      const ids = list.filter((b) => createdBookingIds.includes(b.id)).map((b) => b.id);

      // Ordenado por starts_at: boundary (28/12) → early (29/12) → late (02/01); fora do range excluído.
      expect(ids).toEqual([atBoundary, inRangeEarly, inRangeLate]);
      expect(ids).not.toContain(outside);
      const hydrated = list.find((b) => b.id === inRangeEarly);
      expect(hydrated?.studentName).toBe("Usuario Agenda bookings");
      expect(hydrated?.studentEmail).toContain("agenda-int-bookings-");
    });

    it("listLiveClassesInRange devolve só Aulas Ao Vivo não excluídas com starts_at no intervalo e hidrata os vínculos", async () => {
      const inside = await insertLiveClass(
        new Date("2027-01-02T22:30:00.000Z"),
        new Date("2027-01-02T23:59:00.000Z"),
        { titlePt: "Ao vivo dentro do range" },
      );
      const deleted = await insertLiveClass(
        new Date("2027-01-03T22:30:00.000Z"),
        new Date("2027-01-03T23:59:00.000Z"),
        { deletedAt: NOW },
      );
      const outside = await insertLiveClass(
        new Date("2027-02-10T22:30:00.000Z"),
        new Date("2027-02-10T23:59:00.000Z"),
      );

      const repo = new PgLiveClassesRepository(databaseUrl!);
      const list = await repo.listLiveClassesInRange(FROM, TO);
      const ids = list.map((l) => l.id).filter((id) => createdLiveClassIds.includes(id));

      expect(ids).toEqual([inside]);
      expect(ids).not.toContain(deleted);
      expect(ids).not.toContain(outside);
      const record = list.find((l) => l.id === inside);
      expect(record?.titlePt).toBe("Ao vivo dentro do range");
      expect(record?.links).toEqual([]);
    });

    it("listPendingSubmissions traz só SUBMITTED com graded_at nulo, ordenadas por submitted_at, com título e aluno", async () => {
      const { db } = getDb(databaseUrl!);
      const student = await createActor("submissions", "STUDENT");
      const olderId = generateUuidV7();
      const newerId = generateUuidV7();
      const gradedId = generateUuidV7();
      await db.insert(assignmentSubmissions).values([
        {
          id: newerId,
          assignmentId: SEED_LMS_IDS.ASSIGNMENT_IT_1,
          userId: student.user.id,
          status: "SUBMITTED",
          submittedAt: new Date("2026-12-24T12:00:00.000Z"),
          gradedAt: null,
        },
        {
          id: olderId,
          assignmentId: SEED_LMS_IDS.ASSIGNMENT_PT_1,
          userId: student.user.id,
          status: "SUBMITTED",
          submittedAt: new Date("2026-12-20T09:00:00.000Z"),
          gradedAt: null,
        },
        {
          id: gradedId,
          assignmentId: SEED_LMS_IDS.ASSIGNMENT_IT_1,
          userId: student.user.id,
          status: "GRADED",
          submittedAt: new Date("2026-12-18T09:00:00.000Z"),
          gradedAt: new Date("2026-12-19T09:00:00.000Z"),
          grade: "10",
        },
      ]);

      const repo = new PgAgendaRepository(databaseUrl!);
      const pending = (await repo.listPendingSubmissions()).filter(
        (p) => p.id === olderId || p.id === newerId || p.id === gradedId,
      );

      expect(pending.map((p) => p.id)).toEqual([olderId, newerId]);
      expect(pending[0]).toEqual({
        id: olderId,
        assignmentTitlePt: "Tarefa prática · Reescrita de parágrafo com clareza",
        assignmentTitleIt: "Compito pratico · Riscrittura di un paragrafo",
        studentName: "Usuario Agenda submissions",
        submittedAt: new Date("2026-12-20T09:00:00.000Z"),
      });
    });

    it("AgendaService.getAgendaEvents compõe 101, Ao Vivo, prazo de correção e Google Agenda com os repositórios reais", async () => {
      const { db } = getDb(databaseUrl!);
      const admin = await createActor("admin", "ADMIN");
      const student = await createActor("compose", "STUDENT");

      const bookingId = await insertBooking(
        student.user.id,
        new Date("2026-12-29T16:00:00.000Z"),
        new Date("2026-12-29T17:00:00.000Z"),
      );
      const liveClassId = await insertLiveClass(
        new Date("2027-01-02T22:30:00.000Z"),
        new Date("2027-01-02T23:59:00.000Z"),
        { titlePt: "Aula composta" },
      );
      const submissionId = generateUuidV7();
      await db.insert(assignmentSubmissions).values({
        id: submissionId,
        assignmentId: SEED_LMS_IDS.ASSIGNMENT_IT_1,
        userId: student.user.id,
        status: "SUBMITTED",
        // + 7 dias (prazo fixado no wrapper abaixo) = 2026-12-31T12:00:00.000Z (dentro do range, futuro).
        submittedAt: new Date("2026-12-24T12:00:00.000Z"),
        gradedAt: null,
      });

      const repo = new PgBookingRepository(databaseUrl!);
      const bookingService = new BookingService({
        repo,
        calendarPort: {} as never,
        videoMeetingPort: {} as never,
        outboxProcessor: {} as never,
        cipher: {} as never,
        clock: { now: () => NOW },
        defaultPolicy: {
          defaultMeetingProvider: "ZOOM",
          rescheduleMinHours: 24,
          minLeadHours: 6,
          fallbackMeetingUrl: null,
        },
        logger,
      });
      const realAgendaRepo = new PgAgendaRepository(databaseUrl!);
      const googleEvent: ExternalCalendarEvent = {
        id: "gcal-int-1",
        title: "Reunião do Circolo",
        startsAt: new Date("2026-12-30T15:00:00.000Z"),
        endsAt: new Date("2026-12-30T16:00:00.000Z"),
        htmlLink: "https://www.google.com/calendar/event?eid=gcal-int-1",
      };
      const calendarPort: CalendarProviderPort = {
        isConfigured: () => true,
        listBusyIntervals: vi.fn(async () => ok([])),
        createCalendarEvent: vi.fn(async () => ok({ eventId: "gcal-int-1", googleMeetUrl: null })),
        deleteCalendarEvent: vi.fn(async () => ok(undefined)),
        listCalendarEvents: vi.fn(async () => ok([googleEvent])),
      };
      const service = new AgendaService({
        bookingService,
        liveClassesRepo: new PgLiveClassesRepository(databaseUrl!),
        // Repos real de submissões + prazo fixado em 7 dias (o setting `general` é compartilhado
        // com outros testes de integração em paralelo).
        agendaRepo: {
          listPendingSubmissions: () => realAgendaRepo.listPendingSubmissions(),
          getGeneralSettingsValue: vi.fn(async () => ({ correctionDeadlineDays: 7 })),
        },
        calendarPort,
        clock: { now: () => NOW },
        logger,
      });

      const res = await service.getAgendaEvents(admin, {
        fromIso: FROM.toISOString(),
        toIso: TO.toISOString(),
      });

      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const mine = res.data.filter((event) =>
        [
          `lesson101:${bookingId}`,
          `live-class:${liveClassId}`,
          `correction:${submissionId}`,
          "google-calendar:gcal-int-1",
        ].includes(event.id),
      );

      expect(mine).toEqual([
        {
          id: `lesson101:${bookingId}`,
          kind: "LESSON_101",
          title: "Usuario Agenda compose",
          startsAt: "2026-12-29T16:00:00.000Z",
          endsAt: "2026-12-29T17:00:00.000Z",
          href: "/admin/ensino/aulas-101",
        },
        {
          id: "google-calendar:gcal-int-1",
          kind: "GOOGLE_CALENDAR",
          title: "Reunião do Circolo",
          startsAt: "2026-12-30T15:00:00.000Z",
          endsAt: "2026-12-30T16:00:00.000Z",
          href: "https://www.google.com/calendar/event?eid=gcal-int-1",
        },
        {
          id: `correction:${submissionId}`,
          kind: "CORRECTION_DUE",
          title:
            "Usuario Agenda compose — Tarefa prática · Sua apresentação pessoal em italiano",
          startsAt: "2026-12-31T12:00:00.000Z",
          href: "/admin/ensino/correcoes",
        },
        {
          id: `live-class:${liveClassId}`,
          kind: "LIVE_CLASS",
          title: "Aula composta",
          startsAt: "2027-01-02T22:30:00.000Z",
          endsAt: "2027-01-02T23:59:00.000Z",
          href: "/admin/ensino/aulas-ao-vivo",
        },
      ]);
      // A lista completa continua ordenada por startsAt.
      const sorted = [...res.data].sort(
        (a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id),
      );
      expect(res.data).toEqual(sorted);
    });
  },
);
