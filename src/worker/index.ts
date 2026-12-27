import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { createAiTutorContainer } from "@/infrastructure/bootstrap/ai-tutor.container";
import { createCatalogBillingContainer } from "@/infrastructure/bootstrap/billing.container";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { parseEnv } from "@/application/env";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { systemHeartbeats } from "@/infrastructure/db/schema";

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
    console.error("[worker] Configuração de ambiente inválida:", envResult.error.code);
    process.exitCode = 1;
    return;
  }

  const {
    DATABASE_URL,
    WORKER_HEARTBEAT_INTERVAL_MS,
    WORKER_RECONCILIATION_INTERVAL_MS,
    WORKER_RAG_INDEX_INTERVAL_MS,
    WORKER_OUTBOX_INTERVAL_MS,
    WORKER_RETENTION_INTERVAL_MS,
  } = envResult.data;
  if (!DATABASE_URL) {
    console.error("[worker] DATABASE_URL obrigatória para executar o worker.");
    process.exitCode = 1;
    return;
  }

  console.info(
    `[worker] Iniciado (heartbeat=${WORKER_HEARTBEAT_INTERVAL_MS}ms, reconciliacao=${WORKER_RECONCILIATION_INTERVAL_MS}ms, ragIndex=${WORKER_RAG_INDEX_INTERVAL_MS}ms, outbox=${WORKER_OUTBOX_INTERVAL_MS}ms, retencao=${WORKER_RETENTION_INTERVAL_MS}ms)`,
  );

  let stopping = false;
  const runPulse = async (): Promise<void> => {
    if (stopping) return;
    try {
      await pulseHeartbeat(DATABASE_URL);
    } catch (error) {
      console.error(
        "[worker] Falha ao gravar heartbeat:",
        error instanceof Error ? error.message : "erro desconhecido",
      );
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
        console.info(
          `[worker] Reconciliação financeira concluída (verificados=${summary.checked}, atualizados=${summary.updated})`,
        );
      }
    } catch (error) {
      console.error(
        "[worker] Falha na reconciliação financeira:",
        error instanceof Error ? error.message : "erro desconhecido",
      );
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
        console.info(
          `[worker] Indexação da base do Tutor concluída (processados=${summary.processed}, prontos=${summary.indexed}, falhas=${summary.failed})`,
        );
      }
    } catch (error) {
      console.error(
        "[worker] Falha na indexação da base do Tutor:",
        error instanceof Error ? error.message : "erro desconhecido",
      );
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
        console.info(
          `[worker] Fila outbox processada (claimed=${summary.claimed}, completed=${summary.completed}, failed=${summary.failed})`,
        );
      }
    } catch (error) {
      console.error(
        "[worker] Falha ao processar fila outbox:",
        error instanceof Error ? error.message : "erro desconhecido",
      );
    }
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
        console.info(
          `[worker] Expurgo de retenção concluído (sessoes=${summary.sessionsDeleted}, tokensEmail=${summary.emailVerificationTokensDeleted}, tokensSenha=${summary.passwordResetTokensDeleted}, rateLimits=${summary.rateLimitsDeleted}, auditoria=${summary.auditLogsDeleted})`,
        );
      }
    } catch (error) {
      console.error(
        "[worker] Falha no expurgo de retenção:",
        error instanceof Error ? error.message : "erro desconhecido",
      );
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
    console.info(`[worker] Encerrando graciosamente (${signal})...`);
    await closeDb();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

void main();
