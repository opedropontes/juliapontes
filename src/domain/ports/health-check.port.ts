/**
 * Estado individual de dependência monitorada no endpoint `/api/health`.
 */
export type DependencyStatus = "up" | "down" | "degraded";

/**
 * Relatório público seguro de saúde da aplicação (consumido por Coolify e UptimeRobot).
 */
export interface HealthReport {
  readonly status: "ok" | "degraded";
  readonly checks: {
    readonly database: DependencyStatus;
    readonly workerHeartbeat: DependencyStatus;
  };
  readonly timestamp: string;
}

/**
 * Porta hexagonal para sondagem de saúde de banco de dados e worker em background.
 */
export interface HealthCheckPort {
  /** Verifica conectividade de leitura básica no PostgreSQL. */
  checkDatabase(): Promise<DependencyStatus>;
  /** Verifica se o último heartbeat do worker está dentro da janela máxima aceita. */
  checkWorkerHeartbeat(maxAgeMs: number): Promise<DependencyStatus>;
}

/**
 * Porta hexagonal de relógio para determinismo absoluto em testes unitários.
 */
export interface ClockPort {
  now(): Date;
}
