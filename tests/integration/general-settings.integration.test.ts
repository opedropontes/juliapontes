import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { auditLogs, siteSettings, users } from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;
const GENERAL_SETTINGS_KEY = "general";

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — setting Gerais (prazo de correção em dias, Fase D)",
  () => {
    const createdUserIds: string[] = [];

    function createAdminService(): AdminService {
      return new AdminService({
        repo: new PgAdminRepository(databaseUrl!),
        storage: new CloudflareR2StorageAdapter({
          accountId: undefined,
          accessKeyId: undefined,
          secretAccessKey: undefined,
          bucket: undefined,
          isProductionHttps: false,
        }),
        optimizer: new SharpImageOptimizerAdapter(),
        stockMedia: new StockMediaHttpAdapter(false),
        cipher: new AesSecretCipherAdapter({
          encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
          sessionSecret: "dev_only_integration_session_secret_min_32_chars",
        }),
        clock: { now: () => new Date() },
        envMediaKeys: {},
        resendConfigured: false,
      });
    }

    async function resetGeneralSetting(): Promise<void> {
      const { db } = getDb(databaseUrl!);
      await db.delete(siteSettings).where(eq(siteSettings.key, GENERAL_SETTINGS_KEY));
    }

    async function createActor(
      role: UserRole,
      twoFactorVerified = role === "ADMIN",
    ): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7();
      const email = `general-${role.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@juliapontes.test`;
      await db.insert(users).values({
        id,
        name: `Teste ${role}`,
        email,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(id);
      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: role === "ADMIN",
        twoFactorVerifiedAt: twoFactorVerified ? now : null,
        user: {
          id,
          name: `Teste ${role}`,
          email,
          passwordHash: null,
          emailVerifiedAt: now,
          role,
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
      if (!databaseUrl) return;
      const { db } = getDb(databaseUrl);
      await db.delete(siteSettings).where(eq(siteSettings.key, GENERAL_SETTINGS_KEY));
      if (createdUserIds.length > 0) {
        await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await closeDb();
    });

    it("default 7 sem override, RBAC ADMIN+2FA, PATCH persiste em site_settings e audita", async () => {
      const { db } = getDb(databaseUrl!);
      await resetGeneralSetting();

      const admin = await createActor("ADMIN");
      const editor = await createActor("EDITOR");
      const service = createAdminService();
      const ctx = { clientIp: "127.0.0.1", userAgent: "vitest-general" };

      // Sem linha em site_settings → default 7.
      const initial = await service.getGeneralSettings(admin);
      expect(initial.ok).toBe(true);
      if (!initial.ok) return;
      expect(initial.data).toEqual({ correctionDeadlineDays: 7 });

      // RBAC: EDITOR negado; ADMIN sem 2FA exige verificação.
      const deniedEditor = await service.getGeneralSettings(editor);
      expect(deniedEditor.ok).toBe(false);
      if (!deniedEditor.ok) expect(deniedEditor.error.code).toBe("FORBIDDEN");

      const adminNo2fa = await createActor("ADMIN", false);
      const denied2fa = await service.updateGeneralSettings(
        adminNo2fa,
        { correctionDeadlineDays: 10 },
        ctx,
      );
      expect(denied2fa.ok).toBe(false);
      if (!denied2fa.ok) expect(denied2fa.error.code).toBe("TWO_FACTOR_REQUIRED");

      // Salva override e confere persistência direta no banco.
      const saved = await service.updateGeneralSettings(
        admin,
        { correctionDeadlineDays: 21 },
        ctx,
      );
      expect(saved.ok).toBe(true);
      if (!saved.ok) return;
      expect(saved.data).toEqual({ correctionDeadlineDays: 21 });

      const rows = await db
        .select()
        .from(siteSettings)
        .where(eq(siteSettings.key, GENERAL_SETTINGS_KEY));
      expect(rows.length).toBe(1);
      expect(rows[0]?.valueJson).toEqual({ correctionDeadlineDays: 21 });
      expect(rows[0]?.updatedByUserId).toBe(admin.user.id);

      const reread = await service.getGeneralSettings(admin);
      expect(reread.ok).toBe(true);
      if (reread.ok) expect(reread.data).toEqual({ correctionDeadlineDays: 21 });

      // Auditoria com resource site_settings e metadata segura.
      const audits = await db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.actorUserId, admin.user.id),
            eq(auditLogs.action, "GENERAL_SETTINGS_UPDATED"),
          ),
        );
      expect(audits.length).toBe(1);
      expect(audits[0]?.resourceType).toBe("site_settings");
      expect(audits[0]?.resourceId).toBe(GENERAL_SETTINGS_KEY);
      expect(audits[0]?.metadataSafe).toEqual({ correctionDeadlineDays: 21 });
    });
  },
);
