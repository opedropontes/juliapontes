import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BookingService } from "@/application/booking/booking.service";
import { OutboxProcessorService } from "@/application/notifications/outbox-processor.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { GoogleCalendarAdapter } from "@/infrastructure/booking/google-calendar.adapter";
import { PgBookingRepository } from "@/infrastructure/booking/pg-booking.repository";
import { CompositeVideoMeetingAdapter } from "@/infrastructure/booking/zoom-meeting.adapter";
import { PgCatalogBillingRepository } from "@/infrastructure/billing/pg-catalog-billing.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  availabilityBlocks,
  availabilityRules,
  lessonCreditLedger,
  outboxJobs,
  privateLessonBookings,
  users,
} from "@/infrastructure/db/schema";
import { seedInitialBookingSchedule } from "@/infrastructure/db/seed-booking";
import { ResendEmailAdapter } from "@/infrastructure/email/resend-email.adapter";
import { createLogger } from "@/infrastructure/logging/logger";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL + btree_gist — Módulos booking & notifications (STRIDE §1.4)",
  () => {
    const createdUserIds: string[] = [];
    const createdBookingIds: string[] = [];
    const createdRuleIds: string[] = [];
    const createdBlockIds: string[] = [];
    const backlogJobIds: string[] = [];

    function createStack(fixedNow = new Date("2027-01-10T10:00:00.000Z")) {
      const repo = new PgBookingRepository(databaseUrl!);
      const defaultPolicy = {
        defaultMeetingProvider: "ZOOM" as const,
        rescheduleMinHours: 24,
        minLeadHours: 6,
        fallbackMeetingUrl: null,
      };
      const calendarPort = new GoogleCalendarAdapter({
        clientId: undefined,
        clientSecret: undefined,
        refreshToken: undefined,
        calendarId: undefined,
        isProductionHttps: false,
      });
      const videoMeetingPort = new CompositeVideoMeetingAdapter({
        zoomConfig: {
          accountId: undefined,
          clientId: undefined,
          clientSecret: undefined,
          isProductionHttps: false,
        },
        calendarPort,
      });
      const emailPort = new ResendEmailAdapter({
        apiKey: undefined,
        fromAddress: "Júlia Pontes <noreply@juliapontes.test>",
        isProductionHttps: false,
      });
      const clock = { now: () => fixedNow };
      const logger = createLogger({ level: "debug", sink: () => undefined });
      const outboxProcessor = new OutboxProcessorService({
        repo,
        videoMeetingPort,
        emailPort,
        billingEmailPort: emailPort,
        orderPaidNotifications: new PgCatalogBillingRepository(databaseUrl!),
        clock,
        appUrl: "http://localhost:3001",
        defaultPolicy,
        logger,
      });
      const bookingService = new BookingService({
        repo,
        calendarPort,
        videoMeetingPort,
        outboxProcessor,
        cipher: new AesSecretCipherAdapter({
          encryptionKey: "dev_only_booking_encryption_key_min_32_chars",
          sessionSecret: "dev_only_booking_session_secret_min_32_chars",
        }),
        clock,
        defaultPolicy,
        logger,
      });

      return { repo, bookingService, outboxProcessor };
    }

    async function createActor(
      suffix: string,
      role: UserRole = "STUDENT",
      twoFactorVerified = false,
      initialCredits = 0,
    ): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const userId = generateUuidV7();
      const email = `booking-int-${suffix}-${Date.now()}@juliapontes.test`;
      await db.insert(users).values({
        id: userId,
        name: `Usuario Booking ${suffix}`,
        email,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(userId);

      if (initialCredits > 0) {
        await db.insert(lessonCreditLedger).values({
          id: generateUuidV7(),
          userId,
          delta: initialCredits,
          reason: "CREDIT_PURCHASE",
          referenceId: generateUuidV7(),
        });
      }

      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: twoFactorVerified,
        twoFactorVerifiedAt: twoFactorVerified ? now : null,
        user: {
          id: userId,
          name: `Usuario Booking ${suffix}`,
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

    beforeAll(async () => {
      if (!databaseUrl) return;
      await seedInitialBookingSchedule(databaseUrl);
    });

    afterAll(async () => {
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        if (createdBookingIds.length > 0) {
          for (const bId of createdBookingIds) {
            await db
              .delete(outboxJobs)
              .where(eq(outboxJobs.dedupeKey, `meeting:create:${bId}`));
            await db
              .delete(outboxJobs)
              .where(eq(outboxJobs.dedupeKey, `meeting:cancel:${bId}`));
            await db
              .delete(outboxJobs)
              .where(eq(outboxJobs.dedupeKey, `reminder:REMINDER_24H:${bId}`));
            await db
              .delete(outboxJobs)
              .where(eq(outboxJobs.dedupeKey, `reminder:REMINDER_1H:${bId}`));
            await db.delete(outboxJobs).where(eq(outboxJobs.dedupeKey, `email:CANCELED:${bId}`));
          }
        }
        if (backlogJobIds.length > 0) {
          await db.delete(outboxJobs).where(inArray(outboxJobs.id, backlogJobIds));
        }
        if (createdRuleIds.length > 0) {
          await db.delete(availabilityRules).where(inArray(availabilityRules.id, createdRuleIds));
        }
        if (createdBlockIds.length > 0) {
          await db
            .delete(availabilityBlocks)
            .where(inArray(availabilityBlocks.id, createdBlockIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
          await db
            .delete(privateLessonBookings)
            .where(inArray(privateLessonBookings.studentUserId, createdUserIds));
          await db
            .delete(lessonCreditLedger)
            .where(inArray(lessonCreditLedger.userId, createdUserIds));
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
      }
      await closeDb();
    });

    it("impede double-booking físico (23P01), evita gasto duplo de créditos, aplica anti-IDOR, regra 24h e outbox", async () => {
      // Usa segunda-feira distante (2028-02-07) para jamais colidir com reservas reais
      const baseNow = new Date("2028-02-01T12:00:00.000Z");
      const { repo, bookingService } = createStack(baseNow);

      const studentA = await createActor("a", "STUDENT", false, 2);
      const studentB = await createActor("b", "STUDENT", false, 2);
      const singleCreditStudent = await createActor("single", "STUDENT", false, 1);
      const adminNo2fa = await createActor("admin-no2fa", "ADMIN", false);
      const admin2fa = await createActor("admin-2fa", "ADMIN", true);

      // 0. Backlog FIFO antigo (e-mails ORDER_PAID de checkouts anteriores, mais antigos que
      //    o job desta reserva): sem dreno direcionado o CREATE_MEETING_LINK ficaria faminto.
      const { db: seedDb } = getDb(databaseUrl!);
      for (let i = 0; i < 6; i += 1) {
        const backlogId = generateUuidV7();
        backlogJobIds.push(backlogId);
        await seedDb.insert(outboxJobs).values({
          id: backlogId,
          jobType: "SEND_EMAIL",
          dedupeKey: `regression:booking-backlog:${backlogId}`,
          payloadJson: { kind: "ORDER_PAID", orderId: generateUuidV7(), locale: "pt" },
          nextRunAt: new Date(`2020-01-01T00:00:0${i}.000Z`),
        });
      }

      // 1. Concorrência: dois alunos disputam exatamente o mesmo slot (seg 2028-02-07 09:00 BRT = 12:00Z)
      const contestedSlot = "2028-02-07T12:00:00.000Z";
      const [resA, resB] = await Promise.all([
        bookingService.reserveLesson(studentA, {
          startAtUtc: contestedSlot,
          durationMinutes: 60,
          discipline: "ITALIAN",
          studentTimezone: "America/Sao_Paulo",
          idempotencyKey: generateUuidV7(),
          locale: "pt",
        }),
        bookingService.reserveLesson(studentB, {
          startAtUtc: contestedSlot,
          durationMinutes: 60,
          discipline: "ITALIAN",
          studentTimezone: "America/Sao_Paulo",
          idempotencyKey: generateUuidV7(),
          locale: "pt",
        }),
      ]);

      const winners = [resA, resB].filter((r) => r.ok);
      const losers = [resA, resB].filter((r) => !r.ok);
      expect(winners.length).toBe(1);
      expect(losers.length).toBe(1);
      expect(losers[0] && !losers[0].ok && losers[0].error.httpStatus === 409).toBe(true);

      const wonBooking = winners[0] && winners[0].ok ? winners[0].data.booking : null;
      expect(wonBooking).not.toBeNull();
      if (!wonBooking) return;
      createdBookingIds.push(wonBooking.id);

      // Outbox processou imediatamente e preencheu o link da sala + eventId
      expect(wonBooking.meetingJoinUrl).toContain("https://zoom.us/j/");
      expect(wonBooking.googleCalendarEventId).toBeTruthy();

      const loserActor = resA.ok ? studentB : studentA;
      expect(await repo.getCreditBalance(loserActor.user.id)).toBe(2);

      // 2. Concorrência de créditos: 1 crédito tentando reservar 2 horários distintos em paralelo
      const [c1, c2] = await Promise.all([
        bookingService.reserveLesson(singleCreditStudent, {
          startAtUtc: "2028-02-07T13:15:00.000Z", // 10:15 BRT
          durationMinutes: 60,
          discipline: "PORTUGUESE",
          studentTimezone: "America/Sao_Paulo",
          idempotencyKey: generateUuidV7(),
          locale: "pt",
        }),
        bookingService.reserveLesson(singleCreditStudent, {
          startAtUtc: "2028-02-09T12:00:00.000Z", // qua 09:00 BRT
          durationMinutes: 60,
          discipline: "PORTUGUESE",
          studentTimezone: "America/Sao_Paulo",
          idempotencyKey: generateUuidV7(),
          locale: "pt",
        }),
      ]);
      const singleWins = [c1, c2].filter((r) => r.ok);
      const singleFails = [c1, c2].filter((r) => !r.ok);
      expect(singleWins.length).toBe(1);
      expect(singleFails.length).toBe(1);
      expect(
        singleFails[0] && !singleFails[0].ok && singleFails[0].error.code === "INSUFFICIENT_CREDITS",
      ).toBe(true);
      if (singleWins[0]?.ok) createdBookingIds.push(singleWins[0].data.booking.id);

      // 3. Anti-IDOR: aluno perdedor não pode cancelar nem reagendar a reserva do vencedor
      const idorCancel = await bookingService.cancelLesson(loserActor, wonBooking.id, {
        locale: "pt",
      });
      expect(!idorCancel.ok && idorCancel.error.httpStatus === 404).toBe(true);

      // 4. Regra 24h: tentativa de cancelar a menos de 24h falha com 422 RESCHEDULE_WINDOW_CLOSED
      const lateClockStack = createStack(new Date("2028-02-07T00:00:00.000Z")); // falta 12h
      const winnerActor = resA.ok ? studentA : studentB;
      const lateCancel = await lateClockStack.bookingService.cancelLesson(
        winnerActor,
        wonBooking.id,
        { locale: "pt" },
      );
      expect(!lateCancel.ok && lateCancel.error.code === "RESCHEDULE_WINDOW_CLOSED").toBe(true);

      // 5. Reagendamento >= 24h move para novo horário sem cobrar crédito extra
      const rescheduled = await bookingService.rescheduleLesson(winnerActor, wonBooking.id, {
        newStartAtUtc: "2028-02-08T17:00:00.000Z", // ter 14:00 BRT
        studentTimezone: "America/Sao_Paulo",
        locale: "pt",
      });
      expect(rescheduled.ok).toBe(true);
      if (!rescheduled.ok) return;
      createdBookingIds.push(rescheduled.data.booking.id);
      expect(rescheduled.data.creditBalance).toBe(1);
      expect(rescheduled.data.booking.rescheduledFromBookingId).toBe(wonBooking.id);

      // 6. Cancelamento >= 24h devolve +1 crédito ao saldo (volta para 2)
      const canceled = await bookingService.cancelLesson(
        winnerActor,
        rescheduled.data.booking.id,
        { reason: "Imprevisto pessoal", locale: "pt" },
      );
      expect(canceled.ok).toBe(true);
      if (canceled.ok) {
        expect(canceled.data.creditBalance).toBe(2);
      }

      // 7. Admin RBAC + 2FA em /admin/agenda + audit_logs
      const blockedAdmin = await bookingService.getAdminScheduleOverview(adminNo2fa);
      expect(!blockedAdmin.ok && blockedAdmin.error.code === "TWO_FACTOR_REQUIRED").toBe(true);

      const newRule = await bookingService.addAvailabilityRule(admin2fa, {
        weekday: 6,
        startTimeLocal: "10:00",
        endTimeLocal: "12:00",
        timezone: "America/Sao_Paulo",
        slotDurationMinutes: 60,
        bufferMinutes: 15,
      });
      expect(newRule.ok).toBe(true);
      if (newRule.ok) createdRuleIds.push(newRule.data.id);

      const newBlock = await bookingService.addAvailabilityBlock(admin2fa, {
        startsAt: "2028-02-20T00:00:00.000Z",
        endsAt: "2028-02-21T00:00:00.000Z",
        reason: "Feriado teste",
      });
      expect(newBlock.ok).toBe(true);
      if (newBlock.ok) createdBlockIds.push(newBlock.data.id);

      const { db } = getDb(databaseUrl!);
      const adminAudits = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.actorUserId, admin2fa.user.id));
      expect(adminAudits.length).toBeGreaterThanOrEqual(2);
    });
  },
);
