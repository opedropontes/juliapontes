import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoggerPort } from "@/domain/ports/logger.port";
import { appMetricsRegistry, applyOutboxJobCounts } from "@/infrastructure/metrics/app-metrics";
import { createOutboxGaugeRefresher, startWorkerMetricsServer } from "@/worker/metrics-server";

const TOKEN = "worker-metrics-token-123";
const openServers: Server[] = [];

type LogFn = (msg: string, context?: Readonly<Record<string, unknown>>) => void;

interface LoggerStub {
  readonly port: LoggerPort;
  readonly warn: ReturnType<typeof vi.fn<LogFn>>;
  readonly error: ReturnType<typeof vi.fn<LogFn>>;
}

function loggerStub(): LoggerStub {
  const warn = vi.fn<LogFn>();
  const error = vi.fn<LogFn>();
  const port: LoggerPort = {
    debug: () => undefined,
    info: () => undefined,
    warn,
    error,
  };
  return { port, warn, error };
}

async function startServer(options: {
  token?: string | undefined;
  collect?: () => Promise<void>;
  logger?: LoggerPort;
} = {}): Promise<string> {
  const server = startWorkerMetricsServer({
    port: 0,
    host: "127.0.0.1",
    token: "token" in options ? options.token : TOKEN,
    collect: options.collect,
    logger: options.logger,
  });
  openServers.push(server);
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

describe("servidor /metrics interno do worker (juliapontes#73)", () => {
  beforeEach(() => {
    appMetricsRegistry.reset();
  });

  afterEach(async () => {
    await Promise.all(
      openServers.splice(0).map(
        (server) =>
          new Promise<void>((resolve) => {
            server.close(() => resolve());
          }),
      ),
    );
  });

  it("responde 200 em formato Prometheus com Bearer válido e executa o collect antes de renderizar", async () => {
    const collect = vi.fn(async () => {
      applyOutboxJobCounts({ PENDING: 3, RUNNING: 1, COMPLETED: 8, DEAD_LETTER: 2 });
    });
    const url = await startServer({ collect });

    const response = await fetch(`${url}/metrics`, { headers: { Authorization: `Bearer ${TOKEN}` } });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; version=0.0.4; charset=utf-8");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const text = await response.text();
    expect(text).toContain("# HELP outbox_jobs");
    expect(text).toContain('outbox_jobs{status="DEAD_LETTER"} 2');
    expect(text).toContain('outbox_jobs{status="PENDING"} 3');
    expect(collect).toHaveBeenCalledTimes(1);
  });

  it("aceita ?token= na query string", async () => {
    const url = await startServer({ collect: async () => undefined });
    const response = await fetch(`${url}/metrics?token=${TOKEN}`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("# TYPE outbox_jobs gauge");
  });

  it("sem token, token errado ou METRICS_TOKEN ausente → 401 text/plain sem métricas", async () => {
    const url = await startServer({ collect: async () => undefined });

    for (const response of [
      await fetch(`${url}/metrics`),
      await fetch(`${url}/metrics`, { headers: { Authorization: "Bearer errado" } }),
    ]) {
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toContain("Bearer");
      expect(await response.text()).not.toContain("outbox_jobs");
    }

    const unconfigured = await startServer({ token: undefined });
    const failClosed = await fetch(`${unconfigured}/metrics`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    expect(failClosed.status).toBe(401);
  });

  it("falha no collect não derruba o scrape: 200 + metrics_collection_errors_total e log warn", async () => {
    const logger = loggerStub();
    const url = await startServer({
      logger: logger.port,
      collect: async () => {
        throw new Error("db down");
      },
    });

    const response = await fetch(`${url}/metrics`, { headers: { Authorization: `Bearer ${TOKEN}` } });

    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('metrics_collection_errors_total{source="outbox"} 1');
    expect(logger.warn).toHaveBeenCalledWith(
      "worker.metrics_collect_failed",
      expect.objectContaining({ error: expect.any(Error) }),
    );
  });

  it("rota desconhecida → 404 e método não-GET → 405", async () => {
    const url = await startServer({ collect: async () => undefined });

    const notFound = await fetch(`${url}/outra`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    expect(notFound.status).toBe(404);

    const post = await fetch(`${url}/metrics`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET");
  });

  it("createOutboxGaugeRefresher publica gauges e converte falha em métrica + warn sem lançar", async () => {
    const logger = loggerStub();
    const ok = createOutboxGaugeRefresher(
      {
        countOutboxJobsByStatus: async () => ({
          PENDING: 0,
          RUNNING: 0,
          COMPLETED: 5,
          DEAD_LETTER: 1,
        }),
        getWorkerHeartbeatAgeSeconds: async () => 1,
      },
      logger.port,
    );
    await ok();
    expect(appMetricsRegistry.render()).toContain('outbox_jobs{status="DEAD_LETTER"} 1');

    const failing = createOutboxGaugeRefresher(
      {
        countOutboxJobsByStatus: async () => {
          throw new Error("db down");
        },
        getWorkerHeartbeatAgeSeconds: async () => 1,
      },
      logger.port,
    );
    await expect(failing()).resolves.toBeUndefined();
    expect(appMetricsRegistry.render()).toContain('metrics_collection_errors_total{source="outbox"} 1');
    expect(logger.warn).toHaveBeenCalledWith(
      "worker.metrics_collect_failed",
      expect.objectContaining({ error: expect.any(Error) }),
    );
  });
});
