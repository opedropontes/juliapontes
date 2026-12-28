import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const WORKER_SOURCE = readFileSync(resolve(ROOT, "src/worker/index.ts"), "utf8");
const PROD_COMPOSE = readFileSync(resolve(ROOT, "docker-compose.prod.yml"), "utf8");

/** Recorta o corpo de uma função assíncrona nomeada (`const <name> = async ... { ... }`). */
function readAsyncFunctionBody(source: string, name: string): string {
  const start = source.indexOf(`const ${name} = async`);
  if (start < 0) throw new Error(`função ${name} ausente no worker`);
  const end = source.indexOf("  };", start);
  return source.slice(start, end < 0 ? undefined : end);
}

/**
 * Guarda estática do critério "Instrumentação HTTP + worker" (juliapontes#73):
 * o worker sobe o `/metrics` interno protegido por token, atualiza os gauges de
 * `outbox_jobs` após cada ciclo e fecha o servidor no shutdown gracioso.
 */
describe("worker — instrumentação Prometheus e gauges do outbox (juliapontes#73)", () => {
  it("lê METRICS_TOKEN e WORKER_METRICS_PORT do contrato de ambiente", () => {
    expect(WORKER_SOURCE).toContain("METRICS_TOKEN");
    expect(WORKER_SOURCE).toContain("WORKER_METRICS_PORT");
    expect(WORKER_SOURCE).toMatch(
      /const\s*\{[^}]*WORKER_METRICS_PORT[^}]*\}\s*=\s*envResult\.data/su,
    );
  });

  it("sobe o servidor interno com o refresher de gauges e trata erro de bind sem derrubar o worker", () => {
    expect(WORKER_SOURCE).toContain("startWorkerMetricsServer(");
    expect(WORKER_SOURCE).toContain("createOutboxGaugeRefresher(");
    expect(WORKER_SOURCE).toMatch(/metricsServer\.on\("error"/u);
    expect(WORKER_SOURCE).toContain('logger.error("worker.metrics_server_error"');
    expect(WORKER_SOURCE).toContain('logger.info("worker.metrics_server_started"');
    // O token nunca é logado.
    expect(WORKER_SOURCE).not.toMatch(/logger\.\w+\("worker\.metrics_server_started"[^)]*token/iu);
  });

  it("atualiza os gauges do outbox depois de cada ciclo de runOutboxJobs", () => {
    const body = readAsyncFunctionBody(WORKER_SOURCE, "runOutboxJobs");
    expect(body).toContain("outboxProcessor.processPendingJobs(10)");
    expect(body).toContain("await refreshOutboxGauges();");
    // O refresh roda fora do try/catch do processamento (o refresher nunca lança).
    expect(body).toMatch(/await refreshOutboxGauges\(\);\s*$/u);
  });

  it("fecha o servidor de métricas no shutdown gracioso antes do process.exit", () => {
    const shutdownStart = WORKER_SOURCE.indexOf("const shutdown = async");
    const shutdownBody = WORKER_SOURCE.slice(shutdownStart);
    expect(shutdownBody).toContain("metricsServer?.close()");
    expect(shutdownBody.indexOf("metricsServer?.close()")).toBeLessThan(
      shutdownBody.indexOf("process.exit(0)"),
    );
  });

  it("injeta METRICS_TOKEN e WORKER_METRICS_PORT no runtime de produção (compose)", () => {
    expect(PROD_COMPOSE).toContain("METRICS_TOKEN: ${METRICS_TOKEN}");
    expect(PROD_COMPOSE).toContain("WORKER_METRICS_PORT: ${WORKER_METRICS_PORT:-9464}");
  });
});
