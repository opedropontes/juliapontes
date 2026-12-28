/**
 * Estado individual de dependência monitorada no endpoint `/api/health`.
 * - `up`: dependência saudável (consulta ok / heartbeat dentro da janela máxima).
 * - `down`: dependência respondeu e está indisponível (consulta falhou / heartbeat expirado).
 * - `degraded`: estado indeterminado (sem configuração, sem registro de heartbeat ou leitura inválida).
 */
export type DependencyStatus = "up" | "down" | "degraded";

/**
 * Relatório público seguro de saúde da aplicação (consumido por Coolify e UptimeRobot).
 */
export interface HealthReport {
  /** Status agregado: `ok` (HTTP 200) somente quando `database` e `workerHeartbeat` são `up`; qualquer outro estado → `degraded` (HTTP 503). */
  readonly status: "ok" | "degraded";
  /** Estado individual das dependências monitoradas (`database` e `workerHeartbeat`). */
  readonly checks: {
    /** Estado da conectividade de leitura com o PostgreSQL. */
    readonly database: DependencyStatus;
    /** Estado do último heartbeat do worker: `up` dentro de `WORKER_HEARTBEAT_MAX_AGE_MS`; `down` expirado; `degraded` ausente/indeterminado. */
    readonly workerHeartbeat: DependencyStatus;
  };
  /** Instante da checagem em ISO 8601 (UTC), lido do `ClockPort`. */
  readonly timestamp: string;
}

/**
 * Porta hexagonal para sondagem de saúde de banco de dados e worker em background.
 */
export interface HealthCheckPort {
  /** Verifica conectividade de leitura básica no PostgreSQL (`up`/`down`/`degraded`). */
  checkDatabase(): Promise<DependencyStatus>;
  /** Verifica o último heartbeat do worker: `up` se dentro de `maxAgeMs`, `down` se expirado, `degraded` se ausente/indeterminado. */
  checkWorkerHeartbeat(maxAgeMs: number): Promise<DependencyStatus>;
}

/**
 * Porta hexagonal de relógio para determinismo absoluto em testes unitários.
 */
export interface ClockPort {
  /** Instante atual (relógio injetado para determinismo em testes). */
  now(): Date;
}
