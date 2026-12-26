import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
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
 * Nas fases seguintes processará `outbox_jobs`, ingestão `pgvector` e reconciliação Asaas.
 */
async function main(): Promise<void> {
  loadLocalEnvFiles();

  const envResult = parseEnv(process.env);
  if (!envResult.ok) {
    console.error("[worker] Configuração de ambiente inválida:", envResult.error.code);
    process.exitCode = 1;
    return;
  }

  const { DATABASE_URL, WORKER_HEARTBEAT_INTERVAL_MS } = envResult.data;
  if (!DATABASE_URL) {
    console.error("[worker] DATABASE_URL obrigatória para executar o worker.");
    process.exitCode = 1;
    return;
  }

  console.info(`[worker] Iniciado com heartbeat a cada ${WORKER_HEARTBEAT_INTERVAL_MS}ms`);

  let stopping = false;
  const runPulse = async (): Promise<void> => {
    if (stopping) return;
    try {
      await pulseHeartbeat(DATABASE_URL);
    } catch (error) {
      console.error("[worker] Falha ao gravar heartbeat:", error instanceof Error ? error.message : "erro desconhecido");
    }
  };

  await runPulse();
  const timer = setInterval(() => {
    void runPulse();
  }, WORKER_HEARTBEAT_INTERVAL_MS);

  const shutdown = async (signal: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    clearInterval(timer);
    console.info(`[worker] Encerrando graciosamente (${signal})...`);
    await closeDb();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

void main();
