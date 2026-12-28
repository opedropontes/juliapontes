import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { IdentityService } from "@/application/identity/identity.service";
import { ok } from "@/domain/shared/result";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { auditLogs, users } from "@/infrastructure/db/schema";
import { PgIdentityRepository } from "@/infrastructure/identity/pg-identity.repository";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { Argon2idPasswordHasher } from "@/infrastructure/security/argon2-password-hasher.adapter";
import {
  computeTotpAtStep,
  Rfc6238TotpAdapter,
} from "@/infrastructure/security/rfc6238-totp.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("Integração PostgreSQL — Módulo identity (Fase 3)", () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    if (databaseUrl && createdUserIds.length > 0) {
      const { db } = getDb(databaseUrl);
      for (const id of createdUserIds) {
        await db.delete(auditLogs).where(eq(auditLogs.actorUserId, id));
        await db.delete(users).where(eq(users.id, id));
      }
    }
    await closeDb();
  });

  function createService() {
    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "integration-encryption-key-min-32-chars",
      sessionSecret: "integration-session-secret-min-32-chars",
    });
    const repo = new PgIdentityRepository(databaseUrl!);
    const rateLimiter = new PgRateLimiterAdapter(databaseUrl!, cipher);
    const sentUrls: string[] = [];

    const service = new IdentityService({
      repo,
      passwordHasher: new Argon2idPasswordHasher(),
      cipher,
      totp: new Rfc6238TotpAdapter(),
      botProtection: { async verifyToken() { return ok(undefined); } },
      emailProvider: {
        async sendVerificationEmail(input) {
          sentUrls.push(input.verificationUrl);
          return ok(undefined);
        },
        async sendPasswordResetEmail(input) {
          sentUrls.push(input.resetUrl);
          return ok(undefined);
        },
      },
      rateLimiter,
      clock: { now: () => new Date() },
      appUrl: "http://localhost:3000",
      sessionTtlDays: 14,
      twoFactorIssuer: "Julia Pontes",
    });

    return { service, sentUrls };
  }

  it("executa ciclo completo no PostgreSQL: cadastro, verificação, RBAC direto, 2FA ADMIN com rotação e LGPD", async () => {
    const { service, sentUrls } = createService();
    const uniqueEmail = `integ-${Date.now()}@juliapontes.test`;
    const ctx = { clientIp: `198.51.100.${Math.floor(Math.random() * 200) + 1}`, userAgent: "VitestInt" };

    const reg = await service.register(
      {
        name: "Chiara Bianchi",
        email: uniqueEmail,
        password: "ItalianoUSP2026!",
        cpf: "52998224725",
        preferredLocale: "pt",
        acceptedTerms: true,
        birthDate: "1990-05-10",
        marketingOptIn: false,
      },
      ctx,
    );
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    createdUserIds.push(reg.data.user.id);

    // Verifica e-mail com token real
    const verifyToken = new URL(sentUrls[0]!).searchParams.get("token")!;
    const verifiedEmail = await service.verifyEmail(verifyToken, ctx);
    expect(verifiedEmail.ok).toBe(true);

    // STUDENT chamando caso de uso admin diretamente (bypass de middleware) → 403 FORBIDDEN
    const studentActor = await service.resolveSession(reg.data.rawSessionToken);
    const studentAuditAttempt = await service.listAuditLogsForAdmin(studentActor);
    expect(studentAuditAttempt.ok).toBe(false);
    if (!studentAuditAttempt.ok) expect(studentAuditAttempt.error.code).toBe("FORBIDDEN");

    // Promove para ADMIN no banco real → sem 2FA recebe 403 TWO_FACTOR_REQUIRED
    const { db } = getDb(databaseUrl!);
    await db.update(users).set({ role: "ADMIN" }).where(eq(users.id, reg.data.user.id));

    const adminNo2fa = await service.resolveSession(reg.data.rawSessionToken);
    const adminBlocked = await service.listAuditLogsForAdmin(adminNo2fa);
    expect(adminBlocked.ok).toBe(false);
    if (!adminBlocked.ok) expect(adminBlocked.error.code).toBe("TWO_FACTOR_REQUIRED");

    // Configura e confirma 2FA TOTP → sessão antiga revogada, nova sessão autorizada
    const setup = await service.setupTotp(adminNo2fa, ctx);
    expect(setup.ok).toBe(true);
    if (!setup.ok) return;

    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let bits = 0;
    let value = 0;
    const rawBytes: number[] = [];
    for (const ch of setup.data.manualKey) {
      value = (value << 5) | alphabet.indexOf(ch);
      bits += 5;
      if (bits >= 8) {
        rawBytes.push((value >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    const step = Math.floor(Date.now() / 1000 / 30);
    const code = computeTotpAtStep(Buffer.from(rawBytes), step);

    const totpVerified = await service.verifyTotp(adminNo2fa, code, ctx);
    expect(totpVerified.ok).toBe(true);
    if (!totpVerified.ok) return;

    expect(await service.resolveSession(reg.data.rawSessionToken)).toBeNull();
    const adminWith2fa = await service.resolveSession(totpVerified.data.rawSessionToken);
    const logs = await service.listAuditLogsForAdmin(adminWith2fa, 10);
    expect(logs.ok).toBe(true);
    if (logs.ok) {
      expect(logs.data.length).toBeGreaterThan(0);
    }

    // Exportação LGPD e anonimização com reautenticação (senha + TOTP)
    const exported = await service.exportPersonalData(adminWith2fa, ctx);
    expect(exported.ok).toBe(true);

    const anonymized = await service.anonymizeAccount(
      adminWith2fa,
      {
        confirmationPhrase: "EXCLUIR",
        currentPassword: "ItalianoUSP2026!",
        totpCode: code,
      },
      ctx,
    );
    expect(anonymized.ok).toBe(true);
    expect(await service.resolveSession(totpVerified.data.rawSessionToken)).toBeNull();

    const rows = await db.select().from(users).where(eq(users.id, reg.data.user.id)).limit(1);
    expect(rows[0]?.anonymizedAt).not.toBeNull();
    expect(rows[0]?.passwordHash).toBeNull();
  });
});
