import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectMock } = vi.hoisted(() => ({ selectMock: vi.fn() }));

vi.mock("@/infrastructure/db/client", () => ({
  getDb: () => ({ db: { select: selectMock } }),
}));

import { PgMetricsAdapter } from "@/infrastructure/metrics/pg-metrics.adapter";

const DB_URL = "postgresql://juliapontes:***@127.0.0.1:5432/juliapontes";
const FIXED_NOW = new Date("2026-12-27T23:30:00.000Z");
const CLOCK = { now: () => FIXED_NOW };

describe("PgMetricsAdapter — leitura de outbox_jobs e heartbeat no PostgreSQL (juliapontes#73)", () => {
  beforeEach(() => {
    selectMock.mockReset();
  });

  it("agrupa outbox_jobs por status preenchendo zero para status sem linhas e ignora status desconhecidos", async () => {
    selectMock.mockReturnValueOnce({
      from: () => ({
        groupBy: async () => [
          { status: "PENDING", total: 4 },
          { status: "DEAD_LETTER", total: 2 },
          { status: "STATUS_FANTASMA", total: 99 },
        ],
      }),
    });

    const adapter = new PgMetricsAdapter(DB_URL, CLOCK);
    const counts = await adapter.countOutboxJobsByStatus();

    expect(counts).toEqual({ PENDING: 4, RUNNING: 0, COMPLETED: 0, DEAD_LETTER: 2 });
    expect(Object.isFrozen(counts)).toBe(true);
    expect(selectMock).toHaveBeenCalledTimes(1);
  });

  it("calcula a idade do heartbeat do background-worker em segundos a partir do relógio injetado", async () => {
    selectMock.mockReturnValueOnce({
      from: () => ({
        where: () => ({
          limit: async () => [{ lastSeenAt: new Date("2026-12-27T23:29:47.500Z") }],
        }),
      }),
    });

    const adapter = new PgMetricsAdapter(DB_URL, CLOCK);
    await expect(adapter.getWorkerHeartbeatAgeSeconds()).resolves.toBe(12.5);
  });

  it("retorna null quando o worker nunca gravou heartbeat e nunca negativo com clock skew", async () => {
    selectMock.mockReturnValueOnce({
      from: () => ({ where: () => ({ limit: async () => [] }) }),
    });
    await expect(new PgMetricsAdapter(DB_URL, CLOCK).getWorkerHeartbeatAgeSeconds()).resolves.toBeNull();

    selectMock.mockReturnValueOnce({
      from: () => ({
        where: () => ({
          limit: async () => [{ lastSeenAt: new Date("2026-12-27T23:30:05.000Z") }],
        }),
      }),
    });
    await expect(new PgMetricsAdapter(DB_URL, CLOCK).getWorkerHeartbeatAgeSeconds()).resolves.toBe(0);
  });

  it("falha explícito (throw) sem DATABASE_URL em vez de fingir zero", async () => {
    const adapter = new PgMetricsAdapter(undefined, CLOCK);
    await expect(adapter.countOutboxJobsByStatus()).rejects.toThrow(/DATABASE_URL/u);
    await expect(adapter.getWorkerHeartbeatAgeSeconds()).rejects.toThrow(/DATABASE_URL/u);
    expect(selectMock).not.toHaveBeenCalled();
  });
});
