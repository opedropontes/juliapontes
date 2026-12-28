import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appMetricsRegistry } from "@/infrastructure/metrics/app-metrics";
import { PgHealthCheckAdapter } from "@/infrastructure/health/pg-health-check.adapter";
import { PgMetricsAdapter } from "@/infrastructure/metrics/pg-metrics.adapter";

import { GET } from "@/app/api/metrics/route";

const TOKEN = "metrics-token-de-teste-123";
const DB_URL = "postgresql://juliapontes:***@127.0.0.1:5432/juliapontes";

function metricsRequest(path = "/api/metrics", headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://localhost${path}`, { method: "GET", headers });
}

interface CollectorStubs {
  readonly database?: "up" | "down" | "degraded";
  readonly worker?: "up" | "down" | "degraded";
  readonly outbox?: Record<"PENDING" | "RUNNING" | "COMPLETED" | "DEAD_LETTER", number>;
  readonly heartbeatAge?: number | null;
  readonly outboxError?: Error;
}

function stubCollectors(options: CollectorStubs = {}): void {
  vi.spyOn(PgHealthCheckAdapter.prototype, "checkDatabase").mockResolvedValue(
    options.database ?? "up",
  );
  vi.spyOn(PgHealthCheckAdapter.prototype, "checkWorkerHeartbeat").mockResolvedValue(
    options.worker ?? "up",
  );
  const outboxSpy = vi.spyOn(PgMetricsAdapter.prototype, "countOutboxJobsByStatus");
  if (options.outboxError) {
    outboxSpy.mockRejectedValue(options.outboxError);
  } else {
    outboxSpy.mockResolvedValue(
      options.outbox ?? { PENDING: 4, RUNNING: 1, COMPLETED: 10, DEAD_LETTER: 2 },
    );
  }
  vi.spyOn(PgMetricsAdapter.prototype, "getWorkerHeartbeatAgeSeconds").mockResolvedValue(
    options.heartbeatAge === undefined ? 12.5 : options.heartbeatAge,
  );
}

describe("GET /api/metrics — formato Prometheus e token (juliapontes#73)", () => {
  beforeEach(() => {
    appMetricsRegistry.reset();
    vi.stubEnv("DATABASE_URL", DB_URL);
    vi.stubEnv("METRICS_TOKEN", TOKEN);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("sem token → 401 com envelope canônico e sem vazar métricas", async () => {
    const response = await GET(metricsRequest());

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHORIZED");
    const raw = JSON.stringify(body);
    expect(raw).not.toContain("http_requests_total");
    expect(raw).not.toContain(TOKEN);
  });

  it("token errado → 401", async () => {
    const response = await GET(metricsRequest("/api/metrics", { Authorization: "Bearer errado" }));
    expect(response.status).toBe(401);
  });

  it("sem METRICS_TOKEN configurado → 401 mesmo com Bearer presente (fail closed)", async () => {
    vi.stubEnv("METRICS_TOKEN", "");
    const response = await GET(metricsRequest("/api/metrics", { Authorization: `Bearer ${TOKEN}` }));
    expect(response.status).toBe(401);
  });

  it("ambiente inválido → 401 (não expõe configuração nem métricas)", async () => {
    vi.stubEnv("DATABASE_URL", "mysql://invalido");
    const response = await GET(metricsRequest("/api/metrics", { Authorization: `Bearer ${TOKEN}` }));
    expect(response.status).toBe(401);
  });

  it("Authorization: Bearer <METRICS_TOKEN> → 200 com texto Prometheus completo", async () => {
    stubCollectors();

    const response = await GET(metricsRequest("/api/metrics", { Authorization: `Bearer ${TOKEN}` }));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; version=0.0.4; charset=utf-8");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const text = await response.text();

    expect(text).toContain("# HELP http_requests_total");
    expect(text).toContain("# TYPE http_requests_total counter");
    expect(text).toContain("# TYPE http_request_duration_seconds histogram");
    expect(text).toContain('outbox_jobs{status="PENDING"} 4');
    expect(text).toContain('outbox_jobs{status="RUNNING"} 1');
    expect(text).toContain('outbox_jobs{status="COMPLETED"} 10');
    expect(text).toContain('outbox_jobs{status="DEAD_LETTER"} 2');
    expect(text).toContain("worker_heartbeat_age_seconds 12.5");
    expect(text).toContain('health_status{check="overall"} 1');
    expect(text).toContain('health_status{check="database"} 1');
    expect(text).toContain('health_status{check="worker_heartbeat"} 1');
    expect(text.endsWith("\n")).toBe(true);
  });

  it("?token=<METRICS_TOKEN> na query string → 200", async () => {
    stubCollectors();
    const response = await GET(metricsRequest(`/api/metrics?token=${TOKEN}`));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("outbox_jobs{status=\"DEAD_LETTER\"} 2");
  });

  it("worker que nunca pulsou → worker_heartbeat_age_seconds +Inf e health degradado (200)", async () => {
    stubCollectors({ worker: "degraded", heartbeatAge: null });

    const response = await GET(metricsRequest("/api/metrics", { Authorization: `Bearer ${TOKEN}` }));

    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain("worker_heartbeat_age_seconds +Inf");
    expect(text).toContain('health_status{check="worker_heartbeat"} 0');
    expect(text).toContain('health_status{check="overall"} 0');
    expect(text).toContain('health_status{check="database"} 1');
  });

  it("falha ao consultar outbox → 200 com métricas de processo e metrics_collection_errors_total", async () => {
    stubCollectors({ outboxError: new Error("timeout") });

    const response = await GET(metricsRequest("/api/metrics", { Authorization: `Bearer ${TOKEN}` }));

    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('metrics_collection_errors_total{source="outbox"} 1');
    expect(text).not.toContain('outbox_jobs{status="PENDING"}');
    expect(text).toContain('health_status{check="overall"} 1');
  });

  it("banco fora → 200 com health_status database/overall 0 e gauges de outbox não zerados na falha", async () => {
    stubCollectors({ database: "down", worker: "down", outboxError: new Error("db down") });

    const response = await GET(metricsRequest("/api/metrics", { Authorization: `Bearer ${TOKEN}` }));

    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('health_status{check="database"} 0');
    expect(text).toContain('health_status{check="overall"} 0');
    expect(text).toContain('metrics_collection_errors_total{source="outbox"} 1');
  });
});
