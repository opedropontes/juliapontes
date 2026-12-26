import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

let cachedPool: Pool | null = null;
let cachedDb: NodePgDatabase<typeof schema> | null = null;

/**
 * Retorna a instância singleton do cliente Drizzle sobre PostgreSQL LTS.
 * Falha explicitamente caso `DATABASE_URL` não esteja configurada.
 */
export function getDb(databaseUrl: string): {
  readonly pool: Pool;
  readonly db: NodePgDatabase<typeof schema>;
} {
  if (cachedPool && cachedDb) {
    return { pool: cachedPool, db: cachedDb };
  }

  cachedPool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  cachedDb = drizzle(cachedPool, { schema });
  return { pool: cachedPool, db: cachedDb };
}

/**
 * Encerra o pool de conexões graciosamente (uso em shutdown do worker e testes).
 */
export async function closeDb(): Promise<void> {
  if (cachedPool) {
    await cachedPool.end();
    cachedPool = null;
    cachedDb = null;
  }
}
