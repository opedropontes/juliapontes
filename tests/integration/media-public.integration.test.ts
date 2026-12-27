import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  assessmentItems,
  assessments,
  blogPosts,
  blogPostTranslations,
  mediaAssets,
  questionBankItems,
  questionBankMedia,
  supportMaterials,
  users,
} from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — mídia pública só serve asset ativo referenciado por conteúdo publicado (juliapontes#40)",
  () => {
    const createdUserIds: string[] = [];
    const createdMediaIds: string[] = [];
    const createdPostIds: string[] = [];
    const createdMaterialIds: string[] = [];
    const createdAssessmentIds: string[] = [];
    const createdQuestionIds: string[] = [];

    const ids = {
      publishedBlog: generateUuidV7(),
      bodyRef: generateUuidV7(),
      draftBlog: generateUuidV7(),
      deleted: generateUuidV7(),
      support: generateUuidV7(),
      assessment: generateUuidV7(),
      randomPool: generateUuidV7(),
      orphan: generateUuidV7(),
    };

    let editor: AuthenticatedActor;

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

    beforeAll(async () => {
      if (!databaseUrl) return;
      const { db } = getDb(databaseUrl);
      const now = new Date();

      const editorId = generateUuidV7();
      const editorEmail = `media-int-editor-${Date.now()}@juliapontes.test`;
      await db.insert(users).values({
        id: editorId,
        name: "Editora Integração",
        email: editorEmail,
        role: "EDITOR",
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(editorId);
      editor = {
        sessionId: generateUuidV7(),
        twoFactorEnabled: false,
        twoFactorVerifiedAt: null,
        user: {
          id: editorId,
          name: "Editora Integração",
          email: editorEmail,
          passwordHash: null,
          emailVerifiedAt: now,
          role: "EDITOR",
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

      for (const [key, mediaId] of Object.entries(ids)) {
        await db.insert(mediaAssets).values({
          id: mediaId,
          kind: "IMAGE",
          sourceProvider: "UPLOAD",
          r2ObjectKey: `media/integration-${key}-${mediaId}.png`,
          fileName: `${key}.png`,
          mimeType: "image/png",
          fileSizeBytes: 64,
          altPt: `Asset ${key}`,
          uploadedByUserId: editorId,
          deletedAt: key === "deleted" ? now : null,
        });
        createdMediaIds.push(mediaId);
      }

      const publishedPostId = generateUuidV7();
      const draftPostId = generateUuidV7();
      const bodyPostId = generateUuidV7();
      const deletedRefPostId = generateUuidV7();
      await db.insert(blogPosts).values([
        {
          id: publishedPostId,
          status: "PUBLISHED",
          coverImagePath: `/api/media/${ids.publishedBlog}`,
          authorUserId: editorId,
        },
        {
          id: draftPostId,
          status: "DRAFT",
          coverImagePath: `/api/media/${ids.draftBlog}`,
          authorUserId: editorId,
        },
        {
          id: bodyPostId,
          status: "PUBLISHED",
          authorUserId: editorId,
        },
        {
          id: deletedRefPostId,
          status: "PUBLISHED",
          coverImagePath: `/api/media/${ids.deleted}`,
          authorUserId: editorId,
        },
      ]);
      createdPostIds.push(publishedPostId, draftPostId, bodyPostId, deletedRefPostId);

      await db.insert(blogPostTranslations).values({
        id: generateUuidV7(),
        postId: bodyPostId,
        locale: "pt",
        slug: `media-int-body-${Date.now()}`,
        title: "Post com mídia no corpo",
        excerpt: "Resumo",
        contentJson: [
          { type: "media", kind: "IMAGE", src: `/api/media/${ids.bodyRef}`, alt: "Imagem" },
        ],
      });

      const materialId = generateUuidV7();
      await db.insert(supportMaterials).values({
        id: materialId,
        resourceType: "AUDIO",
        status: "PUBLISHED",
        isFreeArea: true,
        mediaAssetId: ids.support,
      });
      createdMaterialIds.push(materialId);

      const assessmentId = generateUuidV7();
      const questionId = generateUuidV7();
      await db.insert(assessments).values({
        id: assessmentId,
        kind: "QUIZ",
        selectionMode: "MANUAL",
        slug: `media-int-quiz-${Date.now()}`,
        titlePt: "Simulado de integração",
        status: "PUBLISHED",
      });
      createdAssessmentIds.push(assessmentId);
      await db.insert(questionBankItems).values({
        id: questionId,
        questionType: "MULTIPLE_CHOICE",
        promptPt: "Qual é a resposta correta?",
      });
      createdQuestionIds.push(questionId);
      await db.insert(questionBankMedia).values({
        id: generateUuidV7(),
        questionId,
        mediaKind: "IMAGE",
        mediaAssetId: ids.assessment,
      });
      await db.insert(assessmentItems).values({
        id: generateUuidV7(),
        assessmentId,
        questionId,
      });

      // Questão do pool aleatório de avaliação RANDOM_PER_ATTEMPT publicada (não entra em assessment_items)
      for (const mediaId of [ids.randomPool]) {
        const poolQuestionId = generateUuidV7();
        await db.insert(questionBankItems).values({
          id: poolQuestionId,
          questionType: "MULTIPLE_CHOICE",
          promptPt: "Questão do pool aleatório",
        });
        createdQuestionIds.push(poolQuestionId);
        await db.insert(questionBankMedia).values({
          id: generateUuidV7(),
          questionId: poolQuestionId,
          mediaKind: "AUDIO",
          mediaAssetId: mediaId,
        });
      }

      const publishedRandomId = generateUuidV7();
      await db.insert(assessments).values({
        id: publishedRandomId,
        kind: "QUIZ",
        selectionMode: "RANDOM_PER_ATTEMPT",
        slug: `media-int-random-${Date.now()}`,
        titlePt: "Simulado aleatório",
        status: "PUBLISHED",
      });
      createdAssessmentIds.push(publishedRandomId);
    });

    afterAll(async () => {
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        if (createdAssessmentIds.length > 0) {
          await db
            .delete(assessmentItems)
            .where(inArray(assessmentItems.assessmentId, createdAssessmentIds));
          await db.delete(assessments).where(inArray(assessments.id, createdAssessmentIds));
        }
        if (createdQuestionIds.length > 0) {
          await db
            .delete(questionBankMedia)
            .where(inArray(questionBankMedia.questionId, createdQuestionIds));
          await db
            .delete(questionBankItems)
            .where(inArray(questionBankItems.id, createdQuestionIds));
        }
        if (createdMaterialIds.length > 0) {
          await db
            .delete(supportMaterials)
            .where(inArray(supportMaterials.id, createdMaterialIds));
        }
        if (createdPostIds.length > 0) {
          await db
            .delete(blogPostTranslations)
            .where(inArray(blogPostTranslations.postId, createdPostIds));
          await db.delete(blogPosts).where(inArray(blogPosts.id, createdPostIds));
        }
        if (createdMediaIds.length > 0) {
          await db.delete(mediaAssets).where(inArray(mediaAssets.id, createdMediaIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
      }
      await closeDb();
    });

    it("detecta referência apenas em conteúdo publicado (capa, corpo, material, questão de avaliação)", async () => {
      const repo = new PgAdminRepository(databaseUrl!);

      await expect(repo.isMediaAssetReferencedByPublishedContent(ids.publishedBlog)).resolves.toBe(true);
      await expect(repo.isMediaAssetReferencedByPublishedContent(ids.bodyRef)).resolves.toBe(true);
      await expect(repo.isMediaAssetReferencedByPublishedContent(ids.support)).resolves.toBe(true);
      await expect(repo.isMediaAssetReferencedByPublishedContent(ids.assessment)).resolves.toBe(true);
      await expect(repo.isMediaAssetReferencedByPublishedContent(ids.randomPool)).resolves.toBe(true);
      // Referenciado por post publicado, mas soft-deleted: o filtro de deletedAt prevalece no serviço.
      await expect(repo.isMediaAssetReferencedByPublishedContent(ids.deleted)).resolves.toBe(true);

      await expect(repo.isMediaAssetReferencedByPublishedContent(ids.draftBlog)).resolves.toBe(false);
      await expect(repo.isMediaAssetReferencedByPublishedContent(ids.orphan)).resolves.toBe(false);
    });

    it("serviço público bloqueia soft-deleted e rascunho (404) e libera referenciado; gestor acessa rascunho, nunca soft-deleted", async () => {
      const service = createService();

      const okPublished = await service.getPublicMediaAssetBytes(ids.publishedBlog);
      expect(okPublished.ok).toBe(true);

      const okSupport = await service.getPublicMediaAssetBytes(ids.support);
      expect(okSupport.ok).toBe(true);

      for (const blocked of [ids.deleted, ids.draftBlog, ids.orphan]) {
        const res = await service.getPublicMediaAssetBytes(blocked);
        expect(res.ok, blocked).toBe(false);
        if (!res.ok) expect(res.error.httpStatus, blocked).toBe(404);
      }

      const managerDraft = await service.getMediaAssetBytesForManager(editor, ids.draftBlog);
      expect(managerDraft.ok).toBe(true);

      const managerDeleted = await service.getMediaAssetBytesForManager(editor, ids.deleted);
      expect(managerDeleted.ok).toBe(false);
      if (!managerDeleted.ok) expect(managerDeleted.error.httpStatus).toBe(404);

      const student = {
        ...editor,
        user: { ...editor.user, role: "STUDENT" as const },
      };
      const forbidden = await service.getMediaAssetBytesForManager(student, ids.draftBlog);
      expect(forbidden.ok).toBe(false);
      if (!forbidden.ok) expect(forbidden.error.code).toBe("FORBIDDEN");

      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        const rows = await db.select({ id: mediaAssets.id }).from(mediaAssets).where(eq(mediaAssets.id, ids.draftBlog));
        expect(rows).toHaveLength(1);
      }
    });
  },
);
