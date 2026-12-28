import { beforeEach, describe, expect, it } from "vitest";
import {
  appMetricsRegistry,
  applyCollectedMetrics,
  applyOutboxJobCounts,
  normalizeHttpMethod,
  normalizeRouteLabel,
  recordHttpRequest,
} from "@/infrastructure/metrics/app-metrics";

const ALL_STATUSES = ["PENDING", "RUNNING", "COMPLETED", "DEAD_LETTER"] as const;

function outboxZero(): Record<(typeof ALL_STATUSES)[number], number> {
  return { PENDING: 0, RUNNING: 0, COMPLETED: 0, DEAD_LETTER: 0 };
}

describe("métricas da aplicação — labels normalizadas e gauges (juliapontes#73)", () => {
  beforeEach(() => {
    appMetricsRegistry.reset();
  });

  it.each([
    ["/api/health", "/api/health"],
    ["/api/health/", "/api/health"],
    ["/api/booking/slots?date=2027-01-04", "/api/booking/slots"],
    ["/api/admin/users/3f1c2a9e-8b7d-4c1e-9f2a-1b2c3d4e5f60/role", "/api/admin/users/:id/role"],
    ["/api/lms/lessons/12345/progress", "/api/lms/lessons/:id/progress"],
    ["/api/free-resources/9f8e7d6c5b4a39281706f5e4d3c2b1a0/download", "/api/free-resources/:id/download"],
    ["/api/certificates/verify/JP-2027-AbC123xYz", "/api/certificates/verify/:id"],
    [
      "/api/blog/um-slug-de-post-exageradamente-comprido-para-label",
      "/api/blog/:id",
    ],
    ["/api/media/abc%20def", "/api/media/:id"],
    ["/", "other"],
    ["/qualquer/coisa", "other"],
    [`/api/${"a".repeat(300)}`, "other"],
  ])("normaliza a rota %s → %s (cardinalidade controlada)", (input, expected) => {
    expect(normalizeRouteLabel(input)).toBe(expected);
  });

  it.each([
    ["GET", "GET"],
    ["post", "POST"],
    ["Delete", "DELETE"],
    ["PROPFIND", "OTHER"],
    ["", "OTHER"],
  ])("normaliza o método %s → %s", (input, expected) => {
    expect(normalizeHttpMethod(input)).toBe(expected);
  });

  it("recordHttpRequest incrementa counter por rota/status e observa o histograma de latência", () => {
    recordHttpRequest({ method: "GET", route: "/api/health", status: 200, durationSeconds: 0.042 });
    recordHttpRequest({ method: "GET", route: "/api/health", status: 200, durationSeconds: 0.058 });
    recordHttpRequest({ method: "POST", route: "/api/booking/reserve", status: 500, durationSeconds: 1.2 });

    const text = appMetricsRegistry.render();
    expect(text).toContain('http_requests_total{method="GET",route="/api/health",status="200"} 2');
    expect(text).toContain(
      'http_requests_total{method="POST",route="/api/booking/reserve",status="500"} 1',
    );
    expect(text).toContain(
      'http_request_duration_seconds_count{method="GET",route="/api/health"} 2',
    );
    expect(text).toContain('http_request_duration_seconds_sum{method="GET",route="/api/health"} 0.1');
    expect(text).toContain(
      'http_request_duration_seconds_bucket{method="POST",route="/api/booking/reserve",le="1"} 0',
    );
    expect(text).toContain(
      'http_request_duration_seconds_bucket{method="POST",route="/api/booking/reserve",le="2.5"} 1',
    );
    expect(text).toContain(
      'http_request_duration_seconds_bucket{method="POST",route="/api/booking/reserve",le="+Inf"} 1',
    );
  });

  it("applyOutboxJobCounts publica todos os status (inclusive DEAD_LETTER com zero explícito)", () => {
    applyOutboxJobCounts({ ...outboxZero(), PENDING: 4, DEAD_LETTER: 2 });

    const text = appMetricsRegistry.render();
    for (const status of ALL_STATUSES) {
      expect(text).toContain(`outbox_jobs{status="${status}"} `);
    }
    expect(text).toContain('outbox_jobs{status="PENDING"} 4');
    expect(text).toContain('outbox_jobs{status="RUNNING"} 0');
    expect(text).toContain('outbox_jobs{status="COMPLETED"} 0');
    expect(text).toContain('outbox_jobs{status="DEAD_LETTER"} 2');
  });

  it("applyOutboxJobCounts(null) não sobrescreve gauges com zero falso e conta a falha de coleta", () => {
    applyOutboxJobCounts({ ...outboxZero(), DEAD_LETTER: 7 });
    applyOutboxJobCounts(null);

    const text = appMetricsRegistry.render();
    expect(text).toContain('outbox_jobs{status="DEAD_LETTER"} 7');
    expect(text).toContain('metrics_collection_errors_total{source="outbox"} 1');
  });

  it("applyCollectedMetrics publica health_status por check, idade do heartbeat e outbox", () => {
    applyCollectedMetrics({
      outboxJobsByStatus: { ...outboxZero(), RUNNING: 1 },
      workerHeartbeatAgeSeconds: 12.5,
      health: {
        status: "ok",
        checks: { database: "up", workerHeartbeat: "up" },
        timestamp: "2026-12-27T23:30:00.000Z",
      },
      failures: [],
    });

    const text = appMetricsRegistry.render();
    expect(text).toContain('outbox_jobs{status="RUNNING"} 1');
    expect(text).toContain("worker_heartbeat_age_seconds 12.5");
    expect(text).toContain('health_status{check="overall"} 1');
    expect(text).toContain('health_status{check="database"} 1');
    expect(text).toContain('health_status{check="worker_heartbeat"} 1');
    expect(text).not.toContain("metrics_collection_errors_total{");
  });

  it("applyCollectedMetrics degradado: heartbeat ausente vira +Inf e checks valem 0; falhas contam erros", () => {
    applyCollectedMetrics({
      outboxJobsByStatus: null,
      workerHeartbeatAgeSeconds: null,
      health: {
        status: "degraded",
        checks: { database: "up", workerHeartbeat: "degraded" },
        timestamp: "2026-12-27T23:30:00.000Z",
      },
      failures: ["outbox", "heartbeat"],
    });

    const text = appMetricsRegistry.render();
    expect(text).toContain("worker_heartbeat_age_seconds +Inf");
    expect(text).toContain('health_status{check="overall"} 0');
    expect(text).toContain('health_status{check="database"} 1');
    expect(text).toContain('health_status{check="worker_heartbeat"} 0');
    expect(text).toContain('metrics_collection_errors_total{source="outbox"} 1');
    expect(text).toContain('metrics_collection_errors_total{source="heartbeat"} 1');
  });
});
