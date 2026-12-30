export type MeetingProvider = "ZOOM" | "GOOGLE_MEET";

export const BOOKING_DISCIPLINES = ["ITALIAN", "PORTUGUESE"] as const;
export type BookingDiscipline = (typeof BOOKING_DISCIPLINES)[number];

/** Membros do enum `booking_status` (espelha `bookingStatusEnum` do schema Drizzle). */
export const BOOKING_STATUSES = [
  "HOLD",
  "CONFIRMED",
  "RESCHEDULED",
  "CANCELED_BY_STUDENT",
  "CANCELED_BY_TEACHER",
  "COMPLETED",
  "NO_SHOW",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type OutboxJobType =
  | "SEND_EMAIL"
  | "INDEX_RAG_DOC"
  | "CREATE_MEETING_LINK"
  | "CANCEL_MEETING_EVENT"
  | "RECONCILE_ASAAS"
  | "SEND_LESSON_REMINDER";

export type OutboxJobStatus = "PENDING" | "RUNNING" | "COMPLETED" | "DEAD_LETTER";

export type BookingEmailKind =
  | "CONFIRMED"
  | "RESCHEDULED"
  | "CANCELED"
  | "REMINDER_24H"
  | "REMINDER_1H";

export interface AvailabilityRuleRecord {
  readonly id: string;
  readonly weekday: number; // 0 = domingo ... 6 = sábado
  readonly startTimeLocal: string; // "HH:mm"
  readonly endTimeLocal: string; // "HH:mm"
  readonly timezone: string;
  readonly slotDurationMinutes: number;
  readonly bufferMinutes: number;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly deletedAt?: Date | null;
}

export interface AvailabilityBlockRecord {
  readonly id: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly reason: string;
  readonly createdByUserId: string | null;
  readonly createdAt: Date;
  readonly deletedAt?: Date | null;
}

export interface BusyInterval {
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly source: "BOOKING" | "BLOCK" | "GOOGLE_CALENDAR";
}

/**
 * Evento do calendário externo (Google Agenda — `events.list`) exposto na Agenda do Estúdio.
 * `htmlLink` só é preenchido quando a URL é `https://`; `endsAt` é `null` quando ausente/inválido.
 */
export interface ExternalCalendarEvent {
  readonly id: string;
  readonly title: string;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
  readonly htmlLink: string | null;
}

export interface AvailableSlot {
  readonly startAtUtc: string;
  readonly endAtUtc: string;
  readonly durationMinutes: number;
  readonly dateKeyLocal: string; // "YYYY-MM-DD" no fuso do aluno
  readonly timeRangeLocal: string; // ex.: "14:00 – 15:00"
  readonly dayLabelLocal: string; // ex.: "segunda-feira, 12 de janeiro"
}

export interface PrivateLessonBookingRecord {
  readonly id: string;
  readonly studentUserId: string;
  readonly studentName?: string;
  readonly studentEmail?: string;
  readonly discipline: BookingDiscipline;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly studentTimezone: string;
  readonly status: BookingStatus;
  readonly holdExpiresAt: Date | null;
  readonly meetingProvider: MeetingProvider;
  readonly meetingJoinUrl: string | null;
  readonly meetingExternalId: string | null;
  readonly googleCalendarEventId: string | null;
  readonly studentNotes: string | null;
  readonly idempotencyKey: string;
  readonly rescheduledFromBookingId: string | null;
  readonly canceledAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface BookingPolicySettings {
  readonly defaultMeetingProvider: MeetingProvider;
  readonly rescheduleMinHours: number;
  readonly minLeadHours: number;
  readonly fallbackMeetingUrl: string | null;
}

export interface CreditLedgerEntry {
  readonly id: string;
  readonly userId: string;
  readonly delta: number;
  readonly reason: string;
  readonly referenceId: string;
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
}

export interface StudentBookingDashboard {
  readonly creditBalance: number;
  readonly policy: BookingPolicySettings;
  readonly externalCalendarConnected: boolean;
  readonly externalVideoConnected: boolean;
  readonly bookings: readonly PrivateLessonBookingRecord[];
  readonly ledgerEntries: readonly CreditLedgerEntry[];
}

export interface OutboxJobRecord {
  readonly id: string;
  readonly jobType: OutboxJobType;
  readonly dedupeKey: string | null;
  readonly payloadJson: Readonly<Record<string, unknown>>;
  readonly status: OutboxJobStatus;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly nextRunAt: Date;
  readonly lastError: string | null;
  readonly lockedAt: Date | null;
  readonly completedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OutboxQueueSummary {
  readonly pending: number;
  readonly running: number;
  readonly completed: number;
  readonly deadLetter: number;
}

export interface AdminScheduleOverview {
  readonly policy: BookingPolicySettings;
  readonly rules: readonly AvailabilityRuleRecord[];
  readonly blocks: readonly AvailabilityBlockRecord[];
  readonly bookings: readonly PrivateLessonBookingRecord[];
  readonly outboxSummary: OutboxQueueSummary;
  readonly googleCalendarConfigured: boolean;
  readonly zoomConfigured: boolean;
}
