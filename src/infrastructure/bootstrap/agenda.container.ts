import { AgendaService } from "@/application/admin/agenda.service";
import { parseEnv } from "@/application/env";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { PgAgendaRepository } from "@/infrastructure/admin/pg-agenda.repository";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { createLogger } from "@/infrastructure/logging/logger";
import { PgLiveClassesRepository } from "@/infrastructure/teaching/pg-live-classes.repository";

/** Container de composição da Agenda do Estúdio (Estúdio IA v3 — Fase D, `juliapontes#124`). */
export interface AgendaContainer {
  readonly agendaService: AgendaService;
}

/**
 * Monta o `AgendaService` com os repositórios PostgreSQL, a porta do Google Calendar e o
 * relógio/log do sistema. Reutiliza o `bookingService` e o `calendarPort` do container de
 * booking (um único adaptador Google com cache de token compartilhado).
 *
 * @param rawEnv Ambiente lido (default `process.env`).
 * @returns Container pronto ou `INTERNAL_ERROR`/`VALIDATION_ERROR` quando o ambiente está incompleto.
 * @throws Propaga erro do PostgreSQL ao construir os repositórios (não conecta aqui).
 * @example
 * const container = createAgendaContainer();
 * if (container.ok) await container.data.agendaService.getAgendaEvents(actor, { fromIso, toIso });
 */
export function createAgendaContainer(
  rawEnv: Readonly<Record<string, string | undefined>> = process.env,
): Result<AgendaContainer, AppError> {
  const envRes = parseEnv(rawEnv);
  if (!envRes.ok) return envRes;
  const env = envRes.data;
  if (!env.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));
  }

  const bookingRes = createBookingContainer(rawEnv);
  if (!bookingRes.ok) return bookingRes;

  const clock = new SystemClockAdapter();
  const logger = createLogger({ level: env.LOG_LEVEL });
  const agendaService = new AgendaService({
    bookingService: bookingRes.data.bookingService,
    liveClassesRepo: new PgLiveClassesRepository(env.DATABASE_URL),
    agendaRepo: new PgAgendaRepository(env.DATABASE_URL),
    calendarPort: bookingRes.data.calendarPort,
    clock,
    logger,
  });

  return ok(Object.freeze({ agendaService }));
}
