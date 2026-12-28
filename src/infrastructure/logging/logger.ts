import type { LogContext, LogLevel, LoggerPort } from "@/domain/ports/logger.port";

/** Marcador que substitui o valor de chaves sensíveis e credenciais embutidas em texto. */
export const REDACTED_VALUE = "[REDACTED]";

const LEVEL_PRIORITY: Readonly<Record<LogLevel, number>> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const MAX_CONTEXT_DEPTH = 6;
const MAX_ERROR_STACK_CHARS = 4000;

/**
 * Fragmentos (já normalizados: minúsculas e sem separadores) que tornam uma chave sensível.
 * Um falso positivo (campo útil redigido) é preferível a vazar credencial para o Loki.
 */
const SENSITIVE_KEY_FRAGMENTS: readonly string[] = [
  "password",
  "passwd",
  "senha",
  "secret",
  "token",
  "authorization",
  "cookie",
  "credential",
  "apikey",
  "accesskey",
  "privatekey",
  "cvv",
  "cardnumber",
  "sessionid",
];

/** Credenciais que podem aparecer embutidas em strings (header Authorization e userinfo de URL). */
const SECRET_TEXT_PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/giu, `$1 ${REDACTED_VALUE}`],
  [/(\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+):[^@\s/]+@/giu, `$1:${REDACTED_VALUE}@`],
];

/** Destino de saída: recebe a linha JSON completa (terminada em `\n`) e o nível do evento. */
export type LogSink = (line: string, level: LogLevel) => void;

/** Opções de construção do logger (injetáveis em testes para determinismo). */
export interface LoggerOptions {
  /** Nível mínimo emitido (padrão `info`; valor inválido em runtime também cai em `info`). */
  readonly level?: LogLevel;
  /** Relógio injetável para o campo `time` (padrão `() => new Date()`). */
  readonly now?: () => Date;
  /** Destino da linha JSON (padrão: `stdout` para debug/info; `stderr` para warn/error). */
  readonly sink?: LogSink;
}

function readEnvLogLevel(): string | undefined {
  return typeof process !== "undefined" ? process.env?.LOG_LEVEL : undefined;
}

/**
 * Sink padrão: escreve a linha JSON em `stdout` (debug/info) ou `stderr` (warn/error) no Node.
 * Em componente de cliente (browser, sem `process.stdout`) cai no `console` nativo — este módulo
 * é o único lugar de `src/` autorizado a tocar `console` (gate da issue #72).
 */
function defaultSink(line: string, level: LogLevel): void {
  if (typeof process !== "undefined" && typeof process.stdout?.write === "function") {
    (level === "warn" || level === "error" ? process.stderr : process.stdout).write(line);
    return;
  }
  const emit = level === "warn" ? console.warn : level === "error" ? console.error : console.info;
  emit(line);
}

/**
 * Normaliza o valor bruto de `LOG_LEVEL` para um nível aceito.
 *
 * @param raw Valor lido do ambiente (pode ser `undefined`, vazio ou inválido).
 * @returns Um dos quatro `LogLevel`; qualquer valor inválido cai em `"info"` (fail-safe, igual ao `parseEnv`).
 * @throws Nunca lança.
 * @example resolveLogLevel("WARN"); // => "warn"
 * @example resolveLogLevel("verbose"); // => "info"
 */
export function resolveLogLevel(raw: string | undefined): LogLevel {
  const normalized = raw?.trim().toLowerCase();
  return normalized === "debug" ||
    normalized === "info" ||
    normalized === "warn" ||
    normalized === "error"
    ? normalized
    : "info";
}

/** Nome da chave (sem separadores e em minúsculas) contém algum fragmento sensível? */
function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/gu, "");
  return SENSITIVE_KEY_FRAGMENTS.some((fragment) => normalized.includes(fragment));
}

/** Redige credenciais embutidas em texto livre (`Bearer <token>`, `Basic <b64>`, `scheme://user:pass@host`). */
function sanitizeText(text: string): string {
  return SECRET_TEXT_PATTERNS.reduce((acc, [pattern, replacement]) => acc.replace(pattern, replacement), text);
}

/** Serializa um `Error` para `{ name, message, stack? }` com a mensagem/stack sanitizadas. */
function errorToRecord(error: Error): Record<string, unknown> {
  return {
    name: error.name,
    message: sanitizeText(error.message),
    ...(error.stack ? { stack: sanitizeText(error.stack.slice(0, MAX_ERROR_STACK_CHARS)) } : {}),
  };
}

/**
 * Copia um valor arbitrário para uma estrutura segura para `JSON.stringify`:
 * redige chaves sensíveis, sanitiza strings, converte `Error`/`Date`/`bigint`,
 * corta profundidade excessiva e quebra ciclos (`[Circular]`).
 */
function redactValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === "string") return sanitizeText(value);
  if (value === null || typeof value !== "object") {
    return typeof value === "bigint" ? value.toString() : value;
  }
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return errorToRecord(value);
  if (depth >= MAX_CONTEXT_DEPTH) return "[Truncated]";
  if (seen.has(value)) return "[Circular]";
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1, seen));
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = isSensitiveKey(key) ? REDACTED_VALUE : redactValue(entry, depth + 1, seen);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

/**
 * Redige um `context` de log (cópia rasa/profunda sem mutar a entrada do chamador).
 *
 * @param context Contexto bruto passado ao logger.
 * @returns Cópia com chaves sensíveis trocadas por `[REDACTED]` e strings sanitizadas.
 * @throws Nunca lança — ciclos, `Error`, `Date` e `bigint` são tratados.
 * @example redactLogContext({ token: "abc", userId: "u-1" }); // => { token: "[REDACTED]", userId: "u-1" }
 */
export function redactLogContext(context: LogContext): Record<string, unknown> {
  return redactValue(context, 0, new WeakSet<object>()) as Record<string, unknown>;
}

/**
 * Logger JSON de uma linha por evento, sem dependência externa (`JSON.stringify`).
 * Registro canônico: `{ level, time, msg, context? }` — `time` em ISO 8601 (UTC) e `context`
 * omitido quando a chamada não passa contexto. Pronto para o driver `json-file` do Docker
 * e para consulta `| json` no Loki (juliapontes#72).
 *
 * @example
 * const log = new JsonLogger({ level: "info" });
 * log.info("worker.started", { heartbeatIntervalMs: 15_000 });
 * // stdout: {"level":"info","time":"2026-12-27T23:30:00.000Z","msg":"worker.started","context":{"heartbeatIntervalMs":15000}}
 */
export class JsonLogger implements LoggerPort {
  private readonly minPriority: number;
  private readonly now: () => Date;
  private readonly sink: LogSink;

  constructor(options: LoggerOptions = {}) {
    this.minPriority = LEVEL_PRIORITY[resolveLogLevel(options.level)];
    this.now = options.now ?? (() => new Date());
    this.sink = options.sink ?? defaultSink;
  }

  /** Emite um evento de depuração (abaixo do nível mínimo configurado, é descartado). */
  debug(msg: string, context?: LogContext): void {
    this.emit("debug", msg, context);
  }

  /** Emite um evento informativo. */
  info(msg: string, context?: LogContext): void {
    this.emit("info", msg, context);
  }

  /** Emite um alerta recuperável (stderr no Node). */
  warn(msg: string, context?: LogContext): void {
    this.emit("warn", msg, context);
  }

  /** Emite uma falha (stderr no Node). */
  error(msg: string, context?: LogContext): void {
    this.emit("error", msg, context);
  }

  private emit(level: LogLevel, msg: string, context?: LogContext): void {
    if (LEVEL_PRIORITY[level] < this.minPriority) return;
    const record: Record<string, unknown> = {
      level,
      time: this.now().toISOString(),
      msg: sanitizeText(msg),
      ...(context === undefined ? {} : { context: redactLogContext(context) }),
    };
    this.sink(`${JSON.stringify(record)}\n`, level);
  }
}

/**
 * Cria um logger JSON com nível mínimo, relógio e sink injetáveis.
 *
 * @param options Opções de construção (padrão: nível `info`, relógio do sistema, sink stdout/stderr).
 * @returns Instância `LoggerPort` pronta para injeção em serviços/adaptadores.
 * @throws Nunca lança — nível inválido em runtime cai em `info`.
 * @example
 * const log = createLogger({ level: "debug" });
 * log.warn("ai_tutor.chat_failed", { provider: "GEMINI", status: 500 });
 */
export function createLogger(options: LoggerOptions = {}): LoggerPort {
  return new JsonLogger(options);
}

/**
 * Logger único do processo (worker, rotas e adaptadores): nível lido de `LOG_LEVEL`
 * (ausente/inválido cai em `info`). Chamadas de `src/application` recebem a porta
 * `LoggerPort` por injeção via container.
 */
export const logger: LoggerPort = createLogger({ level: resolveLogLevel(readEnvLogLevel()) });
