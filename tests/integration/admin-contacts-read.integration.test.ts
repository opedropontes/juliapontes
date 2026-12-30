import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { contactMessages, users } from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — mensagens de contato: marcar como lida (item 10)",
  () => {
    const createdUserIds: string[] = [];
    const createdMessageIds: string[] = [];

    function createService(): AdminService {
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

    async function createActor(
      suffix: string,
      role: UserRole,
      twoFactorVerified = false,
    ): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7();
      const email = `contact-${suffix}-${Date.now()}@juliapontes.test`;
      await db.insert(users).values({
        id,
        name: `Teste ${suffix}`,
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
          name: `Teste ${suffix}`,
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
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        if (createdMessageIds.length > 0) {
          await db.delete(contactMessages).where(inArray(contactMessages.id, createdMessageIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
        await closeDb();
      }
    });

    it("marca como lida, tira da contagem da Fila de Atenção, desmarca e devolve 404 para id inexistente", async () => {
      const { db } = getDb(databaseUrl!);
      const admin = await createActor("admin", "ADMIN", true);
      const service = createService();
      const msgId = generateUuidV7();

      await db.insert(contactMessages).values({
        id: msgId,
        name: "Marina Teste",
        email: "marina@juliapontes.test",
        locale: "pt",
        subject: "Dúvida",
        message: "Mensagem de teste da integração.",
        ipHash: "hash-de-teste",
      });
      createdMessageIds.push(msgId);

      const before = await service.getDashboard(admin);
      if (!before.ok) throw new Error("dashboard indisponível no teste");
      const beforeCount = before.data.contactMessagesCount;

      const mark = await service.markContactMessageRead(admin, msgId, true);
      expect(mark.ok).toBe(true);

      const after = await service.getDashboard(admin);
      if (!after.ok) throw new Error("dashboard indisponível no teste");
      expect(after.data.contactMessagesCount).toBe(beforeCount - 1);

      const list = await service.listContactMessages(admin, { pageSize: 50 });
      if (!list.ok) throw new Error("listagem indisponível no teste");
      const item = list.data.items.find((m) => m.id === msgId);
      expect(item?.readAt).not.toBeNull();
      expect(item?.readByUserId).toBe(admin.user.id);

      const unread = await service.markContactMessageRead(admin, msgId, false);
      expect(unread.ok).toBe(true);

      const afterUnread = await service.getDashboard(admin);
      if (!afterUnread.ok) throw new Error("dashboard indisponível no teste");
      expect(afterUnread.data.contactMessagesCount).toBe(beforeCount);

      const missing = await service.markContactMessageRead(admin, generateUuidV7(), true);
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.error.httpStatus).toBe(404);
    });

    it("countUnreadContactMessages acompanha a mensagem inserida até ser marcada como lida", async () => {
      const { db } = getDb(databaseUrl!);
      const admin = await createActor("admin-count", "ADMIN", true);
      const service = createService();
      const msgId = generateUuidV7();

      const before = await service.countUnreadContactMessages(admin);
      if (!before.ok) throw new Error("contagem indisponível no teste");

      await db.insert(contactMessages).values({
        id: msgId,
        name: "Contagem Teste",
        email: "contagem@juliapontes.test",
        locale: "pt",
        subject: "Contagem de não lidas",
        message: "Mensagem para o teste de contagem de não lidas.",
        ipHash: "hash-de-teste",
      });
      createdMessageIds.push(msgId);

      const afterInsert = await service.countUnreadContactMessages(admin);
      if (!afterInsert.ok) throw new Error("contagem indisponível no teste");
      expect(afterInsert.data).toBe(before.data + 1);

      const mark = await service.markContactMessageRead(admin, msgId, true);
      expect(mark.ok).toBe(true);

      const afterRead = await service.countUnreadContactMessages(admin);
      if (!afterRead.ok) throw new Error("contagem indisponível no teste");
      expect(afterRead.data).toBe(before.data);

      const student = await createActor("student-count", "STUDENT");
      const forbidden = await service.countUnreadContactMessages(student);
      expect(forbidden.ok).toBe(false);
      if (!forbidden.ok) expect(forbidden.error.code).toBe("FORBIDDEN");
    });

    it("exige ADMIN com 2FA ativo (EDITOR e ADMIN sem 2FA recebem 403)", async () => {
      const service = createService();
      const editor = await createActor("editor", "EDITOR");
      const adminNo2fa = await createActor("admin-n2f", "ADMIN", false);
      const fakeId = generateUuidV7();

      const byEditor = await service.markContactMessageRead(editor, fakeId, true);
      expect(byEditor.ok).toBe(false);
      if (!byEditor.ok) expect(byEditor.error.code).toBe("FORBIDDEN");

      const byAdminNo2fa = await service.markContactMessageRead(adminNo2fa, fakeId, true);
      expect(byAdminNo2fa.ok).toBe(false);
      if (!byAdminNo2fa.ok) expect(byAdminNo2fa.error.code).toBe("TWO_FACTOR_REQUIRED");
    });
  },
);
