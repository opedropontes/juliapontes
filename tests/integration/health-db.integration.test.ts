import { afterAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { CheckHealthUseCase } from "@/application/health/check-health";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { systemHeartbeats } from "@/infrastructure/db/schema";
import { PgHealthCheckAdapter } from "@/infrastructure/health/pg-health-check.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("Integração PostgreSQL + pgvector + btree_gist", () => {
  afterAll(async () => {
    await closeDb();
  });

  it("conecta ao PostgreSQL real e verifica extensões vector e btree_gist instaladas", async () => {
    const { db } = getDb(databaseUrl!);
    const result = await db.execute(
      sql`SELECT extname FROM pg_extension WHERE extname IN ('vector', 'btree_gist') ORDER BY extname`,
    );
    const names = result.rows.map((row) => String((row as { extname: string }).extname));
    expect(names).toEqual(["btree_gist", "vector"]);
  });

  it("grava e lê heartbeat na tabela system_heartbeats via PgHealthCheckAdapter", async () => {
    const { db } = getDb(databaseUrl!);
    const testService = "integration-test-heartbeat";

    await db
      .insert(systemHeartbeats)
      .values({ serviceName: testService, status: "up", lastSeenAt: new Date() })
      .onConflictDoUpdate({
        target: systemHeartbeats.serviceName,
        set: { status: "up", lastSeenAt: sql`NOW()` },
      });

    const adapter = new PgHealthCheckAdapter(databaseUrl!);
    const useCase = new CheckHealthUseCase(adapter, { now: () => new Date() });
    const report = await useCase.execute({ workerMaxAgeMs: 60_000 });

    expect(report.ok).toBe(true);
    if (report.ok) {
      expect(report.data.status).toBe("ok");
      expect(report.data.checks.database).toBe("up");
      expect(["up", "degraded"]).toContain(report.data.checks.workerHeartbeat);
    }

    await db.delete(systemHeartbeats).where(eq(systemHeartbeats.serviceName, testService));
  });
});
