import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { auditLogs, passwordResetTokens, sessions, users } from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("Integração PostgreSQL — Usuários do admin (item 5 do PO)", () => {
  const createdUserIds: string[] = [];
  const auditIds: string[] = [];

  const cipher = new AesSecretCipherAdapter({
    encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
    sessionSecret: "dev_only_integration_session_secret_min_32_chars",
  });
  const repo = new PgAdminRepository(databaseUrl ?? "");
  const service = new AdminService({
    repo,
    storage: new CloudflareR2StorageAdapter({
      accountId: undefined,
      accessKeyId: undefined,
      secretAccessKey: undefined,
      bucket: undefined,
      isProductionHttps: false,
    }),
    optimizer: new SharpImageOptimizerAdapter(),
    stockMedia: new StockMediaHttpAdapter(false),
    cipher,
    clock: { now: () => new Date() },
    envMediaKeys: {},
    resendConfigured: false,
  });

  const ctx = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest-admin-team" };

  async function createAdminActor(): Promise<AuthenticatedActor> {
    const { db } = getDb(databaseUrl!);
    const now = new Date();
    const id = generateUuidV7();
    const email = `team-admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@juliapontes.test`;
    await db.insert(users).values({
      id,
      name: "Admin Equipe",
      email,
      role: "ADMIN",
      preferredLocale: "pt",
      emailVerifiedAt: now,
    });
    createdUserIds.push(id);
    return {
      sessionId: generateUuidV7(),
      twoFactorEnabled: true,
      twoFactorVerifiedAt: now,
      user: {
        id,
        name: "Admin Equipe",
        email,
        passwordHash: null,
        emailVerifiedAt: now,
        role: "ADMIN",
        preferredLocale: "pt",
        phone: null,
        birthDate: null,
        guardianName: null,
        guardianEmail: null,
        guardianConsentAt: null,
        acceptedTermsAt: now,
        marketingConsentAt: null,
        anonymizedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    };
  }

  afterAll(async () => {
    if (databaseUrl) {
      const { db } = getDb(databaseUrl);
      if (auditIds.length > 0) {
        await db.delete(auditLogs).where(inArray(auditLogs.id, auditIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await closeDb();
    }
  });

  it("convida EDITOR (token de reset + auditoria), lista com busca, desativa/reativa e protege o último ADMIN", async () => {
    const admin = await createAdminActor();
    const editorEmail = `team-editor-${Date.now()}@juliapontes.test`;

    const invited = await service.createAdminUser(
      admin,
      { name: "Editora Nova", email: editorEmail, role: "EDITOR", locale: "pt" },
      ctx,
    );
    expect(invited.ok).toBe(true);
    if (!invited.ok) return;
    createdUserIds.push(invited.data.id);
    expect(invited.data.role).toBe("EDITOR");
    expect(invited.data.disabledAt).toBeNull();

    // E-mail duplicado → 409 VALIDATION_ERROR emailTaken
    const dup = await service.createAdminUser(
      admin,
      { name: "Outro Nome", email: editorEmail, role: "EDITOR", locale: "pt" },
      ctx,
    );
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.error.httpStatus).toBe(409);
      expect(dup.error.messageKey).toBe("adminStudio.team.errors.emailTaken");
    }

    // Conta criada sem senha e com token de redefinição (convite)
    const { db } = getDb(databaseUrl!);
    const rows = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, invited.data.id));
    expect(rows[0]?.passwordHash).toBeNull();
    const tokens = await db
      .select({ id: passwordResetTokens.id })
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, invited.data.id));
    expect(tokens.length).toBe(1);

    // Lista com busca encontra o convidado
    const list = await service.listAdminUsers(admin, { search: "Editora", page: 1, pageSize: 10 });
    expect(list.ok).toBe(true);
    if (list.ok) {
      expect(list.data.items.some((m) => m.id === invited.data.id)).toBe(true);
      expect(list.data.items.every((m) => m.role === "ADMIN" || m.role === "EDITOR")).toBe(true);
    }

    // Sessão ativa do EDITOR é revogada ao desativar
    const sessionId = generateUuidV7();
    await db.insert(sessions).values({
      id: sessionId,
      userId: invited.data.id,
      expiresAt: new Date(Date.now() + 86_400_000),
      ipHash: "ip-hash-test",
    });
    const disabled = await service.updateAdminUser(admin, invited.data.id, { disabled: true }, ctx);
    expect(disabled.ok).toBe(true);
    if (disabled.ok) expect(disabled.data.disabledAt).not.toBeNull();
    const sessionRow = await db
      .select({ revokedAt: sessions.revokedAt })
      .from(sessions)
      .where(eq(sessions.id, sessionId));
    expect(sessionRow[0]?.revokedAt).not.toBeNull();

    // Reativar limpa disabledAt
    const enabled = await service.updateAdminUser(admin, invited.data.id, { disabled: false }, ctx);
    expect(enabled.ok).toBe(true);
    if (enabled.ok) expect(enabled.data.disabledAt).toBeNull();

    // Não pode desativar a si mesmo (422)
    const self = await service.updateAdminUser(admin, admin.user.id, { disabled: true }, ctx);
    expect(self.ok).toBe(false);
    if (!self.ok) {
      expect(self.error.httpStatus).toBe(422);
      expect(self.error.messageKey).toBe("adminStudio.team.errors.cannotDisableSelf");
    }

    // Auditoria gravada
    const auditRows = await db
      .select({ id: auditLogs.id, action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.actorUserId, admin.user.id));
    auditIds.push(...auditRows.map((r) => r.id));
    expect(auditRows.some((r) => r.action === "ADMIN_USER_INVITED")).toBe(true);
    expect(auditRows.some((r) => r.action === "ADMIN_USER_UPDATED")).toBe(true);
  });
});
