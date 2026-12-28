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
 * Contrato (runbook §2 / juliapontes#64): o status agregado só é `ok` (HTTP 200)
 * quando o banco está `up` **e** o heartbeat do worker está `up` (dentro de
 * `WORKER_HEARTBEAT_MAX_AGE_MS`). Qualquer outro estado — banco `down`/`degraded`,
 * heartbeat ausente (`degraded`) ou expirado (`down`) — resulta em `degraded` (HTTP 503),
 * para que Coolify/UptimeRobot percebam o worker morto.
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

    const isHealthy = database === "up" && workerHeartbeat === "up";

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
