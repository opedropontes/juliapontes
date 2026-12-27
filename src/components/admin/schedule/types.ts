/**
 * Tipos serializados (datas em ISO string) usados pelo painel de agenda (`/admin/agenda`) e
 * trocados com a API `/api/admin/booking/*`.
 */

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
  readonly deletedAt?: string | null;
}

export interface SerializedBlock {
  readonly id: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly reason: string;
  readonly deletedAt?: string | null;
}
