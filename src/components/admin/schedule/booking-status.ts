import type { BookingStatus } from "@/domain/booking/types";

/** Prefixo i18n dos rótulos de status de reserva (`adminStudio.enums.bookingStatus.*`). */
const STATUS_LABEL_PREFIX = "adminStudio.enums.bookingStatus";

/**
 * Chave i18n do rótulo humano de cada membro do enum `booking_status` (pt e it).
 * O `Record<BookingStatus, string>` garante em tempo de compilação a cobertura de todos os
 * membros do enum — status novo no schema quebra o type-check aqui.
 */
export const BOOKING_STATUS_LABELS: Readonly<Record<BookingStatus, string>> = {
  HOLD: `${STATUS_LABEL_PREFIX}.HOLD`,
  CONFIRMED: `${STATUS_LABEL_PREFIX}.CONFIRMED`,
  RESCHEDULED: `${STATUS_LABEL_PREFIX}.RESCHEDULED`,
  CANCELED_BY_STUDENT: `${STATUS_LABEL_PREFIX}.CANCELED_BY_STUDENT`,
  CANCELED_BY_TEACHER: `${STATUS_LABEL_PREFIX}.CANCELED_BY_TEACHER`,
  COMPLETED: `${STATUS_LABEL_PREFIX}.COMPLETED`,
  NO_SHOW: `${STATUS_LABEL_PREFIX}.NO_SHOW`,
};

/** Chave i18n do fallback humano para status fora do enum (nunca exibe o código cru). */
export const BOOKING_STATUS_UNKNOWN_LABEL = `${STATUS_LABEL_PREFIX}.UNKNOWN`;

/**
 * Devolve a chave i18n do rótulo humano de um status de reserva.
 *
 * @param status Valor de `booking_status` recebido da API (pode ser desconhecido/futuro).
 * @returns Chave `adminStudio.enums.bookingStatus.<STATUS>` ou `…UNKNOWN` fora do enum.
 * @throws Nunca lança.
 * @example
 * bookingStatusLabelKey("CANCELED_BY_STUDENT");
 * // => "adminStudio.enums.bookingStatus.CANCELED_BY_STUDENT"
 * bookingStatusLabelKey("FUTURE_STATUS");
 * // => "adminStudio.enums.bookingStatus.UNKNOWN"
 */
export function bookingStatusLabelKey(status: string): string {
  return (
    (BOOKING_STATUS_LABELS as Readonly<Record<string, string | undefined>>)[status] ??
    BOOKING_STATUS_UNKNOWN_LABEL
  );
}

/** Tom visual do badge de status: positivo, alerta ou neutro. */
export type BookingStatusTone = "positive" | "alert" | "neutral";

/**
 * Classifica o tom visual do badge de status de reserva.
 *
 * @param status Valor de `booking_status` recebido da API.
 * @returns `positive` (confirmada/concluída), `alert` (cancelada/ausência) ou `neutral`.
 * @throws Nunca lança.
 * @example
 * bookingStatusTone("COMPLETED"); // => "positive"
 * bookingStatusTone("CANCELED_BY_STUDENT"); // => "alert"
 * bookingStatusTone("HOLD"); // => "neutral"
 */
export function bookingStatusTone(status: string): BookingStatusTone {
  switch (status) {
    case "CONFIRMED":
    case "COMPLETED":
      return "positive";
    case "CANCELED_BY_STUDENT":
    case "CANCELED_BY_TEACHER":
    case "NO_SHOW":
      return "alert";
    default:
      return "neutral";
  }
}
