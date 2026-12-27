import type { ClockPort, HealthCheckPort, HealthReport } from "@/domain/ports/health-check.port";
import { ok, type AppError, type Result } from "@/domain/shared/result";

/**
 * Parâmetros de execução do caso de uso de verificação de saúde.
 */
export interface CheckHealthInput {
  /** Janela máxima (ms) desde o último heartbeat do worker para considerá-lo vivo (`WORKER_HEARTBEAT_MAX_AGE_MS`). */
  readonly workerMaxAgeMs: number;
}

/**
 * Caso de uso hexagonal de sondagem profunda (`/api/health`).
 * Regras:
 * - Banco indisponível (`down`) → status geral `degraded` (HTTP 503).
 * - Worker indisponível (`down`) → status geral `degraded` (HTTP 503).
 * - Worker em `degraded` (ex.: ambiente sem worker separado) com banco `up` → `ok` (HTTP 200).
 */
export class CheckHealthUseCase {
  constructor(
    private readonly healthCheck: HealthCheckPort,
    private readonly clock: ClockPort,
  ) {}

  /**
   * Executa a checagem paralela das dependências e devolve relatório imutável.
   */
  async execute(input: CheckHealthInput): Promise<Result<HealthReport, AppError>> {
    const [database, workerHeartbeat] = await Promise.all([
      this.healthCheck.checkDatabase(),
      this.healthCheck.checkWorkerHeartbeat(input.workerMaxAgeMs),
    ]);

    const isHealthy = database === "up" && workerHeartbeat !== "down";

    return ok(
      Object.freeze({
        status: isHealthy ? "ok" : "degraded",
        checks: Object.freeze({
          database,
          workerHeartbeat,
        }),
        timestamp: this.clock.now().toISOString(),
      }),
    );
  }
}
