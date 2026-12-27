import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "../..");

/**
 * Guard estático do critério "Job de expurgo roda no worker e está documentado" (juliapontes#41):
 * o worker precisa agendar `runRetentionPurge` no startup e em intervalo configurável, e limpar o
 * timer no shutdown gracioso.
 */
describe("Job de retenção/expurgo no worker (juliapontes#41)", () => {
  const source = readFileSync(resolve(REPO_ROOT, "src/worker/index.ts"), "utf8");

  it("agenda o job de expurgo no startup e em intervalo configurável", () => {
    expect(source).toContain("WORKER_RETENTION_INTERVAL_MS");
    expect(source).toContain("const runRetentionPurge = async (): Promise<void>");
    expect(source).toContain("await runRetentionPurge();");
    expect(source).toMatch(
      /setInterval\(\(\) => \{\s*void runRetentionPurge\(\);\s*\}, WORKER_RETENTION_INTERVAL_MS\)/,
    );
    expect(source).toContain("clearInterval(retentionTimer)");
  });

  it("chama o serviço de retenção do módulo identity e registra o resultado", () => {
    expect(source).toContain("retentionService.purgeExpiredData");
    expect(source).toContain("Expurgo de retenção concluído");
  });
});
