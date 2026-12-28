import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  WORKER_LIVENESS_FILENAME,
  touchWorkerLiveness,
  workerLivenessPath,
} from "@/worker/liveness";

describe("worker liveness — timestamp de heartbeat (juliapontes#66)", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "worker-liveness-test-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("usa o tmpdir com o nome de arquivo compartilhado pelo HEALTHCHECK", () => {
    expect(WORKER_LIVENESS_FILENAME).toBe("juliapontes-worker-liveness");
    expect(workerLivenessPath()).toBe(join(tmpdir(), WORKER_LIVENESS_FILENAME));
  });

  it("grava o instante ISO do heartbeat confirmado no arquivo", async () => {
    const file = join(dir, WORKER_LIVENESS_FILENAME);
    const now = new Date("2026-12-27T23:00:00.000Z");

    await touchWorkerLiveness(file, now);

    expect(readFileSync(file, "utf8")).toBe(now.toISOString());
  });

  it("sobrescreve o arquivo a cada heartbeat, mantendo o mtime atual", async () => {
    const file = join(dir, "liveness");
    await touchWorkerLiveness(file, new Date("2026-12-27T22:00:00.000Z"));
    await touchWorkerLiveness(file, new Date("2026-12-27T23:00:00.000Z"));

    expect(readFileSync(file, "utf8")).toBe("2026-12-27T23:00:00.000Z");
    expect(Date.now() - statSync(file).mtimeMs).toBeLessThan(5_000);
  });
});
