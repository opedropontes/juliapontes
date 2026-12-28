import { existsSync } from "node:fs";
import type { Server } from "node:http";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { createAiTutorContainer } from "@/infrastructure/bootstrap/ai-tutor.container";
import { createCatalogBillingContainer } from "@/infrastructure/bootstrap/billing.container";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { parseEnv } from "@/application/env";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { systemHeartbeats } from "@/infrastructure/db/schema";
import { logger } from "@/infrastructure/logging/logger";
import { PgMetricsAdapter } from "@/infrastructure/metrics/pg-metrics.adapter";
import { touchWorkerLiveness } from "@/worker/liveness";
import { createOutboxGaugeRefresher, startWorkerMetricsServer } from "@/worker/metrics-server";

const SERVICE_NAME = "background-worker";

/**
 * Carrega `.env.local` e `.env` em desenvolvimento local usando API nativa do Node 22+,
 * preservando variáveis já injetadas pelo ambiente (Coolify/Docker/shell).
 */
function loadLocalEnvFiles(): void {
  if (typeof process.loadEnvFile !== "function") {
    return;
  }

  for (const filename of [".env.local", ".env"]) {
    const filePath = resolve(process.cwd(), filename);
    if (existsSync(filePath)) {
      process.loadEnvFile(filePath);
    }
  }
}

/**
 * Atualiza o registro de batimento do worker no PostgreSQL.
 */
async function pulseHeartbeat(databaseUrl: string): Promise<void> {
  const { db } = getDb(databaseUrl);
  await db
    .insert(systemHeartbeats)
    .values({
      serviceName: SERVICE_NAME,
      status: "up",
      lastSeenAt: new Date(),
    })
    .onConflictDoUpdate({
      target: systemHeartbeats.serviceName,
      set: {
        status: "up",
        lastSeenAt: sql`NOW()`,
      },
    });
}

/**
 * Ponto de entrada do processo worker de background (Docker / Coolify ARM64).
 * Executa heartbeat operacional, reconciliação periódica de pedidos pendentes no Asaas,
 * indexação RAG, fila outbox e job de retenção/expurgo LGPD.
 */
async function main(): Promise<void> {
  loadLocalEnvFiles();

  const envResult = parseEnv(process.env);
  if (!envResult.ok) {
    logger.error("worker.env_invalid", { errorCode: envResult.error.code });
    process.exitCode = 1;
    return;
  }

  const {
    DATABASE_URL,
    METRICS_TOKEN,
    WORKER_HEARTBEAT_INTERVAL_MS,
    WORKER_RECONCILIATION_INTERVAL_MS,
    WORKER_RAG_INDEX_INTERVAL_MS,
    WORKER_OUTBOX_INTERVAL_MS,
    WORKER_RETENTION_INTERVAL_MS,
    WORKER_METRICS_PORT,
  } = envResult.data;
  if (!DATABASE_URL) {
    logger.error("worker.database_url_missing");
    process.exitCode = 1;
    return;
  }

  logger.info("worker.started", {
    heartbeatIntervalMs: WORKER_HEARTBEAT_INTERVAL_MS,
    reconciliationIntervalMs: WORKER_RECONCILIATION_INTERVAL_MS,
    ragIndexIntervalMs: WORKER_RAG_INDEX_INTERVAL_MS,
    outboxIntervalMs: WORKER_OUTBOX_INTERVAL_MS,
    retentionIntervalMs: WORKER_RETENTION_INTERVAL_MS,
  });

  // Métricas Prometheus do worker (juliapontes#73): gauges de `outbox_jobs` atualizados
  // após cada ciclo do outbox e em cada scrape do `/metrics` interno (WORKER_METRICS_PORT).
  const metricsSource = new PgMetricsAdapter(DATABASE_URL, new SystemClockAdapter());
  const refreshOutboxGauges = createOutboxGaugeRefresher(metricsSource, logger);
  let metricsServer: Server | null = null;
  if (WORKER_METRICS_PORT > 0) {
    metricsServer = startWorkerMetricsServer({
      port: WORKER_METRICS_PORT,
      token: METRICS_TOKEN,
      collect: refreshOutboxGauges,
      logger,
    });
    metricsServer.on("error", (error) => {
      logger.error("worker.metrics_server_error", { error });
    });
    logger.info("worker.metrics_server_started", { port: WORKER_METRICS_PORT });
  }

  let stopping = false;
  const runPulse = async (): Promise<void> => {
    if (stopping) return;
    try {
      await pulseHeartbeat(DATABASE_URL);
      // Liveness local (HEALTHCHECK do Dockerfile): só avança após heartbeat confirmado no banco.
      await touchWorkerLiveness();
    } catch (error) {
      logger.error("worker.heartbeat_failed", { error });
    }
  };

  const runBillingReconciliation = async (): Promise<void> => {
    if (stopping) return;
    const containerRes = createCatalogBillingContainer(process.env);
    if (!containerRes.ok) {
      return;
    }
    try {
      const summary = await containerRes.data.catalogBillingService.reconcilePendingOrders(15);
      if (summary.checked > 0) {
        logger.info("worker.billing_reconciliation_completed", {
          checked: summary.checked,
          updated: summary.updated,
        });
      }
    } catch (error) {
      logger.error("worker.billing_reconciliation_failed", { error });
    }
  };

  const runRagIndexing = async (): Promise<void> => {
    if (stopping) return;
    const aiContainerRes = createAiTutorContainer(process.env);
    if (!aiContainerRes.ok) {
      return;
    }
    try {
      const summary = await aiContainerRes.data.aiTutorService.indexPendingDocuments(5);
      if (summary.processed > 0) {
        logger.info("worker.rag_indexing_completed", {
          processed: summary.processed,
          indexed: summary.indexed,
          failed: summary.failed,
        });
      }
    } catch (error) {
      logger.error("worker.rag_indexing_failed", { error });
    }
  };

  const runOutboxJobs = async (): Promise<void> => {
    if (stopping) return;
    const bookingContainerRes = createBookingContainer(process.env);
    if (!bookingContainerRes.ok) {
      return;
    }
    try {
      const summary = await bookingContainerRes.data.outboxProcessor.processPendingJobs(10);
      if (summary.claimed > 0) {
        logger.info("worker.outbox_processed", {
          claimed: summary.claimed,
          completed: summary.completed,
          failed: summary.failed,
        });
      }
    } catch (error) {
      logger.error("worker.outbox_failed", { error });
    }
    await refreshOutboxGauges();
  };

  /**
   * Job de retenção/expurgo LGPD (juliapontes#41): remove sessões expiradas/revogadas, tokens
   * descartáveis, chaves de rate limit (30 dias) e `audit_logs` além de 6 meses (180 dias),
   * conforme `RETENTION_POLICY`. Idempotente: falha em um ciclo é reprocessada no próximo.
   */
  const runRetentionPurge = async (): Promise<void> => {
    if (stopping) return;
    const identityContainerRes = createIdentityContainer(process.env);
    if (!identityContainerRes.ok) {
      return;
    }
    try {
      const summary = await identityContainerRes.data.retentionService.purgeExpiredData();
      if (summary.totalDeleted > 0) {
        logger.info("worker.retention_purge_completed", {
          sessionsDeleted: summary.sessionsDeleted,
          emailVerificationsDeleted: summary.emailVerificationTokensDeleted,
          resetLinksDeleted: summary.passwordResetTokensDeleted,
          rateLimitsDeleted: summary.rateLimitsDeleted,
          auditLogsDeleted: summary.auditLogsDeleted,
        });
      }
    } catch (error) {
      logger.error("worker.retention_purge_failed", { error });
    }
  };

  await runPulse();
  await runBillingReconciliation();
  await runRagIndexing();
  await runOutboxJobs();
  await runRetentionPurge();

  const heartbeatTimer = setInterval(() => {
    void runPulse();
  }, WORKER_HEARTBEAT_INTERVAL_MS);

  const reconciliationTimer = setInterval(() => {
    void runBillingReconciliation();
  }, WORKER_RECONCILIATION_INTERVAL_MS);

  const ragIndexTimer = setInterval(() => {
    void runRagIndexing();
  }, WORKER_RAG_INDEX_INTERVAL_MS);

  const outboxTimer = setInterval(() => {
    void runOutboxJobs();
  }, WORKER_OUTBOX_INTERVAL_MS);

  const retentionTimer = setInterval(() => {
    void runRetentionPurge();
  }, WORKER_RETENTION_INTERVAL_MS);

  const shutdown = async (signal: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    clearInterval(heartbeatTimer);
    clearInterval(reconciliationTimer);
    clearInterval(ragIndexTimer);
    clearInterval(outboxTimer);
    clearInterval(retentionTimer);
    metricsServer?.close();
    logger.info("worker.shutdown", { signal });
    await closeDb();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

void main();
