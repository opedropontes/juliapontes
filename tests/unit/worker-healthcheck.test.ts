import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const SCRIPT = resolve(ROOT, "docker/worker-healthcheck.mjs");

/**
 * Executa o script de HEALTHCHECK do worker contra um arquivo de liveness arbitrário.
 *
 * @param file - Caminho do arquivo de liveness (o Dockerfile usa o padrão do script).
 * @param maxAgeMs - Valor opcional de `WORKER_HEARTBEAT_MAX_AGE_MS` injetado no ambiente.
 * @returns Resultado do processo filho (status, stdout, stderr).
 * @throws Nunca lança — o resultado do filho é inspecionado pelo teste.
 *
 * @example runHealthcheck("/tmp/juliapontes-worker-liveness").status; // => 0 | 1
 */
function runHealthcheck(file: string, maxAgeMs?: string): SpawnSyncReturns<string> {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.WORKER_HEARTBEAT_MAX_AGE_MS;
  if (maxAgeMs !== undefined) env.WORKER_HEARTBEAT_MAX_AGE_MS = maxAgeMs;
  return spawnSync(process.execPath, [SCRIPT, file], { encoding: "utf8", env, timeout: 10_000 });
}

describe("HEALTHCHECK do worker — docker/worker-healthcheck.mjs (juliapontes#66)", () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "worker-healthcheck-test-"));
    file = join(dir, "juliapontes-worker-liveness");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("sai 1 quando o arquivo de liveness ainda não existe", () => {
    const result = runHealthcheck(file);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("ausente");
  });

  it("sai 0 quando o heartbeat é recente", () => {
    writeFileSync(file, new Date().toISOString(), "utf8");

    const result = runHealthcheck(file);

    expect(result.status).toBe(0);
  });

  it("sai 1 quando o heartbeat ficou mais velho que a idade máxima padrão (60s)", () => {
    writeFileSync(file, new Date().toISOString(), "utf8");
    const stale = new Date(Date.now() - 120_000);
    utimesSync(file, stale, stale);

    const result = runHealthcheck(file);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("desatualizado");
  });

  it("respeita WORKER_HEARTBEAT_MAX_AGE_MS ao classificar o heartbeat", () => {
    writeFileSync(file, new Date().toISOString(), "utf8");
    const age90s = new Date(Date.now() - 90_000);
    utimesSync(file, age90s, age90s);

    expect(runHealthcheck(file, "120000").status).toBe(0);
    expect(runHealthcheck(file, "30000").status).toBe(1);
  });

  it("cai no limite padrão (60s) quando WORKER_HEARTBEAT_MAX_AGE_MS é inválido", () => {
    writeFileSync(file, new Date().toISOString(), "utf8");
    const age90s = new Date(Date.now() - 90_000);
    utimesSync(file, age90s, age90s);

    const result = runHealthcheck(file, "nao-e-numero");

    expect(result.status).toBe(1);
  });
});
