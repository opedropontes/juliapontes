import { count, eq } from "drizzle-orm";
import type { OutboxJobStatus } from "@/domain/booking/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import { OUTBOX_JOB_STATUSES, type MetricsSourcePort } from "@/domain/ports/metrics.port";
import { getDb } from "@/infrastructure/db/client";
import { outboxJobs, systemHeartbeats } from "@/infrastructure/db/schema";

const WORKER_SERVICE_NAME = "background-worker";

/** Relógio padrão do adaptador (relógio do sistema). */
const SYSTEM_CLOCK: ClockPort = { now: () => new Date() };

/**
 * Adaptador PostgreSQL da porta `MetricsSourcePort`.
 * - `countOutboxJobsByStatus`: `SELECT status, count(*) FROM outbox_jobs GROUP BY status`,
 *   completando com zero os status do enum sem linhas (garante série `DEAD_LETTER 0` explícita).
 * - `getWorkerHeartbeatAgeSeconds`: idade do registro `background-worker` em `system_heartbeats`
 *   (segundos, nunca negativa); `null` quando o worker nunca pulsou.
 * Sem `DATABASE_URL` lança erro explícito — o caso de uso registra a falha da fonte sem zerar gauges.
 */
export class PgMetricsAdapter implements MetricsSourcePort {
  constructor(
    private readonly databaseUrl: string | undefined,
    private readonly clock: ClockPort = SYSTEM_CLOCK,
  ) {}

  /**
   * Conta jobs de `outbox_jobs` por status.
   *
   * @returns Contagem congelada para todos os status de `OUTBOX_JOB_STATUSES`.
   * @throws Error Quando `DATABASE_URL` está ausente ou a consulta falha.
   * @example await new PgMetricsAdapter(url, clock).countOutboxJobsByStatus();
   * // => { PENDING: 4, RUNNING: 1, COMPLETED: 10, DEAD_LETTER: 2 }
   */
  async countOutboxJobsByStatus(): Promise<Readonly<Record<OutboxJobStatus, number>>> {
    const { db } = this.requireDb();
    const rows = await db
      .select({ status: outboxJobs.status, total: count() })
      .from(outboxJobs)
      .groupBy(outboxJobs.status);

    const totals = Object.fromEntries(
      OUTBOX_JOB_STATUSES.map((status) => [status, 0]),
    ) as Record<OutboxJobStatus, number>;
    for (const row of rows) {
      const status = row.status as OutboxJobStatus;
      const total = Number(row.total);
      if (Object.hasOwn(totals, status) && Number.isFinite(total)) {
        totals[status] = Math.max(0, total);
      }
    }
    return Object.freeze(totals);
  }

  /**
   * Idade em segundos do último heartbeat do `background-worker`.
   *
   * @returns Segundos desde `last_seen_at` (>= 0) ou `null` quando nunca houve heartbeat.
   * @throws Error Quando `DATABASE_URL` está ausente ou a consulta falha.
   * @example await new PgMetricsAdapter(url, clock).getWorkerHeartbeatAgeSeconds(); // => 12.5
   */
  async getWorkerHeartbeatAgeSeconds(): Promise<number | null> {
    const { db } = this.requireDb();
    const rows = await db
      .select({ lastSeenAt: systemHeartbeats.lastSeenAt })
      .from(systemHeartbeats)
      .where(eq(systemHeartbeats.serviceName, WORKER_SERVICE_NAME))
      .limit(1);

    const record = rows[0];
    if (!record) {
      return null;
    }

    const ageMs = this.clock.now().getTime() - record.lastSeenAt.getTime();
    return Number.isFinite(ageMs) ? Math.max(0, ageMs / 1000) : 0;
  }

  private requireDb(): ReturnType<typeof getDb> {
    if (!this.databaseUrl) {
      throw new Error("DATABASE_URL ausente: coleta de métricas de runtime indisponível.");
    }
    return getDb(this.databaseUrl);
  }
}
