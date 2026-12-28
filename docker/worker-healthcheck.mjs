#!/usr/bin/env node
// HEALTHCHECK do alvo `worker` do Dockerfile (juliapontes#66).
//
// O worker grava o timestamp de liveness (src/worker/liveness.ts) após cada heartbeat
// confirmado em `system_heartbeats`; aqui só verificamos a idade local do arquivo —
// sem abrir conexão com o banco a cada 30s (o `/api/health` já cobre banco + heartbeat).
//
// Uso: node docker/worker-healthcheck.mjs [arquivo-de-liveness]
// Saída: 0 = worker vivo; 1 = arquivo ausente ou mais velho que WORKER_HEARTBEAT_MAX_AGE_MS.
import { statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Mesmo nome de WORKER_LIVENESS_FILENAME (src/worker/liveness.ts); o teste
// tests/unit/dockerfile-worker-guard.test.ts impede divergência entre os dois.
const LIVENESS_FILE = process.argv[2] ?? join(tmpdir(), "juliapontes-worker-liveness");
const DEFAULT_MAX_AGE_MS = 60_000;
const parsedMaxAge = Number.parseInt(process.env.WORKER_HEARTBEAT_MAX_AGE_MS ?? "", 10);
const maxAgeMs = Number.isFinite(parsedMaxAge) && parsedMaxAge > 0 ? parsedMaxAge : DEFAULT_MAX_AGE_MS;

try {
  const ageMs = Date.now() - statSync(LIVENESS_FILE).mtimeMs;
  if (ageMs <= maxAgeMs) {
    process.exit(0);
  }
  console.error(`[healthcheck] liveness desatualizado: ${Math.round(ageMs)}ms > ${maxAgeMs}ms`);
  process.exit(1);
} catch {
  console.error(`[healthcheck] arquivo de liveness ausente: ${LIVENESS_FILE}`);
  process.exit(1);
}
