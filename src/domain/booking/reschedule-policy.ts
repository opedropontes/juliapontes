import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

/**
 * Valida se uma reserva ainda está dentro do prazo mínimo permitido para cancelamento
 * ou reagendamento gratuito com estorno de crédito (padrão ADR-0005: 24h antes).
 */
export function assertWithinModificationWindow(
  startsAt: Date,
  now: Date,
  minHours: number,
): Result<void, AppError> {
  const remainingMs = startsAt.getTime() - now.getTime();
  const requiredMs = Math.max(0, minHours) * 3_600_000;

  if (remainingMs < requiredMs) {
    return err(
      createAppError("RESCHEDULE_WINDOW_CLOSED", 422, "booking.errors.windowClosed", {
        minHours,
      }),
    );
  }

  return ok(undefined);
}

export interface ScheduledReminder {
  readonly kind: "REMINDER_24H" | "REMINDER_1H";
  readonly runAt: Date;
}

/**
 * Calcula os lembretes futuros de aula (`-24h` e `-1h`), ignorando os que já passaram
 * ou que estão a menos de 5 minutos de distância.
 */
export function computeReminderSchedule(startsAt: Date, now: Date): readonly ScheduledReminder[] {
  const minThresholdMs = now.getTime() + 5 * 60_000;
  const candidates: ScheduledReminder[] = [
    { kind: "REMINDER_24H", runAt: new Date(startsAt.getTime() - 24 * 3_600_000) },
    { kind: "REMINDER_1H", runAt: new Date(startsAt.getTime() - 3_600_000) },
  ];

  return Object.freeze(candidates.filter((item) => item.runAt.getTime() > minThresholdMs));
}

/**
 * Backoff exponencial controlado para retentativas da fila `outbox_jobs`.
 * Tentativas 1..4: `1m`, `5m`, `15m`, `60m`.
 */
export function computeOutboxRetryDate(attempts: number, now: Date): Date {
  const delaysMinutes = [1, 5, 15, 60];
  const index = Math.max(0, Math.min(delaysMinutes.length - 1, attempts - 1));
  const delayMin = delaysMinutes[index] ?? 60;
  return new Date(now.getTime() + delayMin * 60_000);
}
