import type { ClockPort } from "@/domain/ports/health-check.port";

/**
 * Adaptador de sistema da porta `ClockPort`: delega ao relógio UTC do processo
 * (`new Date()`), mantendo o domínio e os casos de uso testáveis com duplos determinísticos.
 *
 * @example
 * const service = new AssessmentsService(repo, new SystemClockAdapter());
 */
export class SystemClockAdapter implements ClockPort {
  /**
   * Retorna o instante atual do sistema.
   *
   * @returns Novo `Date` em UTC.
   *
   * @example
   * const now = new SystemClockAdapter().now();
   */
  now(): Date {
    return new Date();
  }
}
