import type { CheckHealthUseCase } from "@/application/health/check-health";
import type {
  ClockPort,
  DependencyStatus,
  HealthReport,
} from "@/domain/ports/health-check.port";
import type {
  CollectedMetrics,
  MetricsSourceName,
  MetricsSourcePort,
} from "@/domain/ports/metrics.port";

/** Parâmetros da coleta de métricas de runtime. */
export interface CollectMetricsInput {
  /** Janela máxima (ms) desde o último heartbeat do worker para considerá-lo `up`. */
  readonly workerMaxAgeMs: number;
}

/**
 * Caso de uso de coleta das métricas de runtime expostas em `GET /api/metrics`
 * (e reutilizado pelo `/metrics` do worker para os gauges de `outbox_jobs`).
 *
 * Executa em paralelo o relatório de saúde (`CheckHealthUseCase`), a contagem de
 * `outbox_jobs` por status e a idade do heartbeat do worker. Falha em uma fonte é
 * isolada (`failures` + campo `null`) — o scrape continua servindo as demais métricas.
 *
 * @example
 * const collected = await new CollectMetricsUseCase(source, checkHealth, clock)
 *   .execute({ workerMaxAgeMs: 60_000 });
 * // => { health: {...}, outboxJobsByStatus: { PENDING: 4, ... }, workerHeartbeatAgeSeconds: 12.5, failures: [] }
 */
export class CollectMetricsUseCase {
  constructor(
    private readonly source: MetricsSourcePort,
    private readonly checkHealth: CheckHealthUseCase,
    private readonly clock: ClockPort,
  ) {}

  /**
   * Coleta o snapshot de runtime tolerando falhas parciais de fonte.
   *
   * @param input Janela máxima do heartbeat do worker (`WORKER_HEARTBEAT_MAX_AGE_MS`).
   * @returns Snapshot imutável; nunca rejeita (falhas viram `failures` + campo `null`).
   * @throws Nunca lança — rejeições das fontes são convertidas em `failures`.
   * @example
   * const snapshot = await useCase.execute({ workerMaxAgeMs: 60_000 });
   */
  async execute(input: CollectMetricsInput): Promise<CollectedMetrics> {
    const [healthResult, outboxResult, heartbeatResult] = await Promise.allSettled([
      this.checkHealth.execute(input),
      this.source.countOutboxJobsByStatus(),
      this.source.getWorkerHeartbeatAgeSeconds(),
    ]);

    const failures: MetricsSourceName[] = [];

    let outboxJobsByStatus: CollectedMetrics["outboxJobsByStatus"] = null;
    if (outboxResult.status === "fulfilled") {
      outboxJobsByStatus = outboxResult.value;
    } else {
      failures.push("outbox");
    }

    let workerHeartbeatAgeSeconds: number | null = null;
    if (heartbeatResult.status === "fulfilled") {
      workerHeartbeatAgeSeconds = heartbeatResult.value;
    } else {
      failures.push("heartbeat");
    }

    const health: HealthReport =
      healthResult.status === "fulfilled" && healthResult.value.ok
        ? healthResult.value.data
        : this.degradedReport();

    return Object.freeze({
      health,
      outboxJobsByStatus,
      workerHeartbeatAgeSeconds,
      failures: Object.freeze(failures),
    });
  }

  private degradedReport(): HealthReport {
    const down: DependencyStatus = "down";
    return Object.freeze({
      status: "degraded",
      checks: Object.freeze({ database: down, workerHeartbeat: down }),
      timestamp: this.clock.now().toISOString(),
    });
  }
}
