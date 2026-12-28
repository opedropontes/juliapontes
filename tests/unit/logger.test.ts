import { describe, expect, it, vi } from "vitest";
import type { LogLevel, LoggerPort } from "@/domain/ports/logger.port";
import { createLogger, logger, resolveLogLevel } from "@/infrastructure/logging/logger";

const FIXED_NOW = new Date("2026-12-27T23:30:00.000Z");
const REDACTED = "[REDACTED]";
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;

interface Captured {
  readonly line: string;
  readonly level: LogLevel;
}

/**
 * Cria um logger de teste com relógio fixo e sink em memória.
 *
 * @returns O logger (`LoggerPort`) e a lista onde cada linha emitida é acumulada.
 * @example
 * const { logger: log, lines } = createCapture();
 * log.info("worker.started", { n: 1 });
 * JSON.parse(lines[0]!.line);
 */
function createCapture(): { readonly logger: LoggerPort; readonly lines: Captured[] } {
  const lines: Captured[] = [];
  const log = createLogger({
    level: "debug",
    now: () => FIXED_NOW,
    sink: (line, level) => {
      lines.push({ line, level });
    },
  });
  return { logger: log, lines };
}

/** Faz o parse da única linha emitida e devolve o objeto JSON (tipado frouxamente para os asserts). */
function onlyRecord(lines: readonly Captured[]): Record<string, unknown> {
  expect(lines).toHaveLength(1);
  const entry = lines[0];
  if (!entry) throw new Error("nenhuma linha emitida");
  return JSON.parse(entry.line) as Record<string, unknown>;
}

/** Extrai o `context` (objeto) do registro emitido. */
function contextOf(record: Record<string, unknown>): Record<string, unknown> {
  return record.context as Record<string, unknown>;
}

describe("logger JSON estruturado — src/infrastructure/logging/logger.ts (juliapontes#72)", () => {
  it("emite uma linha JSON por chamada com level, time ISO 8601, msg e context", () => {
    const { logger: log, lines } = createCapture();

    log.debug("logtest.debug", { n: 1 });
    log.info("logtest.info", { n: 2 });
    log.warn("logtest.warn", { n: 3 });
    log.error("logtest.error", { n: 4 });

    expect(lines.map((entry) => entry.level)).toEqual(["debug", "info", "warn", "error"]);
    for (const entry of lines) {
      // Exatamente uma linha (terminada em \n) por chamada — pronto para o driver json-file do Docker.
      expect(entry.line.endsWith("\n")).toBe(true);
      expect(entry.line.indexOf("\n")).toBe(entry.line.length - 1);
      const record = JSON.parse(entry.line) as Record<string, unknown>;
      expect(Object.keys(record).sort()).toEqual(["context", "level", "msg", "time"]);
      expect(record.time).toBe(FIXED_NOW.toISOString());
      expect(String(record.time)).toMatch(ISO_UTC);
    }
    expect(lines.map((entry) => (JSON.parse(entry.line) as { msg: string }).msg)).toEqual([
      "logtest.debug",
      "logtest.info",
      "logtest.warn",
      "logtest.error",
    ]);
    expect(lines.map((entry) => (JSON.parse(entry.line) as { context: { n: number } }).context.n)).toEqual([
      1, 2, 3, 4,
    ]);
  });

  it("omite a chave context quando a chamada não traz contexto", () => {
    const { logger: log, lines } = createCapture();

    log.info("worker.started");

    const record = onlyRecord(lines);
    expect(record).toEqual({
      level: "info",
      time: FIXED_NOW.toISOString(),
      msg: "worker.started",
    });
    expect(record).not.toHaveProperty("context");
  });

  it("respeita o nível mínimo: default info descarta debug; warn descarta info", () => {
    const defaultLines: Captured[] = [];
    const defaultLog = createLogger({
      now: () => FIXED_NOW,
      sink: (line, level) => {
        defaultLines.push({ line, level });
      },
    });
    defaultLog.debug("logtest.debug_discardado");
    defaultLog.info("logtest.info_emitido");
    expect(defaultLines).toHaveLength(1);
    expect(JSON.parse(defaultLines[0]?.line ?? "{}")).toMatchObject({ msg: "logtest.info_emitido" });

    const warnLines: Captured[] = [];
    const warnLog = createLogger({
      level: "warn",
      now: () => FIXED_NOW,
      sink: (line, level) => {
        warnLines.push({ line, level });
      },
    });
    warnLog.debug("logtest.debug_descartado");
    warnLog.info("logtest.info_descartado");
    warnLog.warn("logtest.warn_emitido");
    warnLog.error("logtest.error_emitido");
    expect(warnLines.map((entry) => (JSON.parse(entry.line) as { msg: string }).msg)).toEqual([
      "logtest.warn_emitido",
      "logtest.error_emitido",
    ]);
  });

  it("resolveLogLevel aceita os quatro níveis (case-insensitive) e cai em info para valor inválido", () => {
    expect(resolveLogLevel("debug")).toBe("debug");
    expect(resolveLogLevel("info")).toBe("info");
    expect(resolveLogLevel("warn")).toBe("warn");
    expect(resolveLogLevel("error")).toBe("error");
    expect(resolveLogLevel(" WARN ")).toBe("warn");
    expect(resolveLogLevel("verbose")).toBe("info");
    expect(resolveLogLevel("")).toBe("info");
    expect(resolveLogLevel(undefined)).toBe("info");
  });

  it("redige chaves sensíveis em contexto plano, aninhado e dentro de arrays", () => {
    const { logger: log, lines } = createCapture();

    log.warn("auth.login_failed", {
      userId: "user-1",
      token: "tok-secreto-1",
      password: "hunter2-secreto",
      nested: { apiKey: "chave-api-secreta", clientSecret: "segredo-cliente", safe: "ok" },
      list: [{ refreshToken: "refresh-secreto" }, "texto-livre"],
    });

    const record = onlyRecord(lines);
    const context = contextOf(record);
    expect(context.userId).toBe("user-1");
    expect(context.token).toBe(REDACTED);
    expect(context.password).toBe(REDACTED);
    expect(context.nested).toEqual({ apiKey: REDACTED, clientSecret: REDACTED, safe: "ok" });
    expect(context.list).toEqual([{ refreshToken: REDACTED }, "texto-livre"]);

    const serialized = JSON.stringify(record);
    for (const secret of ["tok-secreto-1", "hunter2-secreto", "chave-api-secreta", "segredo-cliente", "refresh-secreto"]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("redige qualquer variação de chave sensível (camel/snake/kebab/maiúsculas)", () => {
    const { logger: log, lines } = createCapture();
    const sensitiveKeys = [
      "password",
      "newPassword",
      "passwordHash",
      "senha",
      "totpSecret",
      "access_token",
      "refreshToken",
      "authorization",
      "set-cookie",
      "credentials",
      "api_key",
      "x-api-key",
      "accessKeyId",
      "privateKey",
      "cvv",
      "cardNumber",
      "sessionId",
    ];

    log.info("logtest.redacao", Object.fromEntries(sensitiveKeys.map((key) => [key, `valor-${key}`])));

    const context = contextOf(onlyRecord(lines));
    for (const key of sensitiveKeys) {
      expect(context[key], key).toBe(REDACTED);
    }
  });

  it("preserva campos não sensíveis do contexto", () => {
    const { logger: log, lines } = createCapture();

    log.info("worker.billing_reconciliation_completed", {
      provider: "ASAAS",
      status: 200,
      checked: 3,
      updated: 1,
      ok: true,
      detail: "consulta concluída",
    });

    expect(contextOf(onlyRecord(lines))).toEqual({
      provider: "ASAAS",
      status: 200,
      checked: 3,
      updated: 1,
      ok: true,
      detail: "consulta concluída",
    });
  });

  it("redige credenciais embutidas em strings (Bearer/Basic e userinfo de URL)", () => {
    const { logger: log, lines } = createCapture();

    log.warn("provider.http_failed", {
      detail: "chamada recusada com Authorization: Bearer sk-vivo-123456",
      basic: "Basic dXNlcjpzZW5oYQ==",
      dsn: "postgresql://juliapontes:senha-do-banco@postgres:5432/juliapontes",
      msgLimpa: "consulta concluída",
    });

    const record = onlyRecord(lines);
    const context = contextOf(record);
    expect(context.detail).toBe("chamada recusada com Authorization: Bearer [REDACTED]");
    expect(context.basic).toBe("Basic [REDACTED]");
    expect(context.dsn).toBe(`postgresql://juliapontes:${REDACTED}@postgres:5432/juliapontes`);
    expect(context.msgLimpa).toBe("consulta concluída");
    const serialized = JSON.stringify(record);
    expect(serialized).not.toContain("sk-vivo-123456");
    expect(serialized).not.toContain("dXNlcjpzZW5oYQ==");
    expect(serialized).not.toContain("senha-do-banco");
  });

  it("redige também a string de msg (nunca vaza segredo passado no texto)", () => {
    const { logger: log, lines } = createCapture();

    log.error("falha com Authorization: Bearer segredo-no-texto");

    const record = onlyRecord(lines);
    expect(record.msg).toBe("falha com Authorization: Bearer [REDACTED]");
    expect(JSON.stringify(record)).not.toContain("segredo-no-texto");
  });

  it("serializa Error como { name, message, stack } sem vazar segredo na mensagem ou no stack", () => {
    const { logger: log, lines } = createCapture();
    const boom = new Error("falha ao chamar provider com Bearer segredo-do-stack");

    log.error("ai_tutor.chat_failed", { error: boom });

    const error = contextOf(onlyRecord(lines)).error as Record<string, unknown>;
    expect(error.name).toBe("Error");
    expect(error.message).toBe("falha ao chamar provider com Bearer [REDACTED]");
    expect(String(error.stack)).toContain("Error:");
    expect(JSON.stringify(error)).not.toContain("segredo-do-stack");
  });

  it("mantém valores lançados que não são Error (string/objeto) sem lançar", () => {
    const { logger: log, lines } = createCapture();

    log.error("worker.outbox_failed", { error: "erro desconhecido" });

    expect(contextOf(onlyRecord(lines)).error).toBe("erro desconhecido");
  });

  it("não quebra com referência circular, Date e bigint", () => {
    const { logger: log, lines } = createCapture();
    const circular: Record<string, unknown> = { name: "ciclo" };
    circular.self = circular;

    log.info("logtest.tipos", {
      circular,
      at: new Date("2026-12-27T21:00:00.000Z"),
      big: 10n,
    });

    const context = contextOf(onlyRecord(lines));
    expect(context.circular).toEqual({ name: "ciclo", self: "[Circular]" });
    expect(context.at).toBe("2026-12-27T21:00:00.000Z");
    expect(context.big).toBe("10");
  });

  it("sink padrão: info vai para stdout e warn/error para stderr", () => {
    const outSpy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const errSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      const fresh = createLogger({ now: () => FIXED_NOW });
      fresh.info("logtest.stdout", { n: 1 });
      fresh.debug("logtest.debug_descartado");
      fresh.warn("logtest.stderr_warn", { n: 2 });
      fresh.error("logtest.stderr_error", { n: 3 });

      const msgOf = (lines: readonly unknown[]): string[] =>
        lines
          .map((line) => String(line))
          .filter((line) => line.includes("logtest."))
          .map((line) => (JSON.parse(line) as { msg: string }).msg);

      expect(msgOf(outSpy.mock.calls.map((call) => call[0]))).toEqual(["logtest.stdout"]);
      expect(msgOf(errSpy.mock.calls.map((call) => call[0]))).toEqual([
        "logtest.stderr_warn",
        "logtest.stderr_error",
      ]);
    } finally {
      outSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it("singleton logger: error sai como JSON estruturado no stderr (independente do LOG_LEVEL)", () => {
    const errSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      logger.error("logtest.singleton", { probe: true });

      const parsed = errSpy.mock.calls
        .map((call) => String(call[0]))
        .filter((line) => line.includes("logtest.singleton"))
        .map((line) => JSON.parse(line) as Record<string, unknown>);

      expect(parsed).toHaveLength(1);
      expect(parsed[0]).toMatchObject({ level: "error", msg: "logtest.singleton", context: { probe: true } });
      expect(Date.parse(String(parsed[0]?.time))).not.toBeNaN();
    } finally {
      errSpy.mockRestore();
    }
  });
});
