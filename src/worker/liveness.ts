import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Nome do arquivo de timestamp de liveness do worker, compartilhado com o
 * HEALTHCHECK da imagem (`docker/worker-healthcheck.mjs` — guarda em
 * `tests/unit/dockerfile-worker-guard.test.ts` impede drift).
 */
export const WORKER_LIVENESS_FILENAME = "juliapontes-worker-liveness";

/**
 * Resolve o caminho absoluto do arquivo de liveness dentro do diretório temporário
 * (`/tmp/juliapontes-worker-liveness` no container Linux; `%TEMP%` no Windows local).
 *
 * @returns Caminho absoluto do arquivo de liveness.
 * @throws Nunca lança.
 *
 * @example workerLivenessPath(); // => "/tmp/juliapontes-worker-liveness"
 */
export function workerLivenessPath(): string {
  return join(tmpdir(), WORKER_LIVENESS_FILENAME);
}

/**
 * Marca o worker como vivo gravando o instante do heartbeat confirmado no banco.
 * Chamado somente após `pulseHeartbeat` ter sucesso — banco fora do ar deixa o
 * timestamp envelhecer e o `HEALTHCHECK` acusa `unhealthy`.
 *
 * @param filePath - Destino do arquivo (padrão `workerLivenessPath()`).
 * @param now - Instante do heartbeat (padrão `new Date()`).
 * @returns Promessa resolvida após a escrita atômica do conteúdo ISO-8601.
 * @throws Propaga erro de I/O (permissão, disco cheio) para o chamador logar.
 *
 * @example await touchWorkerLiveness(); // grava /tmp/juliapontes-worker-liveness
 */
export async function touchWorkerLiveness(
  filePath: string = workerLivenessPath(),
  now: Date = new Date(),
): Promise<void> {
  await writeFile(filePath, now.toISOString(), "utf8");
}
