import { describe, expect, it } from "vitest";
import { CheckHealthUseCase } from "@/application/health/check-health";
import type { DependencyStatus, HealthCheckPort } from "@/domain/ports/health-check.port";

const fixedClock = { now: () => new Date("2026-12-26T00:00:00.000Z") };

function makePort(db: DependencyStatus, worker: DependencyStatus): HealthCheckPort {
  return {
    async checkDatabase() {
      return db;
    },
    async checkWorkerHeartbeat() {
      return worker;
    },
  };
}

describe("CheckHealthUseCase", () => {
  it("retorna ok quando banco e worker estão up", async () => {
    const uc = new CheckHealthUseCase(makePort("up", "up"), fixedClock);
    const res = await uc.execute({ workerMaxAgeMs: 60_000 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual({
        status: "ok",
        checks: { database: "up", workerHeartbeat: "up" },
        timestamp: "2026-12-26T00:00:00.000Z",
      });
    }
  });

  it("repassa workerMaxAgeMs ao port para validar a janela do heartbeat", async () => {
    let receivedMaxAgeMs: number | undefined;
    const uc = new CheckHealthUseCase(
      {
        async checkDatabase() {
          return "up";
        },
        async checkWorkerHeartbeat(maxAgeMs: number) {
          receivedMaxAgeMs = maxAgeMs;
          return "up";
        },
      },
      fixedClock,
    );
    await uc.execute({ workerMaxAgeMs: 42_000 });
    expect(receivedMaxAgeMs).toBe(42_000);
  });

  it("retorna degraded quando banco está down (mesmo com worker up)", async () => {
    const uc = new CheckHealthUseCase(makePort("down", "up"), fixedClock);
    const res = await uc.execute({ workerMaxAgeMs: 60_000 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.status).toBe("degraded");
      expect(res.data.checks.database).toBe("down");
    }
  });

  it("retorna degraded quando banco está degraded (mesmo com worker up)", async () => {
    const uc = new CheckHealthUseCase(makePort("degraded", "up"), fixedClock);
    const res = await uc.execute({ workerMaxAgeMs: 60_000 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.status).toBe("degraded");
      expect(res.data.checks.database).toBe("degraded");
    }
  });

  it("retorna degraded quando worker está down (heartbeat expirado)", async () => {
    const uc = new CheckHealthUseCase(makePort("up", "down"), fixedClock);
    const res = await uc.execute({ workerMaxAgeMs: 60_000 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.status).toBe("degraded");
      expect(res.data.checks.workerHeartbeat).toBe("down");
    }
  });

  it("retorna degraded quando worker está degraded (sem heartbeat registrado)", async () => {
    const uc = new CheckHealthUseCase(makePort("up", "degraded"), fixedClock);
    const res = await uc.execute({ workerMaxAgeMs: 60_000 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.status).toBe("degraded");
      expect(res.data.checks.workerHeartbeat).toBe("degraded");
    }
  });
});
