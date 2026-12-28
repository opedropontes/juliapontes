import { eq, sql } from "drizzle-orm";
import type { DependencyStatus, HealthCheckPort } from "@/domain/ports/health-check.port";
import { getDb } from "@/infrastructure/db/client";
import { systemHeartbeats } from "@/infrastructure/db/schema";

/**
 * Adaptador PostgreSQL da porta `HealthCheckPort`.
 * Mapeamento de estados (todos diferentes de `up` reprovam `/api/health` com HTTP 503):
 * - `checkDatabase`: `up` quando `SELECT 1` responde; `down` em exceção de conexão; `degraded` sem `DATABASE_URL`.
 * - `checkWorkerHeartbeat`: `up` quando existe registro `background-worker` com idade ≤ `maxAgeMs`;
 *   `down` quando o registro expirou; `degraded` quando ausente, sem `DATABASE_URL` ou em falha de leitura.
 * Nunca vaza strings de erro internas do driver para o payload HTTP.
 */
export class PgHealthCheckAdapter implements HealthCheckPort {
  constructor(private readonly databaseUrl: string | undefined) {}

  async checkDatabase(): Promise<DependencyStatus> {
    if (!this.databaseUrl) {
      return "degraded";
    }

    try {
      const { db } = getDb(this.databaseUrl);
      await db.execute(sql`SELECT 1`);
      return "up";
    } catch {
      return "down";
    }
  }

  async checkWorkerHeartbeat(maxAgeMs: number): Promise<DependencyStatus> {
    if (!this.databaseUrl) {
      return "degraded";
    }

    try {
      const { db } = getDb(this.databaseUrl);
      const rows = await db
        .select()
        .from(systemHeartbeats)
        .where(eq(systemHeartbeats.serviceName, "background-worker"))
        .limit(1);

      const record = rows[0];
      if (!record) {
        return "degraded";
      }

      const ageMs = Date.now() - record.lastSeenAt.getTime();
      return ageMs <= maxAgeMs ? "up" : "down";
    } catch {
      return "degraded";
    }
  }
}
