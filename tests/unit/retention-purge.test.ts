import { describe, expect, it } from "vitest";
import { parseEnv } from "@/application/env";
import { RetentionService } from "@/application/identity/retention.service";
import { RETENTION_POLICY, computeRetentionCutoffs } from "@/domain/identity/retention-policy";
import type { RetentionRepositoryPort } from "@/domain/ports/identity-repository.port";

class FakeRetentionRepository implements RetentionRepositoryPort {
  readonly sessionCutoffs: Date[] = [];
  readonly tokenCutoffs: Date[] = [];
  readonly rateLimitCutoffs: Date[] = [];
  readonly auditCutoffs: Date[] = [];

  async purgeSessions(cutoff: Date): Promise<number> {
    this.sessionCutoffs.push(cutoff);
    return 3;
  }
  async purgeAuthTokens(cutoff: Date): Promise<{
    readonly emailVerificationTokens: number;
    readonly passwordResetTokens: number;
  }> {
    this.tokenCutoffs.push(cutoff);
    return { emailVerificationTokens: 2, passwordResetTokens: 1 };
  }
  async purgeRateLimits(cutoff: Date): Promise<number> {
    this.rateLimitCutoffs.push(cutoff);
    return 7;
  }
  async purgeAuditLogs(cutoff: Date): Promise<number> {
    this.auditCutoffs.push(cutoff);
    return 5;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

describe("Retenção e expurgo LGPD (threat-model §2 / juliapontes#41)", () => {
  it("declara a política de retenção alinhada ao threat model (30 dias / 6 meses)", () => {
    expect(RETENTION_POLICY).toEqual({
      sessionRetentionDays: 30,
      tokenRetentionDays: 30,
      rateLimitRetentionDays: 30,
      auditLogRetentionDays: 180,
    });
  });

  it("calcula os cutoffs exatos a partir do relógio injetado", () => {
    const now = new Date("2026-12-27T12:00:00.000Z");
    const cutoffs = computeRetentionCutoffs(now);
    expect(cutoffs.sessionsCutoff.getTime()).toBe(now.getTime() - 30 * DAY_MS);
    expect(cutoffs.tokensCutoff.getTime()).toBe(now.getTime() - 30 * DAY_MS);
    expect(cutoffs.rateLimitsCutoff.getTime()).toBe(now.getTime() - 30 * DAY_MS);
    expect(cutoffs.auditLogsCutoff.getTime()).toBe(now.getTime() - 180 * DAY_MS);
  });

  it("RetentionService.expurge as quatro categorias com os cutoffs da política e agrega o resumo", async () => {
    const repo = new FakeRetentionRepository();
    const now = new Date("2026-12-27T12:00:00.000Z");
    const service = new RetentionService({ repo, clock: { now: () => now } });

    const summary = await service.purgeExpiredData();

    expect(summary).toEqual({
      ranAt: "2026-12-27T12:00:00.000Z",
      sessionsDeleted: 3,
      emailVerificationTokensDeleted: 2,
      passwordResetTokensDeleted: 1,
      rateLimitsDeleted: 7,
      auditLogsDeleted: 5,
      totalDeleted: 18,
    });
    expect(repo.sessionCutoffs).toEqual([new Date(now.getTime() - 30 * DAY_MS)]);
    expect(repo.tokenCutoffs).toEqual([new Date(now.getTime() - 30 * DAY_MS)]);
    expect(repo.rateLimitCutoffs).toEqual([new Date(now.getTime() - 30 * DAY_MS)]);
    expect(repo.auditCutoffs).toEqual([new Date(now.getTime() - 180 * DAY_MS)]);
  });

  it("WORKER_RETENTION_INTERVAL_MS tem default de 1h e faixa validada (60s..24h)", () => {
    const defaults = parseEnv({});
    expect(defaults.ok).toBe(true);
    if (defaults.ok) {
      expect(defaults.data.WORKER_RETENTION_INTERVAL_MS).toBe(3_600_000);
    }

    expect(parseEnv({ WORKER_RETENTION_INTERVAL_MS: "59999" }).ok).toBe(false);
    expect(parseEnv({ WORKER_RETENTION_INTERVAL_MS: "86400001" }).ok).toBe(false);
    expect(parseEnv({ WORKER_RETENTION_INTERVAL_MS: "60000" }).ok).toBe(true);
  });
});
