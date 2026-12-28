import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DependencyStatus } from "@/domain/ports/health-check.port";
import { PgHealthCheckAdapter } from "@/infrastructure/health/pg-health-check.adapter";

import { GET } from "@/app/api/health/route";

function healthRequest(): NextRequest {
  return new NextRequest("http://localhost/api/health", { method: "GET" });
}

function stubHealthAdapter(db: DependencyStatus, worker: DependencyStatus): void {
  vi.spyOn(PgHealthCheckAdapter.prototype, "checkDatabase").mockResolvedValue(db);
  vi.spyOn(PgHealthCheckAdapter.prototype, "checkWorkerHeartbeat").mockResolvedValue(worker);
}

describe("GET /api/health (juliapontes#64)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("responde 200 com status ok quando database=up e workerHeartbeat=up", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://juliapontes:pass@127.0.0.1:5432/juliapontes");
    stubHealthAdapter("up", "up");

    const response = await GET(healthRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const body = (await response.json()) as {
      status: string;
      checks: { database: string; workerHeartbeat: string };
      timestamp: string;
    };
    expect(body.status).toBe("ok");
    expect(body.checks).toEqual({ database: "up", workerHeartbeat: "up" });
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it.each([
    ["worker sem heartbeat (degraded)", "up", "degraded"],
    ["worker com heartbeat expirado (down)", "up", "down"],
    ["banco down", "down", "up"],
    ["banco degraded", "degraded", "up"],
  ] as const)(
    "responde 503 com status degraded quando %s",
    async (_label: string, db: DependencyStatus, worker: DependencyStatus) => {
      vi.stubEnv("DATABASE_URL", "postgresql://juliapontes:pass@127.0.0.1:5432/juliapontes");
      stubHealthAdapter(db, worker);

      const response = await GET(healthRequest());

      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toContain("no-store");
      const body = (await response.json()) as {
        status: string;
        checks: { database: string; workerHeartbeat: string };
      };
      expect(body.status).toBe("degraded");
      expect(body.checks).toEqual({ database: db, workerHeartbeat: worker });
    },
  );

  it("responde 503 degraded sem consultar o banco quando o ambiente é inválido", async () => {
    vi.stubEnv("DATABASE_URL", "mysql://invalido");
    const checkDatabase = vi.spyOn(PgHealthCheckAdapter.prototype, "checkDatabase");

    const response = await GET(healthRequest());

    expect(response.status).toBe(503);
    const body = (await response.json()) as {
      status: string;
      checks: { database: string; workerHeartbeat: string };
    };
    expect(body.status).toBe("degraded");
    expect(body.checks).toEqual({ database: "down", workerHeartbeat: "down" });
    expect(checkDatabase).not.toHaveBeenCalled();
  });
});
