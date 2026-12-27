/**
 * Estado individual de dependência monitorada no endpoint `/api/health`.
 */
export type DependencyStatus = "up" | "down" | "degraded";

/**
 * Relatório público seguro de saúde da aplicação (consumido por Coolify e UptimeRobot).
 */
export interface HealthReport {
  /** Status agregado: `ok` (HTTP 200) ou `degraded` (HTTP 503). */
  readonly status: "ok" | "degraded";
  /** Estado individual das dependências monitoradas (`database` e `workerHeartbeat`). */
  readonly checks: {
    /** Estado da conectividade de leitura com o PostgreSQL. */
    readonly database: DependencyStatus;
    /** Estado do último heartbeat do worker dentro da janela máxima aceita. */
    readonly workerHeartbeat: DependencyStatus;
  };
  /** Instante da checagem em ISO 8601 (UTC), lido do `ClockPort`. */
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
  /** Instante atual (relógio injetado para determinismo em testes). */
  now(): Date;
}
