import type {
  AvailabilityBlockRecord,
  AvailabilityRuleRecord,
  BookingDiscipline,
  BookingEmailKind,
  BookingPolicySettings,
  BookingStatus,
  BusyInterval,
  CreditLedgerEntry,
  ExternalCalendarEvent,
  MeetingProvider,
  OutboxJobRecord,
  OutboxJobType,
  OutboxQueueSummary,
  PrivateLessonBookingRecord,
} from "@/domain/booking/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { AppError, Result } from "@/domain/shared/result";

/**
 * Porta hexagonal de calendário externo (Google Calendar API v3 — ADR-0005).
 */
export interface CalendarProviderPort {
  isConfigured(): boolean;
  listBusyIntervals(input: {
    readonly fromUtc: Date;
    readonly toUtc: Date;
  }): Promise<Result<readonly BusyInterval[], AppError>>;
  createCalendarEvent(input: {
    readonly bookingId: string;
    readonly title: string;
    readonly description: string;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly attendeeEmail: string;
    readonly attendeeName: string;
    readonly createGoogleMeet: boolean;
    readonly meetingJoinUrl?: string | null;
  }): Promise<
    Result<{ readonly eventId: string; readonly googleMeetUrl: string | null }, AppError>
  >;
  deleteCalendarEvent(eventId: string): Promise<Result<void, AppError>>;
  /**
   * Lista os eventos do calendário externo no intervalo (opcional: adaptadores sem leitura omitem).
   * A Agenda do Estúdio trata qualquer erro/exceção como lista vazia + log.
   */
  listCalendarEvents?(range: {
    readonly fromUtc: Date;
    readonly toUtc: Date;
  }): Promise<Result<readonly ExternalCalendarEvent[], AppError>>;
}

/**
 * Porta hexagonal para salas de videoconferência (Zoom Server-to-Server OAuth e Google Meet).
 */
export interface VideoMeetingPort {
  isZoomConfigured(): boolean;
  createMeetingRoom(input: {
    readonly provider: MeetingProvider;
    readonly bookingId: string;
    readonly topic: string;
    readonly startsAt: Date;
    readonly durationMinutes: number;
    readonly attendeeEmail: string;
    readonly attendeeName: string;
    readonly fallbackMeetingUrl: string | null;
  }): Promise<
    Result<
      {
        readonly joinUrl: string;
        readonly externalId: string | null;
        readonly calendarEventId: string | null;
      },
      AppError
    >
  >;
  deleteMeetingRoom(input: {
    readonly provider: MeetingProvider;
    readonly externalId: string | null;
    readonly calendarEventId: string | null;
  }): Promise<Result<void, AppError>>;
}

/**
 * Porta segregada (ISP) para notificações bilíngues de aulas particulares 1-a-1.
 * Implementada por `ResendEmailAdapter` sem quebrar contratos de autenticação.
 */
export interface BookingNotificationEmailPort {
  sendBookingEmail(input: {
    readonly kind: BookingEmailKind;
    readonly toEmail: string;
    readonly recipientName: string;
    readonly locale: SupportedLocale;
    readonly discipline: BookingDiscipline;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly timezone: string;
    readonly meetingJoinUrl: string | null;
    readonly meetingProvider: MeetingProvider;
    readonly manageUrl: string;
    readonly reason?: string | null;
  }): Promise<Result<void, AppError>>;
}

export interface CreateBookingAtomicInput {
  readonly bookingId: string;
  readonly studentUserId: string;
  readonly studentEmail: string;
  readonly studentName: string;
  readonly discipline: BookingDiscipline;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly studentTimezone: string;
  readonly meetingProvider: MeetingProvider;
  readonly studentNotes: string | null;
  readonly idempotencyKey: string;
  readonly locale: SupportedLocale;
  readonly reminderJobs: readonly {
    readonly id: string;
    readonly kind: "REMINDER_24H" | "REMINDER_1H";
    readonly runAt: Date;
  }[];
  readonly createMeetingJobId: string;
  readonly confirmationEmailJobId: string;
  readonly ledgerDebitId: string;
}

export interface RescheduleBookingAtomicInput {
  readonly oldBookingId: string;
  readonly newBookingId: string;
  readonly studentUserId: string;
  readonly studentEmail: string;
  readonly studentName: string;
  readonly newStartsAt: Date;
  readonly newEndsAt: Date;
  readonly studentTimezone: string;
  readonly meetingProvider: MeetingProvider;
  readonly locale: SupportedLocale;
  readonly newIdempotencyKey: string;
  readonly reminderJobs: readonly {
    readonly id: string;
    readonly kind: "REMINDER_24H" | "REMINDER_1H";
    readonly runAt: Date;
  }[];
  readonly cancelOldMeetingJobId: string;
  readonly createMeetingJobId: string;
  readonly emailJobId: string;
}

/**
 * Porta de persistência dos módulos `booking` e `notifications` (`outbox_jobs`).
 */
export interface BookingRepositoryPort {
  // Configurações de agenda em site_settings
  getBookingPolicy(defaults: BookingPolicySettings): Promise<BookingPolicySettings>;
  saveBookingPolicy(policy: BookingPolicySettings, actorUserId: string): Promise<void>;

  // Regras e bloqueios
  listAvailabilityRules(
    activeOnly?: boolean,
    includeDeleted?: boolean,
  ): Promise<readonly AvailabilityRuleRecord[]>;
  createAvailabilityRule(input: {
    readonly id: string;
    readonly weekday: number;
    readonly startTimeLocal: string;
    readonly endTimeLocal: string;
    readonly timezone: string;
    readonly slotDurationMinutes: number;
    readonly bufferMinutes: number;
  }): Promise<AvailabilityRuleRecord>;
  deleteAvailabilityRule(ruleId: string): Promise<boolean>;
  restoreAvailabilityRule?(ruleId: string): Promise<boolean>;

  listAvailabilityBlocks(fromUtc: Date, toUtc: Date): Promise<readonly AvailabilityBlockRecord[]>;
  listUpcomingAvailabilityBlocks(
    limit?: number,
    includeDeleted?: boolean,
  ): Promise<readonly AvailabilityBlockRecord[]>;
  createAvailabilityBlock(input: {
    readonly id: string;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly reason: string;
    readonly createdByUserId: string;
  }): Promise<AvailabilityBlockRecord>;
  deleteAvailabilityBlock(blockId: string): Promise<boolean>;
  restoreAvailabilityBlock?(blockId: string): Promise<boolean>;

  // Créditos e reservas
  getCreditBalance(userId: string): Promise<number>;
  listCreditLedgerEntries(userId: string, limit?: number): Promise<readonly CreditLedgerEntry[]>;
  listActiveBookingsInRange(fromUtc: Date, toUtc: Date): Promise<readonly PrivateLessonBookingRecord[]>;
  listStudentBookings(userId: string, limit?: number): Promise<readonly PrivateLessonBookingRecord[]>;
  listAdminBookings(limit?: number): Promise<readonly PrivateLessonBookingRecord[]>;
  /**
   * Reservas de Aulas 101 com `starts_at` no intervalo `[fromUtc, toUtc]` (inclusivo),
   * ordenadas por `starts_at` crescente e com nome/e-mail do aluno.
   */
  listAdminBookingsInRange(fromUtc: Date, toUtc: Date): Promise<readonly PrivateLessonBookingRecord[]>;
  getBookingById(bookingId: string): Promise<PrivateLessonBookingRecord | null>;
  getBookingWithStudentById(bookingId: string): Promise<PrivateLessonBookingRecord | null>;
  updateBookingMeetingDetails(input: {
    readonly bookingId: string;
    readonly meetingJoinUrl: string;
    readonly meetingExternalId: string | null;
    readonly googleCalendarEventId: string | null;
  }): Promise<void>;

  createBookingWithCreditDebitTransaction(
    input: CreateBookingAtomicInput,
  ): Promise<
    Result<{ readonly booking: PrivateLessonBookingRecord; readonly creditBalance: number }, AppError>
  >;

  cancelBookingWithRefundTransaction(input: {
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
  >;

  rescheduleBookingTransaction(
    input: RescheduleBookingAtomicInput,
  ): Promise<
    Result<{ readonly booking: PrivateLessonBookingRecord; readonly creditBalance: number }, AppError>
  >;

  // Fila Outbox
  enqueueOutboxJob(input: {
    readonly id: string;
    readonly jobType: OutboxJobType;
    readonly dedupeKey?: string | null;
    readonly payloadJson: Readonly<Record<string, unknown>>;
    readonly nextRunAt?: Date;
    readonly maxAttempts?: number;
  }): Promise<void>;
  claimDueOutboxJobs(now: Date, limit: number): Promise<readonly OutboxJobRecord[]>;
  /**
   * Reivindica apenas os jobs indicados (PENDING e vencidos), sem fila FIFO.
   * @returns Os jobs efetivamente reivindicados para execução imediata.
   * @example
   * const jobs = await repo.claimOutboxJobsByIds([createMeetingJobId], new Date());
   */
  claimOutboxJobsByIds(
    jobIds: readonly string[],
    now: Date,
  ): Promise<readonly OutboxJobRecord[]>;
  markOutboxJobCompleted(jobId: string, now: Date): Promise<void>;
  markOutboxJobFailed(input: {
    readonly jobId: string;
    readonly attempts: number;
    readonly maxAttempts: number;
    readonly errorMessage: string;
    readonly nextRunAt: Date;
  }): Promise<void>;
  getOutboxQueueSummary(): Promise<OutboxQueueSummary>;

  // Auditoria append-only
  appendAuditLog(input: {
    readonly id: string;
    readonly actorUserId: string;
    readonly action: string;
    readonly resourceType: string;
    readonly resourceId: string | null;
    readonly metadataSafe: Readonly<Record<string, unknown>>;
    readonly ipHash: string | null;
  }): Promise<void>;
}
