import { describe, expect, it } from "vitest";
import { CollectMetricsUseCase } from "@/application/metrics/collect-metrics";
import { CheckHealthUseCase } from "@/application/health/check-health";
import type {
  ClockPort,
  DependencyStatus,
  HealthCheckPort,
} from "@/domain/ports/health-check.port";
import type { MetricsSourcePort } from "@/domain/ports/metrics.port";

const FIXED_CLOCK: ClockPort = { now: () => new Date("2026-12-27T23:30:00.000Z") };

function healthCheck(database: DependencyStatus, worker: DependencyStatus): HealthCheckPort {
  return {
    checkDatabase: async () => database,
    checkWorkerHeartbeat: async () => worker,
  };
}

function source(overrides: Partial<MetricsSourcePort> = {}): MetricsSourcePort {
  return {
    countOutboxJobsByStatus: async () => ({
      PENDING: 4,
      RUNNING: 1,
      COMPLETED: 10,
      DEAD_LETTER: 2,
    }),
    getWorkerHeartbeatAgeSeconds: async () => 12.5,
    ...overrides,
  };
}

function useCase(metricsSource: MetricsSourcePort, database: DependencyStatus = "up", worker: DependencyStatus = "up"): CollectMetricsUseCase {
  const check = new CheckHealthUseCase(healthCheck(database, worker), FIXED_CLOCK);
  return new CollectMetricsUseCase(metricsSource, check, FIXED_CLOCK);
}

describe("CollectMetricsUseCase — snapshot de runtime para /api/metrics (juliapontes#73)", () => {
  it("combina health, contagem de outbox por status e idade do heartbeat", async () => {
    const collected = await useCase(source()).execute({ workerMaxAgeMs: 60_000 });

    expect(collected.failures).toEqual([]);
    expect(collected.outboxJobsByStatus).toEqual({
      PENDING: 4,
      RUNNING: 1,
      COMPLETED: 10,
      DEAD_LETTER: 2,
    });
    expect(collected.workerHeartbeatAgeSeconds).toBe(12.5);
    expect(collected.health).toEqual({
      status: "ok",
      checks: { database: "up", workerHeartbeat: "up" },
      timestamp: "2026-12-27T23:30:00.000Z",
    });
  });

  it("isola falha da contagem de outbox (null + failure) sem perder health/heartbeat", async () => {
    const collected = await useCase(
      source({
        countOutboxJobsByStatus: async () => {
          throw new Error("relation outbox_jobs does not exist");
        },
      }),
    ).execute({ workerMaxAgeMs: 60_000 });

    expect(collected.outboxJobsByStatus).toBeNull();
    expect(collected.failures).toEqual(["outbox"]);
    expect(collected.workerHeartbeatAgeSeconds).toBe(12.5);
    expect(collected.health.status).toBe("ok");
  });

  it("isola falha da consulta de heartbeat (null + failure) mantendo o resto", async () => {
    const collected = await useCase(
      source({
        getWorkerHeartbeatAgeSeconds: async () => {
          throw new Error("timeout");
        },
      }),
    ).execute({ workerMaxAgeMs: 60_000 });

    expect(collected.workerHeartbeatAgeSeconds).toBeNull();
    expect(collected.failures).toEqual(["heartbeat"]);
    expect(collected.outboxJobsByStatus?.DEAD_LETTER).toBe(2);
  });

  it("worker que nunca pulsou → heartbeat null SEM failure e health degraded", async () => {
    const collected = await useCase(
      source({ getWorkerHeartbeatAgeSeconds: async () => null }),
      "up",
      "degraded",
    ).execute({ workerMaxAgeMs: 60_000 });

    expect(collected.workerHeartbeatAgeSeconds).toBeNull();
    expect(collected.failures).toEqual([]);
    expect(collected.health.status).toBe("degraded");
  });

  it("banco fora → health degraded/down e ambas as fontes falham sem lançar", async () => {
    const failing = source({
      countOutboxJobsByStatus: async () => {
        throw new Error("db down");
      },
      getWorkerHeartbeatAgeSeconds: async () => {
        throw new Error("db down");
      },
    });

    const collected = await useCase(failing, "down", "up").execute({ workerMaxAgeMs: 60_000 });

    expect(collected.failures).toEqual(["outbox", "heartbeat"]);
    expect(collected.outboxJobsByStatus).toBeNull();
    expect(collected.workerHeartbeatAgeSeconds).toBeNull();
    expect(collected.health.status).toBe("degraded");
    expect(collected.health.checks.database).toBe("down");
  });
});
