import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { RetentionService } from "@/application/identity/retention.service";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  authRateLimits,
  emailVerificationTokens,
  passwordResetTokens,
  sessions,
  users,
} from "@/infrastructure/db/schema";
import { PgRetentionRepository } from "@/infrastructure/identity/pg-retention.repository";

const databaseUrl = process.env.DATABASE_URL;
const DAY_MS = 24 * 60 * 60 * 1000;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Expurgo de retenção LGPD (juliapontes#41)",
  () => {
    const userId = randomUUID();
    const suffix = `ret-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
    const sessionIds = {
      oldExpired: `old-expired-${suffix}`,
      oldRevoked: `old-revoked-${suffix}`,
      recentActive: `recent-active-${suffix}`,
      recentExpired: `recent-expired-${suffix}`,
    };
    const verificationTokenIds = { old: randomUUID(), recent: randomUUID() };
    const resetTokenIds = { old: randomUUID(), recent: randomUUID() };
    const rateLimitKeys = { old: `rl-old-${suffix}`, recent: `rl-recent-${suffix}` };
    const auditIds = { old: randomUUID(), boundary: randomUUID(), recent: randomUUID() };

    afterAll(async () => {
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        await db.delete(auditLogs).where(inArray(auditLogs.id, Object.values(auditIds)));
        await db
          .delete(authRateLimits)
          .where(inArray(authRateLimits.keyHash, Object.values(rateLimitKeys)));
        await db.delete(users).where(eq(users.id, userId));
      }
      await closeDb();
    });

    it("remove sessões, tokens, rate limits (>30d) e audit_logs (>180d), preservando os recentes", async () => {
      const now = new Date();
      const daysAgo = (days: number): Date => new Date(now.getTime() - days * DAY_MS);
      const { db } = getDb(databaseUrl!);

      await db.insert(users).values({
        id: userId,
        email: `retention-${suffix}@juliapontes.test`,
        name: "Usuário Retenção",
        passwordHash: null,
        role: "STUDENT",
        preferredLocale: "pt",
      });

      await db.insert(sessions).values([
        {
          id: sessionIds.oldExpired,
          userId,
          expiresAt: daysAgo(40),
          ipHash: "ip-hash",
          createdAt: daysAgo(50),
        },
        {
          id: sessionIds.oldRevoked,
          userId,
          expiresAt: new Date(now.getTime() + DAY_MS),
          ipHash: "ip-hash",
          revokedAt: daysAgo(40),
          createdAt: daysAgo(45),
        },
        {
          id: sessionIds.recentActive,
          userId,
          expiresAt: new Date(now.getTime() + DAY_MS),
          ipHash: "ip-hash",
        },
        {
          id: sessionIds.recentExpired,
          userId,
          expiresAt: daysAgo(10),
          ipHash: "ip-hash",
        },
      ]);

      await db.insert(emailVerificationTokens).values([
        {
          id: verificationTokenIds.old,
          userId,
          tokenHash: `hash-old-${suffix}`,
          expiresAt: daysAgo(40),
        },
        {
          id: verificationTokenIds.recent,
          userId,
          tokenHash: `hash-recent-${suffix}`,
          expiresAt: new Date(now.getTime() + DAY_MS),
        },
      ]);

      await db.insert(passwordResetTokens).values([
        {
          id: resetTokenIds.old,
          userId,
          tokenHash: `reset-old-${suffix}`,
          expiresAt: daysAgo(40),
        },
        {
          id: resetTokenIds.recent,
          userId,
          tokenHash: `reset-recent-${suffix}`,
          expiresAt: new Date(now.getTime() + DAY_MS),
        },
      ]);

      await db.insert(authRateLimits).values([
        { keyHash: rateLimitKeys.old, attempts: 3, windowStartedAt: daysAgo(40) },
        { keyHash: rateLimitKeys.recent, attempts: 1, windowStartedAt: daysAgo(1) },
      ]);

      await db.insert(auditLogs).values([
        {
          id: auditIds.old,
          actorUserId: userId,
          action: "RETENTION_TEST_OLD",
          resourceType: "test",
          resourceId: null,
          metadataSafe: {},
          createdAt: daysAgo(200),
        },
        {
          id: auditIds.boundary,
          actorUserId: userId,
          action: "RETENTION_TEST_BOUNDARY",
          resourceType: "test",
          resourceId: null,
          metadataSafe: {},
          createdAt: daysAgo(179),
        },
        {
          id: auditIds.recent,
          actorUserId: userId,
          action: "RETENTION_TEST_RECENT",
          resourceType: "test",
          resourceId: null,
          metadataSafe: {},
          createdAt: daysAgo(10),
        },
      ]);

      const service = new RetentionService({
        repo: new PgRetentionRepository(databaseUrl!),
        clock: { now: () => now },
      });
      const summary = await service.purgeExpiredData();

      expect(summary.ranAt).toBe(now.toISOString());
      expect(summary.sessionsDeleted).toBeGreaterThanOrEqual(2);
      expect(summary.emailVerificationTokensDeleted).toBeGreaterThanOrEqual(1);
      expect(summary.passwordResetTokensDeleted).toBeGreaterThanOrEqual(1);
      expect(summary.rateLimitsDeleted).toBeGreaterThanOrEqual(1);
      expect(summary.auditLogsDeleted).toBeGreaterThanOrEqual(1);
      expect(summary.totalDeleted).toBe(
        summary.sessionsDeleted +
          summary.emailVerificationTokensDeleted +
          summary.passwordResetTokensDeleted +
          summary.rateLimitsDeleted +
          summary.auditLogsDeleted,
      );

      const remainingSessions = await db
        .select({ id: sessions.id })
        .from(sessions)
        .where(inArray(sessions.id, Object.values(sessionIds)));
      expect(remainingSessions.map((row) => row.id).sort()).toEqual(
        [sessionIds.recentActive, sessionIds.recentExpired].sort(),
      );

      const remainingVerification = await db
        .select({ id: emailVerificationTokens.id })
        .from(emailVerificationTokens)
        .where(inArray(emailVerificationTokens.id, Object.values(verificationTokenIds)));
      expect(remainingVerification.map((row) => row.id)).toEqual([verificationTokenIds.recent]);

      const remainingReset = await db
        .select({ id: passwordResetTokens.id })
        .from(passwordResetTokens)
        .where(inArray(passwordResetTokens.id, Object.values(resetTokenIds)));
      expect(remainingReset.map((row) => row.id)).toEqual([resetTokenIds.recent]);

      const remainingRateLimits = await db
        .select({ keyHash: authRateLimits.keyHash })
        .from(authRateLimits)
        .where(inArray(authRateLimits.keyHash, Object.values(rateLimitKeys)));
      expect(remainingRateLimits.map((row) => row.keyHash)).toEqual([rateLimitKeys.recent]);

      const remainingAudits = await db
        .select({ id: auditLogs.id })
        .from(auditLogs)
        .where(inArray(auditLogs.id, Object.values(auditIds)));
      expect(remainingAudits.map((row) => row.id).sort()).toEqual(
        [auditIds.boundary, auditIds.recent].sort(),
      );
    });
  },
);
