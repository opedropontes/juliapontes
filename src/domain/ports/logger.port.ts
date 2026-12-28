/**
 * Níveis de severidade do logger estruturado, em ordem crescente de gravidade
 * (um logger configurado em `warn` descarta `debug` e `info`).
 */
export type LogLevel = "debug" | "info" | "warn" | "error";

/**
 * Contexto estruturado anexado a uma entrada de log: pares chave/valor serializáveis em JSON.
 * Chaves sensíveis (tokens, senhas, segredos, cookies…) e credenciais embutidas em strings
 * são redigidas pelo logger antes da serialização.
 */
export type LogContext = Readonly<Record<string, unknown>>;

/**
 * Porta hexagonal de log estruturado (juliapontes#72).
 * Implementação v1: `JsonLogger` (uma linha JSON por evento) em
 * `src/infrastructure/logging/logger.ts`; `src/application` consome esta porta por injeção.
 *
 * Convenção de uso: `msg` é o identificador estável do evento (`<módulo>.<evento>`,
 * ex.: `worker.heartbeat_failed`) e os dados variáveis vão em `context` — nunca no texto.
 *
 * @example
 * const log: LoggerPort = createLogger({ level: "info" });
 * log.warn("booking.outbox_drain_failed", { action: "reserve", error });
 */
export interface LoggerPort {
  /** Registra um evento de depuração (descartado quando o nível mínimo é `info` ou superior). */
  debug(msg: string, context?: LogContext): void;
  /** Registra um evento informativo de operação normal. */
  info(msg: string, context?: LogContext): void;
  /** Registra um alerta recuperável (o fluxo continua — fallback, retry, degradação). */
  warn(msg: string, context?: LogContext): void;
  /** Registra uma falha (exceção tratada, job que falhou, dependência indisponível). */
  error(msg: string, context?: LogContext): void;
}
