import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import type {
  AvailabilityBlockRecord,
  AvailabilityRuleRecord,
  BookingDiscipline,
  BookingPolicySettings,
  BookingStatus,
  CreditLedgerEntry,
  MeetingProvider,
  OutboxJobRecord,
  OutboxJobType,
  OutboxQueueSummary,
  PrivateLessonBookingRecord,
} from "@/domain/booking/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type {
  BookingRepositoryPort,
  CreateBookingAtomicInput,
  RescheduleBookingAtomicInput,
} from "@/domain/ports/booking.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  availabilityBlocks,
  availabilityRules,
  lessonCreditLedger,
  outboxJobs,
  privateLessonBookings,
  siteSettings,
  users,
} from "@/infrastructure/db/schema";

const POLICY_SETTING_KEY = "booking_policy";

function isPgExclusionViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { readonly code?: string; readonly cause?: { readonly code?: string } };
  const code = record.code ?? record.cause?.code;
  return code === "23P01" || code === "40P01";
}

function mapRule(row: typeof availabilityRules.$inferSelect): AvailabilityRuleRecord {
  return Object.freeze({
    id: row.id,
    weekday: row.weekday,
    startTimeLocal: row.startTimeLocal,
    endTimeLocal: row.endTimeLocal,
    timezone: row.timezone,
    slotDurationMinutes: row.slotDurationMinutes,
    bufferMinutes: row.bufferMinutes,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
  });
}

function mapBlock(row: typeof availabilityBlocks.$inferSelect): AvailabilityBlockRecord {
  return Object.freeze({
    id: row.id,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    reason: row.reason,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt,
    deletedAt: row.deletedAt,
  });
}

function mapBooking(
  row: typeof privateLessonBookings.$inferSelect,
  student?: { readonly name?: string; readonly email?: string },
): PrivateLessonBookingRecord {
  return Object.freeze({
    id: row.id,
    studentUserId: row.studentUserId,
    ...(student?.name ? { studentName: student.name } : {}),
    ...(student?.email ? { studentEmail: student.email } : {}),
    discipline: row.discipline === "PORTUGUESE" ? "PORTUGUESE" : "ITALIAN",
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    studentTimezone: row.studentTimezone,
    status: row.status,
    holdExpiresAt: row.holdExpiresAt,
    meetingProvider: row.meetingProvider,
    meetingJoinUrl: row.meetingJoinUrl,
    meetingExternalId: row.meetingExternalId,
    googleCalendarEventId: row.googleCalendarEventId,
    studentNotes: row.studentNotes,
    idempotencyKey: row.idempotencyKey,
    rescheduledFromBookingId: row.rescheduledFromBookingId,
    canceledAt: row.canceledAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

function mapRawBookingRow(row: Record<string, unknown>): PrivateLessonBookingRecord {
  return Object.freeze({
    id: String(row.id),
    studentUserId: String(row.student_user_id),
    ...(typeof row.student_name === "string" ? { studentName: row.student_name } : {}),
    ...(typeof row.student_email === "string" ? { studentEmail: row.student_email } : {}),
    discipline: (row.discipline === "PORTUGUESE" ? "PORTUGUESE" : "ITALIAN") as BookingDiscipline,
    startsAt: new Date(row.starts_at as string | Date),
    endsAt: new Date(row.ends_at as string | Date),
    studentTimezone: String(row.student_timezone),
    status: row.status as BookingStatus,
    holdExpiresAt: row.hold_expires_at ? new Date(row.hold_expires_at as string | Date) : null,
    meetingProvider: row.meeting_provider as MeetingProvider,
    meetingJoinUrl: typeof row.meeting_join_url === "string" ? row.meeting_join_url : null,
    meetingExternalId: typeof row.meeting_external_id === "string" ? row.meeting_external_id : null,
    googleCalendarEventId:
      typeof row.google_calendar_event_id === "string" ? row.google_calendar_event_id : null,
    studentNotes: typeof row.student_notes === "string" ? row.student_notes : null,
    idempotencyKey: String(row.idempotency_key),
    rescheduledFromBookingId:
      typeof row.rescheduled_from_booking_id === "string"
        ? row.rescheduled_from_booking_id
        : null,
    canceledAt: row.canceled_at ? new Date(row.canceled_at as string | Date) : null,
    createdAt: new Date(row.created_at as string | Date),
    updatedAt: new Date(row.updated_at as string | Date),
  });
}

function mapRawOutboxRow(row: Record<string, unknown>): OutboxJobRecord {
  return Object.freeze({
    id: String(row.id),
    jobType: row.job_type as OutboxJobType,
    dedupeKey: typeof row.dedupe_key === "string" ? row.dedupe_key : null,
    payloadJson: (row.payload_json ?? {}) as Readonly<Record<string, unknown>>,
    status: row.status as OutboxJobRecord["status"],
    attempts: Number(row.attempts ?? 0),
    maxAttempts: Number(row.max_attempts ?? 5),
    nextRunAt: new Date(row.next_run_at as string | Date),
    lastError: typeof row.last_error === "string" ? row.last_error : null,
    lockedAt: row.locked_at ? new Date(row.locked_at as string | Date) : null,
    completedAt: row.completed_at ? new Date(row.completed_at as string | Date) : null,
    createdAt: new Date(row.created_at as string | Date),
    updatedAt: new Date(row.updated_at as string | Date),
  });
}

/**
 * Repositório PostgreSQL 16 dos módulos `booking` e `notifications` (`outbox_jobs`).
 * Usa `btree_gist` (`EXCLUDE USING gist` sobre `slot_range tstzrange`), `pg_advisory_xact_lock`
 * para o saldo de créditos e `FOR UPDATE SKIP LOCKED` para drenagem segura do outbox.
 */
export class PgBookingRepository implements BookingRepositoryPort {
  private readonly databaseUrl: string;

  constructor(databaseUrl: string) {
    this.databaseUrl = databaseUrl;
  }

  async getBookingPolicy(defaults: BookingPolicySettings): Promise<BookingPolicySettings> {
    const { db } = getDb(this.databaseUrl);
    const [row] = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, POLICY_SETTING_KEY))
      .limit(1);

    if (!row || !row.valueJson || typeof row.valueJson !== "object") {
      return defaults;
    }

    const raw = row.valueJson as Record<string, unknown>;
    return Object.freeze({
      defaultMeetingProvider:
        raw.defaultMeetingProvider === "GOOGLE_MEET" || raw.defaultMeetingProvider === "ZOOM"
          ? raw.defaultMeetingProvider
          : defaults.defaultMeetingProvider,
      rescheduleMinHours:
        typeof raw.rescheduleMinHours === "number" &&
        Number.isInteger(raw.rescheduleMinHours) &&
        raw.rescheduleMinHours >= 1 &&
        raw.rescheduleMinHours <= 168
          ? raw.rescheduleMinHours
          : defaults.rescheduleMinHours,
      minLeadHours:
        typeof raw.minLeadHours === "number" &&
        Number.isInteger(raw.minLeadHours) &&
        raw.minLeadHours >= 1 &&
        raw.minLeadHours <= 72
          ? raw.minLeadHours
          : defaults.minLeadHours,
      fallbackMeetingUrl:
        typeof raw.fallbackMeetingUrl === "string" && raw.fallbackMeetingUrl.trim().length > 0
          ? raw.fallbackMeetingUrl.trim()
          : null,
    });
  }

  async saveBookingPolicy(policy: BookingPolicySettings, actorUserId: string): Promise<void> {
    const { db } = getDb(this.databaseUrl);
    await db
      .insert(siteSettings)
      .values({
        key: POLICY_SETTING_KEY,
        valueJson: policy,
        updatedByUserId: actorUserId,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: {
          valueJson: policy,
          updatedByUserId: actorUserId,
          updatedAt: new Date(),
        },
      });
  }

  async listAvailabilityRules(
    activeOnly = false,
    includeDeleted = false,
  ): Promise<readonly AvailabilityRuleRecord[]> {
    const { db } = getDb(this.databaseUrl);
    const conditions = [];
    if (!includeDeleted) conditions.push(isNull(availabilityRules.deletedAt));
    if (activeOnly) conditions.push(eq(availabilityRules.isActive, true));

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(availabilityRules)
            .where(and(...conditions))
            .orderBy(asc(availabilityRules.weekday), asc(availabilityRules.startTimeLocal))
        : await db
            .select()
            .from(availabilityRules)
            .orderBy(asc(availabilityRules.weekday), asc(availabilityRules.startTimeLocal));

    return Object.freeze(rows.map(mapRule));
  }

  async createAvailabilityRule(input: {
    readonly id: string;
    readonly weekday: number;
    readonly startTimeLocal: string;
    readonly endTimeLocal: string;
    readonly timezone: string;
    readonly slotDurationMinutes: number;
    readonly bufferMinutes: number;
  }): Promise<AvailabilityRuleRecord> {
    const { db } = getDb(this.databaseUrl);
    const [inserted] = await db
      .insert(availabilityRules)
      .values({
        id: input.id,
        weekday: input.weekday,
        startTimeLocal: input.startTimeLocal,
        endTimeLocal: input.endTimeLocal,
        timezone: input.timezone,
        slotDurationMinutes: input.slotDurationMinutes,
        bufferMinutes: input.bufferMinutes,
        isActive: true,
      })
      .returning();

    if (!inserted) {
      throw new Error("Falha ao criar regra de disponibilidade.");
    }
    return mapRule(inserted);
  }

  async deleteAvailabilityRule(ruleId: string): Promise<boolean> {
    const { db } = getDb(this.databaseUrl);
    const now = new Date();
    const deleted = await db
      .update(availabilityRules)
      .set({ deletedAt: now, isActive: false, updatedAt: now })
      .where(and(eq(availabilityRules.id, ruleId), isNull(availabilityRules.deletedAt)))
      .returning({ id: availabilityRules.id });
    return deleted.length > 0;
  }

  async restoreAvailabilityRule(ruleId: string): Promise<boolean> {
    const { db } = getDb(this.databaseUrl);
    const now = new Date();
    const restored = await db
      .update(availabilityRules)
      .set({ deletedAt: null, isActive: true, updatedAt: now })
      .where(eq(availabilityRules.id, ruleId))
      .returning({ id: availabilityRules.id });
    return restored.length > 0;
  }

  async listAvailabilityBlocks(
    fromUtc: Date,
    toUtc: Date,
  ): Promise<readonly AvailabilityBlockRecord[]> {
    const { db } = getDb(this.databaseUrl);
    const rows = await db
      .select()
      .from(availabilityBlocks)
      .where(
        and(
          isNull(availabilityBlocks.deletedAt),
          lt(availabilityBlocks.startsAt, toUtc),
          gt(availabilityBlocks.endsAt, fromUtc),
        ),
      )
      .orderBy(asc(availabilityBlocks.startsAt));

    return Object.freeze(rows.map(mapBlock));
  }

  async listUpcomingAvailabilityBlocks(
    limit = 30,
    includeDeleted = false,
  ): Promise<readonly AvailabilityBlockRecord[]> {
    const { db } = getDb(this.databaseUrl);
    const conditions = [];
    if (!includeDeleted) {
      conditions.push(isNull(availabilityBlocks.deletedAt));
      conditions.push(gt(availabilityBlocks.endsAt, new Date()));
    }
    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(availabilityBlocks)
            .where(and(...conditions))
            .orderBy(asc(availabilityBlocks.startsAt))
            .limit(limit)
        : await db
            .select()
            .from(availabilityBlocks)
            .orderBy(desc(availabilityBlocks.startsAt))
            .limit(limit);

    return Object.freeze(rows.map(mapBlock));
  }

  async createAvailabilityBlock(input: {
    readonly id: string;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly reason: string;
    readonly createdByUserId: string;
  }): Promise<AvailabilityBlockRecord> {
    const { db } = getDb(this.databaseUrl);
    const [inserted] = await db
      .insert(availabilityBlocks)
      .values({
        id: input.id,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        reason: input.reason,
        createdByUserId: input.createdByUserId,
      })
      .returning();

    if (!inserted) {
      throw new Error("Falha ao criar bloqueio de agenda.");
    }
    return mapBlock(inserted);
  }

  async deleteAvailabilityBlock(blockId: string): Promise<boolean> {
    const { db } = getDb(this.databaseUrl);
    const deleted = await db
      .update(availabilityBlocks)
      .set({ deletedAt: new Date() })
      .where(and(eq(availabilityBlocks.id, blockId), isNull(availabilityBlocks.deletedAt)))
      .returning({ id: availabilityBlocks.id });
    return deleted.length > 0;
  }

  async restoreAvailabilityBlock(blockId: string): Promise<boolean> {
    const { db } = getDb(this.databaseUrl);
    const restored = await db
      .update(availabilityBlocks)
      .set({ deletedAt: null })
      .where(eq(availabilityBlocks.id, blockId))
      .returning({ id: availabilityBlocks.id });
    return restored.length > 0;
  }

  async getCreditBalance(userId: string): Promise<number> {
    const { pool } = getDb(this.databaseUrl);
    const res = await pool.query<{ balance: string }>(
      `SELECT COALESCE(SUM(delta), 0)::text AS balance
       FROM lesson_credit_ledger
       WHERE user_id = $1::uuid
         AND (expires_at IS NULL OR expires_at > NOW())`,
      [userId],
    );
    return Number.parseInt(res.rows[0]?.balance ?? "0", 10);
  }

  async listCreditLedgerEntries(userId: string, limit = 20): Promise<readonly CreditLedgerEntry[]> {
    const { db } = getDb(this.databaseUrl);
    const rows = await db
      .select()
      .from(lessonCreditLedger)
      .where(eq(lessonCreditLedger.userId, userId))
      .orderBy(desc(lessonCreditLedger.createdAt))
      .limit(limit);

    return Object.freeze(
      rows.map((r) =>
        Object.freeze({
          id: r.id,
          userId: r.userId,
          delta: r.delta,
          reason: r.reason,
          referenceId: r.referenceId,
          expiresAt: r.expiresAt,
          createdAt: r.createdAt,
        }),
      ),
    );
  }

  async listActiveBookingsInRange(
    fromUtc: Date,
    toUtc: Date,
  ): Promise<readonly PrivateLessonBookingRecord[]> {
    const { db } = getDb(this.databaseUrl);
    const rows = await db
      .select()
      .from(privateLessonBookings)
      .where(
        and(
          inArray(privateLessonBookings.status, ["HOLD", "CONFIRMED"]),
          lt(privateLessonBookings.startsAt, toUtc),
          gt(privateLessonBookings.endsAt, fromUtc),
        ),
      )
      .orderBy(asc(privateLessonBookings.startsAt));

    return Object.freeze(rows.map((row) => mapBooking(row)));
  }

  async listStudentBookings(
    userId: string,
    limit = 30,
  ): Promise<readonly PrivateLessonBookingRecord[]> {
    const { db } = getDb(this.databaseUrl);
    const rows = await db
      .select()
      .from(privateLessonBookings)
      .where(eq(privateLessonBookings.studentUserId, userId))
      .orderBy(desc(privateLessonBookings.startsAt))
      .limit(limit);

    return Object.freeze(rows.map((row) => mapBooking(row)));
  }

  async listAdminBookings(limit = 50): Promise<readonly PrivateLessonBookingRecord[]> {
    const { db } = getDb(this.databaseUrl);
    const rows = await db
      .select({
        booking: privateLessonBookings,
        studentName: users.name,
        studentEmail: users.email,
      })
      .from(privateLessonBookings)
      .innerJoin(users, eq(users.id, privateLessonBookings.studentUserId))
      .orderBy(desc(privateLessonBookings.startsAt))
      .limit(limit);

    return Object.freeze(
      rows.map((row) =>
        mapBooking(row.booking, { name: row.studentName, email: row.studentEmail }),
      ),
    );
  }

  /**
   * Reservas de Aulas 101 com `starts_at BETWEEN fromUtc AND toUtc` (inclusivo), ordenadas
   * por `starts_at` crescente, com nome/e-mail do aluno (join em `users`).
   *
   * @param fromUtc Início do intervalo (inclusive).
   * @param toUtc Fim do intervalo (inclusive).
   * @returns Reservas do intervalo (todos os status, como `listAdminBookings`).
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const list = await repo.listAdminBookingsInRange(from, to); // ordenado por startsAt
   */
  async listAdminBookingsInRange(
    fromUtc: Date,
    toUtc: Date,
  ): Promise<readonly PrivateLessonBookingRecord[]> {
    const { db } = getDb(this.databaseUrl);
    const rows = await db
      .select({
        booking: privateLessonBookings,
        studentName: users.name,
        studentEmail: users.email,
      })
      .from(privateLessonBookings)
      .innerJoin(users, eq(users.id, privateLessonBookings.studentUserId))
      .where(
        and(
          gte(privateLessonBookings.startsAt, fromUtc),
          lte(privateLessonBookings.startsAt, toUtc),
        ),
      )
      .orderBy(asc(privateLessonBookings.startsAt));

    return Object.freeze(
      rows.map((row) =>
        mapBooking(row.booking, { name: row.studentName, email: row.studentEmail }),
      ),
    );
  }

  async getBookingById(bookingId: string): Promise<PrivateLessonBookingRecord | null> {
    const { db } = getDb(this.databaseUrl);
    const [row] = await db
      .select()
      .from(privateLessonBookings)
      .where(eq(privateLessonBookings.id, bookingId))
      .limit(1);
    return row ? mapBooking(row) : null;
  }

  async getBookingWithStudentById(bookingId: string): Promise<PrivateLessonBookingRecord | null> {
    const { db } = getDb(this.databaseUrl);
    const [row] = await db
      .select({
        booking: privateLessonBookings,
        studentName: users.name,
        studentEmail: users.email,
      })
      .from(privateLessonBookings)
      .innerJoin(users, eq(users.id, privateLessonBookings.studentUserId))
      .where(eq(privateLessonBookings.id, bookingId))
      .limit(1);

    return row
      ? mapBooking(row.booking, { name: row.studentName, email: row.studentEmail })
      : null;
  }

  async updateBookingMeetingDetails(input: {
    readonly bookingId: string;
    readonly meetingJoinUrl: string;
    readonly meetingExternalId: string | null;
    readonly googleCalendarEventId: string | null;
  }): Promise<void> {
    const { db } = getDb(this.databaseUrl);
    await db
      .update(privateLessonBookings)
      .set({
        meetingJoinUrl: input.meetingJoinUrl,
        meetingExternalId: input.meetingExternalId,
        googleCalendarEventId: input.googleCalendarEventId,
        updatedAt: new Date(),
      })
      .where(eq(privateLessonBookings.id, input.bookingId));
  }

  async createBookingWithCreditDebitTransaction(
    input: CreateBookingAtomicInput,
  ): Promise<
    Result<{ readonly booking: PrivateLessonBookingRecord; readonly creditBalance: number }, AppError>
  > {
    const { pool } = getDb(this.databaseUrl);
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // Idempotência: retorna reserva já criada se o cliente repetir a mesma chave
      const existingRes = await client.query<Record<string, unknown>>(
        "SELECT * FROM private_lesson_bookings WHERE idempotency_key = $1 LIMIT 1",
        [input.idempotencyKey],
      );
      if (existingRes.rows[0]) {
        const balRes = await client.query<{ balance: string }>(
          `SELECT COALESCE(SUM(delta), 0)::text AS balance
           FROM lesson_credit_ledger
           WHERE user_id = $1::uuid AND (expires_at IS NULL OR expires_at > NOW())`,
          [input.studentUserId],
        );
        await client.query("COMMIT");
        return ok({
          booking: mapRawBookingRow(existingRes.rows[0]),
          creditBalance: Number.parseInt(balRes.rows[0]?.balance ?? "0", 10),
        });
      }

      // Lock global da agenda antes do lock por aluno: ordenação canônica que elimina
      // deadlock (40P01) na checagem especulativa da constraint EXCLUDE USING gist
      // quando dois alunos disputam o mesmo horário no mesmo milissegundo.
      await client.query("SELECT pg_advisory_xact_lock(hashtext('booking_slot_gate'))");

      // Lock transacional por aluno para evitar gasto duplo de crédito em chamadas paralelas
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `credit_ledger_${input.studentUserId}`,
      ]);

      const balanceRes = await client.query<{ balance: string }>(
        `SELECT COALESCE(SUM(delta), 0)::text AS balance
         FROM lesson_credit_ledger
         WHERE user_id = $1::uuid
           AND (expires_at IS NULL OR expires_at > NOW())`,
        [input.studentUserId],
      );
      const currentBalance = Number.parseInt(balanceRes.rows[0]?.balance ?? "0", 10);
      if (currentBalance < 1) {
        await client.query("ROLLBACK");
        return err(createAppError("INSUFFICIENT_CREDITS", 422, "booking.errors.insufficientCredits"));
      }

      // Insere reserva protegida fisicamente por EXCLUDE USING gist (slot_range WITH &&)
      const insertedRes = await client.query<Record<string, unknown>>(
        `INSERT INTO private_lesson_bookings (
           id, student_user_id, discipline, starts_at, ends_at, slot_range,
           student_timezone, status, meeting_provider, student_notes, idempotency_key
         )
         VALUES (
           $1::uuid, $2::uuid, $3::product_discipline, $4::timestamptz, $5::timestamptz,
           tstzrange($4::timestamptz, $5::timestamptz, '[)'),
           $6, 'CONFIRMED'::booking_status, $7::meeting_provider, $8, $9
         )
         RETURNING *`,
        [
          input.bookingId,
          input.studentUserId,
          input.discipline,
          input.startsAt.toISOString(),
          input.endsAt.toISOString(),
          input.studentTimezone,
          input.meetingProvider,
          input.studentNotes,
          input.idempotencyKey,
        ],
      );

      // Debita 1 crédito no ledger imutável
      await client.query(
        `INSERT INTO lesson_credit_ledger (id, user_id, delta, reason, reference_id)
         VALUES ($1::uuid, $2::uuid, -1, 'BOOKING_DEBIT', $3::uuid)`,
        [input.ledgerDebitId, input.studentUserId, input.bookingId],
      );

      // Enfileira criação da sala/evento no Google Calendar + Zoom/Meet
      await client.query(
        `INSERT INTO outbox_jobs (id, job_type, dedupe_key, payload_json, next_run_at)
         VALUES ($1::uuid, 'CREATE_MEETING_LINK'::outbox_job_type, $2, $3::jsonb, NOW())
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [
          input.createMeetingJobId,
          `meeting:create:${input.bookingId}`,
          JSON.stringify({
            bookingId: input.bookingId,
            sendConfirmationEmail: true,
            confirmationEmailJobId: input.confirmationEmailJobId,
            locale: input.locale,
          }),
        ],
      );

      // Enfileira lembretes futuros (-24h e -1h)
      for (const reminder of input.reminderJobs) {
        await client.query(
          `INSERT INTO outbox_jobs (id, job_type, dedupe_key, payload_json, next_run_at)
           VALUES ($1::uuid, 'SEND_LESSON_REMINDER'::outbox_job_type, $2, $3::jsonb, $4::timestamptz)
           ON CONFLICT (dedupe_key) DO NOTHING`,
          [
            reminder.id,
            `reminder:${reminder.kind}:${input.bookingId}`,
            JSON.stringify({
              bookingId: input.bookingId,
              kind: reminder.kind,
              locale: input.locale,
            }),
            reminder.runAt.toISOString(),
          ],
        );
      }

      await client.query("COMMIT");
      return ok({
        booking: mapRawBookingRow(insertedRes.rows[0]!),
        creditBalance: currentBalance - 1,
      });
    } catch (error) {
      await client.query("ROLLBACK");
      if (isPgExclusionViolation(error)) {
        return err(
          createAppError("CONFLICT_SLOT_UNAVAILABLE", 409, "booking.errors.slotUnavailable"),
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async cancelBookingWithRefundTransaction(input: {
    readonly bookingId: string;
    readonly studentUserId: string;
    readonly studentEmail: string;
    readonly studentName: string;
    readonly status: Extract<BookingStatus, "CANCELED_BY_STUDENT" | "CANCELED_BY_TEACHER">;
    readonly refundCredit: boolean;
    readonly refundLedgerId: string;
    readonly reason: string | null;
    readonly locale: SupportedLocale;
    readonly cancelMeetingJobId: string;
    readonly emailJobId: string;
    readonly now: Date;
  }): Promise<
    Result<{ readonly booking: PrivateLessonBookingRecord; readonly creditBalance: number }, AppError>
  > {
    const { pool } = getDb(this.databaseUrl);
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `credit_ledger_${input.studentUserId}`,
      ]);

      const currentRes = await client.query<Record<string, unknown>>(
        "SELECT * FROM private_lesson_bookings WHERE id = $1::uuid FOR UPDATE",
        [input.bookingId],
      );
      const current = currentRes.rows[0];
      if (!current) {
        await client.query("ROLLBACK");
        return err(createAppError("NOT_FOUND", 404, "booking.errors.bookingNotFound"));
      }
      if (current.status !== "CONFIRMED" && current.status !== "HOLD") {
        await client.query("ROLLBACK");
        return err(createAppError("VALIDATION_ERROR", 409, "booking.errors.alreadyClosed"));
      }

      const updatedRes = await client.query<Record<string, unknown>>(
        `UPDATE private_lesson_bookings
         SET status = $2::booking_status,
             canceled_at = $3::timestamptz,
             updated_at = $3::timestamptz
         WHERE id = $1::uuid
         RETURNING *`,
        [input.bookingId, input.status, input.now.toISOString()],
      );

      if (input.refundCredit) {
        await client.query(
          `INSERT INTO lesson_credit_ledger (id, user_id, delta, reason, reference_id)
           VALUES ($1::uuid, $2::uuid, 1, 'BOOKING_CANCEL_REFUND', $3::uuid)
           ON CONFLICT (user_id, reason, reference_id) DO NOTHING`,
          [input.refundLedgerId, input.studentUserId, input.bookingId],
        );
      }

      // Cancela lembretes futuros pendentes desta reserva
      await client.query(
        `DELETE FROM outbox_jobs
         WHERE job_type = 'SEND_LESSON_REMINDER'::outbox_job_type
           AND status = 'PENDING'::outbox_job_status
           AND payload_json->>'bookingId' = $1`,
        [input.bookingId],
      );

      // Enfileira remoção da reunião/evento externo
      if (current.meeting_external_id || current.google_calendar_event_id) {
        await client.query(
          `INSERT INTO outbox_jobs (id, job_type, dedupe_key, payload_json, next_run_at)
           VALUES ($1::uuid, 'CANCEL_MEETING_EVENT'::outbox_job_type, $2, $3::jsonb, NOW())
           ON CONFLICT (dedupe_key) DO NOTHING`,
          [
            input.cancelMeetingJobId,
            `meeting:cancel:${input.bookingId}`,
            JSON.stringify({
              bookingId: input.bookingId,
              provider: current.meeting_provider,
              externalId: current.meeting_external_id,
              calendarEventId: current.google_calendar_event_id,
            }),
          ],
        );
      }

      // Enfileira e-mail de cancelamento
      await client.query(
        `INSERT INTO outbox_jobs (id, job_type, dedupe_key, payload_json, next_run_at)
         VALUES ($1::uuid, 'SEND_EMAIL'::outbox_job_type, $2, $3::jsonb, NOW())
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [
          input.emailJobId,
          `email:CANCELED:${input.bookingId}`,
          JSON.stringify({
            bookingId: input.bookingId,
            kind: "CANCELED",
            locale: input.locale,
            reason: input.reason,
          }),
        ],
      );

      const balRes = await client.query<{ balance: string }>(
        `SELECT COALESCE(SUM(delta), 0)::text AS balance
         FROM lesson_credit_ledger
         WHERE user_id = $1::uuid AND (expires_at IS NULL OR expires_at > NOW())`,
        [input.studentUserId],
      );

      await client.query("COMMIT");
      return ok({
        booking: mapRawBookingRow(updatedRes.rows[0]!),
        creditBalance: Number.parseInt(balRes.rows[0]?.balance ?? "0", 10),
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async rescheduleBookingTransaction(
    input: RescheduleBookingAtomicInput,
  ): Promise<
    Result<{ readonly booking: PrivateLessonBookingRecord; readonly creditBalance: number }, AppError>
  > {
    const { pool } = getDb(this.databaseUrl);
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('booking_slot_gate'))");

      const oldRes = await client.query<Record<string, unknown>>(
        "SELECT * FROM private_lesson_bookings WHERE id = $1::uuid FOR UPDATE",
        [input.oldBookingId],
      );
      const oldRow = oldRes.rows[0];
      if (!oldRow) {
        await client.query("ROLLBACK");
        return err(createAppError("NOT_FOUND", 404, "booking.errors.bookingNotFound"));
      }
      if (oldRow.status !== "CONFIRMED") {
        await client.query("ROLLBACK");
        return err(createAppError("VALIDATION_ERROR", 409, "booking.errors.alreadyClosed"));
      }

      // Libera o horário antigo da constraint GiST
      await client.query(
        `UPDATE private_lesson_bookings
         SET status = 'RESCHEDULED'::booking_status,
             updated_at = NOW()
         WHERE id = $1::uuid`,
        [input.oldBookingId],
      );

      // Insere a nova reserva protegida por EXCLUDE USING gist (sem cobrar crédito extra)
      const insertedRes = await client.query<Record<string, unknown>>(
        `INSERT INTO private_lesson_bookings (
           id, student_user_id, discipline, starts_at, ends_at, slot_range,
           student_timezone, status, meeting_provider, student_notes,
           idempotency_key, rescheduled_from_booking_id
         )
         VALUES (
           $1::uuid, $2::uuid, $3::product_discipline, $4::timestamptz, $5::timestamptz,
           tstzrange($4::timestamptz, $5::timestamptz, '[)'),
           $6, 'CONFIRMED'::booking_status, $7::meeting_provider, $8,
           $9, $10::uuid
         )
         RETURNING *`,
        [
          input.newBookingId,
          input.studentUserId,
          oldRow.discipline,
          input.newStartsAt.toISOString(),
          input.newEndsAt.toISOString(),
          input.studentTimezone,
          input.meetingProvider,
          oldRow.student_notes,
          input.newIdempotencyKey,
          input.oldBookingId,
        ],
      );

      // Cancela lembretes da reserva antiga
      await client.query(
        `DELETE FROM outbox_jobs
         WHERE job_type = 'SEND_LESSON_REMINDER'::outbox_job_type
           AND status = 'PENDING'::outbox_job_status
           AND payload_json->>'bookingId' = $1`,
        [input.oldBookingId],
      );

      // Enfileira remoção da reunião antiga
      if (oldRow.meeting_external_id || oldRow.google_calendar_event_id) {
        await client.query(
          `INSERT INTO outbox_jobs (id, job_type, dedupe_key, payload_json, next_run_at)
           VALUES ($1::uuid, 'CANCEL_MEETING_EVENT'::outbox_job_type, $2, $3::jsonb, NOW())
           ON CONFLICT (dedupe_key) DO NOTHING`,
          [
            input.cancelOldMeetingJobId,
            `meeting:cancel:${input.oldBookingId}`,
            JSON.stringify({
              bookingId: input.oldBookingId,
              provider: oldRow.meeting_provider,
              externalId: oldRow.meeting_external_id,
              calendarEventId: oldRow.google_calendar_event_id,
            }),
          ],
        );
      }

      // Enfileira criação da nova reunião + e-mail de reagendamento
      await client.query(
        `INSERT INTO outbox_jobs (id, job_type, dedupe_key, payload_json, next_run_at)
         VALUES ($1::uuid, 'CREATE_MEETING_LINK'::outbox_job_type, $2, $3::jsonb, NOW())
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [
          input.createMeetingJobId,
          `meeting:create:${input.newBookingId}`,
          JSON.stringify({
            bookingId: input.newBookingId,
            sendConfirmationEmail: true,
            emailKind: "RESCHEDULED",
            confirmationEmailJobId: input.emailJobId,
            locale: input.locale,
          }),
        ],
      );

      for (const reminder of input.reminderJobs) {
        await client.query(
          `INSERT INTO outbox_jobs (id, job_type, dedupe_key, payload_json, next_run_at)
           VALUES ($1::uuid, 'SEND_LESSON_REMINDER'::outbox_job_type, $2, $3::jsonb, $4::timestamptz)
           ON CONFLICT (dedupe_key) DO NOTHING`,
          [
            reminder.id,
            `reminder:${reminder.kind}:${input.newBookingId}`,
            JSON.stringify({
              bookingId: input.newBookingId,
              kind: reminder.kind,
              locale: input.locale,
            }),
            reminder.runAt.toISOString(),
          ],
        );
      }

      const balRes = await client.query<{ balance: string }>(
        `SELECT COALESCE(SUM(delta), 0)::text AS balance
         FROM lesson_credit_ledger
         WHERE user_id = $1::uuid AND (expires_at IS NULL OR expires_at > NOW())`,
        [input.studentUserId],
      );

      await client.query("COMMIT");
      return ok({
        booking: mapRawBookingRow(insertedRes.rows[0]!),
        creditBalance: Number.parseInt(balRes.rows[0]?.balance ?? "0", 10),
      });
    } catch (error) {
      await client.query("ROLLBACK");
      if (isPgExclusionViolation(error)) {
        return err(
          createAppError("CONFLICT_SLOT_UNAVAILABLE", 409, "booking.errors.slotUnavailable"),
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async enqueueOutboxJob(input: {
    readonly id: string;
    readonly jobType: OutboxJobType;
    readonly dedupeKey?: string | null;
    readonly payloadJson: Readonly<Record<string, unknown>>;
    readonly nextRunAt?: Date;
    readonly maxAttempts?: number;
  }): Promise<void> {
    const { db } = getDb(this.databaseUrl);
    await db
      .insert(outboxJobs)
      .values({
        id: input.id,
        jobType: input.jobType,
        dedupeKey: input.dedupeKey ?? null,
        payloadJson: input.payloadJson,
        nextRunAt: input.nextRunAt ?? new Date(),
        maxAttempts: input.maxAttempts ?? 5,
      })
      .onConflictDoNothing();
  }

  async claimDueOutboxJobs(now: Date, limit: number): Promise<readonly OutboxJobRecord[]> {
    const { pool } = getDb(this.databaseUrl);
    const res = await pool.query<Record<string, unknown>>(
      `UPDATE outbox_jobs
       SET status = 'RUNNING'::outbox_job_status,
           locked_at = $1::timestamptz,
           attempts = attempts + 1,
           updated_at = $1::timestamptz
       WHERE id IN (
         SELECT id
         FROM outbox_jobs
         WHERE status = 'PENDING'::outbox_job_status
           AND next_run_at <= $1::timestamptz
         ORDER BY next_run_at ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED
       )
       RETURNING *`,
      [now.toISOString(), Math.max(1, Math.min(50, limit))],
    );
    return Object.freeze(res.rows.map(mapRawOutboxRow));
  }

  async claimOutboxJobsByIds(
    jobIds: readonly string[],
    now: Date,
  ): Promise<readonly OutboxJobRecord[]> {
    if (jobIds.length === 0) return Object.freeze([]);
    const { pool } = getDb(this.databaseUrl);
    const res = await pool.query<Record<string, unknown>>(
      `UPDATE outbox_jobs
       SET status = 'RUNNING'::outbox_job_status,
           locked_at = $2::timestamptz,
           attempts = attempts + 1,
           updated_at = $2::timestamptz
       WHERE id = ANY($1::uuid[])
         AND status = 'PENDING'::outbox_job_status
         AND next_run_at <= $2::timestamptz
       RETURNING *`,
      [jobIds, now.toISOString()],
    );
    return Object.freeze(res.rows.map(mapRawOutboxRow));
  }

  async markOutboxJobCompleted(jobId: string, now: Date): Promise<void> {
    const { db } = getDb(this.databaseUrl);
    await db
      .update(outboxJobs)
      .set({
        status: "COMPLETED",
        completedAt: now,
        lockedAt: null,
        lastError: null,
        updatedAt: now,
      })
      .where(eq(outboxJobs.id, jobId));
  }

  async markOutboxJobFailed(input: {
    readonly jobId: string;
    readonly attempts: number;
    readonly maxAttempts: number;
    readonly errorMessage: string;
    readonly nextRunAt: Date;
  }): Promise<void> {
    const { db } = getDb(this.databaseUrl);
    const exhausted = input.attempts >= input.maxAttempts;
    await db
      .update(outboxJobs)
      .set({
        status: exhausted ? "DEAD_LETTER" : "PENDING",
        lockedAt: null,
        lastError: input.errorMessage.slice(0, 300),
        nextRunAt: input.nextRunAt,
        updatedAt: new Date(),
      })
      .where(eq(outboxJobs.id, input.jobId));
  }

  async getOutboxQueueSummary(): Promise<OutboxQueueSummary> {
    const { pool } = getDb(this.databaseUrl);
    const res = await pool.query<{ status: string; cnt: string }>(
      "SELECT status::text AS status, COUNT(*)::text AS cnt FROM outbox_jobs GROUP BY status",
    );

    const counts: Record<string, number> = {};
    for (const row of res.rows) {
      counts[row.status] = Number.parseInt(row.cnt, 10);
    }

    return Object.freeze({
      pending: counts.PENDING ?? 0,
      running: counts.RUNNING ?? 0,
      completed: counts.COMPLETED ?? 0,
      deadLetter: counts.DEAD_LETTER ?? 0,
    });
  }

  async appendAuditLog(input: {
    readonly id: string;
    readonly actorUserId: string;
    readonly action: string;
    readonly resourceType: string;
    readonly resourceId: string | null;
    readonly metadataSafe: Readonly<Record<string, unknown>>;
    readonly ipHash: string | null;
  }): Promise<void> {
    const { db } = getDb(this.databaseUrl);
    await db.insert(auditLogs).values({
      id: input.id,
      actorUserId: input.actorUserId,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      metadataSafe: input.metadataSafe,
      ipHash: input.ipHash,
    });
  }
}
