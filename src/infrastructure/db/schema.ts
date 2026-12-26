import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Tabela de batimentos operacionais (Dia 2) para monitoramento de workers e jobs
 * via `/api/health` (Coolify e UptimeRobot).
 */
export const systemHeartbeats = pgTable("system_heartbeats", {
  serviceName: text("service_name").primaryKey(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status").notNull().default("up"),
});
