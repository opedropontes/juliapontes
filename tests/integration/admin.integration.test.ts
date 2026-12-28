import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  blogPosts,
  coupons,
  entitlements,
  lessonComments,
  lessonCreditLedger,
  lessons,
  ragDocuments,
  users,
} from "@/infrastructure/db/schema";
import { SEED_PRODUCT_IDS } from "@/infrastructure/db/seed-catalog";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Estúdio Administrativo & Moderação (Fase 9 / #10 & #26)",
  () => {
    const createdUserIds: string[] = [];
    const createdPostIds: string[] = [];
    const createdCouponIds: string[] = [];
    const createdCommentIds: string[] = [];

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
      const email = `admin-int-${suffix}-${Date.now()}@juliapontes.test`;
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
        twoFactorEnabled: twoFactorVerified,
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
        if (createdCommentIds.length > 0) {
          await db.delete(lessonComments).where(inArray(lessonComments.id, createdCommentIds));
        }
        if (createdPostIds.length > 0) {
          await db.delete(ragDocuments).where(inArray(ragDocuments.sourceRefId, createdPostIds));
          await db.delete(blogPosts).where(inArray(blogPosts.id, createdPostIds));
        }
        if (createdCouponIds.length > 0) {
          await db.delete(coupons).where(inArray(coupons.id, createdCouponIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
          await db.delete(entitlements).where(inArray(entitlements.userId, createdUserIds));
          await db.delete(lessonCreditLedger).where(inArray(lessonCreditLedger.userId, createdUserIds));
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
      }
      await closeDb();
    });

    it("valida matriz RBAC+2FA, blog com toggle RAG, moderação FLAGGED, cupom e matrícula manual", async () => {
      const service = createService();
      const student = await createActor("student", "STUDENT");
      const editor = await createActor("editor", "EDITOR");
      const adminNo2fa = await createActor("admin-no2fa", "ADMIN", false);
      const admin2fa = await createActor("admin-2fa", "ADMIN", true);

      // 1. Bloqueios RBAC e 2FA
      expect((await service.getDashboard(student)).ok).toBe(false);
      const no2faRes = await service.getDashboard(adminNo2fa);
      expect(!no2faRes.ok && no2faRes.error.code === "TWO_FACTOR_REQUIRED").toBe(true);

      // Editor pode gerenciar blog e moderação, mas é bloqueado em comercial/cursos/configurações
      expect((await service.getDashboard(editor)).ok).toBe(true);
      expect((await service.listBlogPosts(editor)).ok).toBe(true);
      expect((await service.listCommentsForModeration(editor, "pt")).ok).toBe(true);
      expect((await service.getCommercialOverview(editor, "pt")).ok).toBe(false);
      expect((await service.listProductsAndCourses(editor)).ok).toBe(false);
      expect((await service.getSiteSettings(editor)).ok).toBe(false);

      // 2. Editor cria artigo bilíngue com toggle Tutor IA ligado
      const slug = `post-int-${Date.now()}`;
      const postRes = await service.upsertBlogPost(editor, {
        discipline: "ITALIAN",
        status: "PUBLISHED",
        readingMinutes: 4,
        indexInTutor: true,
        pt: {
          slug,
          title: "Guia rápido de preposições",
          excerpt: "Resumo objetivo para integração do estúdio editorial.",
          content: [{ type: "paragraph", text: "Artigo de teste com conteúdo limpo." }],
        },
      });
      expect(postRes.ok).toBe(true);
      if (postRes.ok) {
        createdPostIds.push(postRes.data.id);
        const { db } = getDb(databaseUrl!);
        const ragRows = await db
          .select()
          .from(ragDocuments)
          .where(eq(ragDocuments.sourceRefId, postRes.data.id));
        expect(ragRows.length).toBe(1);
        expect(ragRows[0]?.isEnabled).toBe(true);
      }

      // 3. Moderação: insere comentário FLAGGED e Editor aprova + responde
      const { db } = getDb(databaseUrl!);
      const firstLesson = await db.select({ id: lessons.id }).from(lessons).limit(1);
      if (firstLesson[0]) {
        const flaggedId = generateUuidV7();
        createdCommentIds.push(flaggedId);
        await db.insert(lessonComments).values({
          id: flaggedId,
          lessonId: firstLesson[0].id,
          userId: student.user.id,
          body: "Dúvida sinalizada para teste de revisão.",
          status: "FLAGGED",
        });

        const modRes = await service.moderateComment(editor, flaggedId, {
          status: "VISIBLE",
          replyBody: "Revisado pela equipe editorial.",
        });
        expect(modRes.ok).toBe(true);

        const [after] = await db
          .select()
          .from(lessonComments)
          .where(eq(lessonComments.id, flaggedId));
        expect(after?.status).toBe("VISIBLE");
      }

      // 4. Admin com 2FA cria cupom e concede matrícula manual + créditos
      const couponCode = `INT${Date.now().toString().slice(-6)}`;
      const couponRes = await service.createCoupon(admin2fa, {
        code: couponCode,
        discountType: "PERCENTAGE",
        discountValue: 15,
        stackableWithCampaign: false,
        singleUsePerPerson: false,
      });
      expect(couponRes.ok).toBe(true);
      if (couponRes.ok) createdCouponIds.push(couponRes.data.id);

      const grantRes = await service.grantManualEnrollment(admin2fa, {
        userId: student.user.id,
        productId: SEED_PRODUCT_IDS.RECORDED_COURSE,
        grantCredits: 2,
      });
      expect(grantRes.ok).toBe(true);

      const logsRes = await service.listAuditLogs(admin2fa, { pageSize: 10 });
      expect(logsRes.ok && logsRes.data.items.length >= 2).toBe(true);
    });
  },
);
