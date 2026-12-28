import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { WORKER_LIVENESS_FILENAME } from "@/worker/liveness";

const ROOT = resolve(import.meta.dirname, "../..");
const DOCKERFILE = readFileSync(resolve(ROOT, "Dockerfile"), "utf8");
const HEALTHCHECK_SCRIPT = readFileSync(resolve(ROOT, "docker/worker-healthcheck.mjs"), "utf8");
const PACKAGE_JSON = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")) as {
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
};

/**
 * Fatia o Dockerfile em estágios nomeados (`FROM ... AS <nome>` → corpo do estágio).
 *
 * @param source - Conteúdo bruto do Dockerfile.
 * @returns Mapa nome do estágio → linhas do estágio (sem a linha `FROM`).
 * @throws Nunca lança — estágios sem `AS` (ex.: `FROM base`) são ignorados.
 *
 * @example parseStages(DOCKERFILE).get("worker");
 */
function parseStages(source: string): Map<string, string> {
  const stages = new Map<string, string>();
  for (const part of source.split(/^FROM\s+/mu).slice(1)) {
    const [header = "", ...rest] = part.split(/\r?\n/u);
    const name = /^\S+\s+AS\s+(\S+)/u.exec(header)?.[1];
    if (name) stages.set(name, rest.join("\n"));
  }
  return stages;
}

describe("Dockerfile — alvo worker enxuto + HEALTHCHECK (juliapontes#66)", () => {
  const stages = parseStages(DOCKERFILE);
  const worker = stages.get("worker") ?? "";
  // Instruções efetivas do estágio (sem comentários — comentário não executa nada).
  const workerInstructions = worker
    .split(/\r?\n/u)
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");

  it("define os estágios esperados sem remover runner/builder", () => {
    expect([...stages.keys()]).toEqual(
      expect.arrayContaining([
        "base",
        "deps",
        "prod-deps",
        "builder",
        "runner",
        "worker-builder",
        "worker",
      ]),
    );
    const runner = stages.get("runner") ?? "";
    expect(runner).toContain('CMD ["node", "server.js"]');
    expect(runner).toContain(".next/standalone");
    expect(stages.get("builder") ?? "").toContain("npm run build");
  });

  it("instala dependências de produção separadas (npm ci --omit=dev) para o worker", () => {
    expect(stages.get("prod-deps") ?? "").toMatch(/RUN npm ci --omit=dev\b/u);
    expect(workerInstructions).toContain("COPY --from=prod-deps /app/node_modules ./node_modules");
    expect(workerInstructions).not.toMatch(/--from=deps\b/u);
  });

  it("roda o bundle compilado com node (sem tsx/npx/TypeScript em runtime)", () => {
    expect(stages.get("worker-builder") ?? "").toContain("COPY src ./src");
    expect(stages.get("worker-builder") ?? "").toContain("npm run build:worker");
    expect(workerInstructions).toMatch(/COPY --from=worker-builder\b.*\/app\/dist\/worker\.js/u);
    expect(workerInstructions).toContain('CMD ["node", "dist/worker.js"]');
    expect(workerInstructions).not.toMatch(/\btsx\b/u);
    expect(workerInstructions).not.toMatch(/\bnpx\b/u);
    expect(workerInstructions).not.toMatch(/tsconfig\.json/u);
  });

  it("declara HEALTHCHECK apontando para o script de liveness copiado na imagem", () => {
    expect(workerInstructions).toMatch(
      /HEALTHCHECK\b.*\\\n?\s*CMD \["node", "docker\/worker-healthcheck\.mjs"\]/u,
    );
    expect(workerInstructions).toContain(
      "COPY --chown=worker:nodejs docker/worker-healthcheck.mjs",
    );
  });

  it("script build:worker empacota src/worker/index.ts com paths @/ e pacotes externos", () => {
    const script = PACKAGE_JSON.scripts["build:worker"] ?? "";
    expect(script).toContain("esbuild src/worker/index.ts");
    expect(script).toContain("--bundle");
    expect(script).toContain("--platform=node");
    expect(script).toContain("--packages=external");
    expect(script).toContain("--tsconfig=tsconfig.json");
    expect(script).toContain("--outfile=dist/worker.js");
    expect(PACKAGE_JSON.devDependencies.esbuild).toMatch(/^\d+\.\d+\.\d+$/u);
  });

  it("o HEALTHCHECK lê o mesmo arquivo de liveness que o worker grava (sem drift)", () => {
    expect(HEALTHCHECK_SCRIPT).toContain(`"${WORKER_LIVENESS_FILENAME}"`);
    expect(HEALTHCHECK_SCRIPT).toContain("WORKER_HEARTBEAT_MAX_AGE_MS");
  });
});
