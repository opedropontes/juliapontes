import type { OutboxJobStatus } from "@/domain/booking/types";
import type { HealthReport } from "@/domain/ports/health-check.port";

/** Todos os status possíveis de `outbox_jobs` (ordem estável para gauges e relatórios). */
export const OUTBOX_JOB_STATUSES: readonly OutboxJobStatus[] = Object.freeze([
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "DEAD_LETTER",
]);

/** Fontes de coleta de runtime cujo erro é contabilizado em `metrics_collection_errors_total`. */
export type MetricsSourceName = "outbox" | "heartbeat";

/**
 * Porta hexagonal de leitura das métricas de runtime persistidas no PostgreSQL
 * (consumidas no scrape de `GET /api/metrics` e pelo `/metrics` do worker).
 */
export interface MetricsSourcePort {
  /**
   * Conta os jobs de `outbox_jobs` agrupados por status (todos os status de `OUTBOX_JOB_STATUSES`,
   * inclusive `DEAD_LETTER`; status sem linhas valem 0).
   *
   * @returns Mapa status → contagem.
   * @throws Erro de infraestrutura do repositório quando o banco está indisponível.
   * @example await source.countOutboxJobsByStatus(); // => { PENDING: 4, RUNNING: 1, COMPLETED: 10, DEAD_LETTER: 0 }
   */
  countOutboxJobsByStatus(): Promise<Readonly<Record<OutboxJobStatus, number>>>;

  /**
   * Idade em segundos do último heartbeat do worker (`background-worker`).
   *
   * @returns Segundos desde `last_seen_at` (>= 0) ou `null` quando o worker nunca pulsou.
   * @throws Erro de infraestrutura do repositório quando o banco está indisponível.
   * @example await source.getWorkerHeartbeatAgeSeconds(); // => 12.5
   */
  getWorkerHeartbeatAgeSeconds(): Promise<number | null>;
}

/**
 * Snapshot da coleta de métricas de runtime no instante do scrape.
 * Campos nulos acompanhados de `failures` indicam falha de coleta (o gauge não deve ser zerado).
 */
export interface CollectedMetrics {
  /** Relatório de saúde (banco + heartbeat do worker) no instante do scrape. */
  readonly health: HealthReport;
  /** Contagem de `outbox_jobs` por status; `null` quando a consulta falhou. */
  readonly outboxJobsByStatus: Readonly<Record<OutboxJobStatus, number>> | null;
  /** Idade (s) do heartbeat do worker; `null` quando nunca houve heartbeat ou a consulta falhou (ver `failures`). */
  readonly workerHeartbeatAgeSeconds: number | null;
  /** Fontes cuja coleta falhou neste scrape. */
  readonly failures: readonly MetricsSourceName[];
}
