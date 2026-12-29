import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import { LmsService } from "@/application/lms/lms.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  certificates,
  courses,
  entitlements,
  lessonProgress,
  lessons,
  lessonTranslations,
  moduleItems,
  modules,
  products,
  productTranslations,
  ragDocuments,
  users,
} from "@/infrastructure/db/schema";
import { listLessonIdsByModule } from "@/infrastructure/lms/lesson-links";
import { attachModuleItem } from "@/infrastructure/lms/module-items.repository";
import { PgLmsRepository } from "@/infrastructure/lms/pg-lms.repository";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { PdfLibAdapter } from "@/infrastructure/pdf/pdf-lib.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Biblioteca de aulas reutilizáveis entre cursos (item 9 do PO)",
  () => {
    const createdUserIds: string[] = [];
    const createdProductIds: string[] = [];
    const createdLessonIds: string[] = [];

    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
      sessionSecret: "dev_only_integration_session_secret_min_32_chars",
    });
    const adminService = new AdminService({
      repo: new PgAdminRepository(databaseUrl ?? ""),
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
    const lmsService = new LmsService({
      repo: new PgLmsRepository(databaseUrl ?? ""),
      cipher,
      storage: new CloudflareR2StorageAdapter({
        accountId: undefined,
        accessKeyId: undefined,
        secretAccessKey: undefined,
        bucket: undefined,
        isProductionHttps: false,
      }),
      pdfProcessor: new PdfLibAdapter(),
      clock: { now: () => new Date() },
      appUrl: "http://localhost:3001",
    });

    const ctx = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest-lessons-library" };
    const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const uniqueTitle = `Aula Biblioteca Compartilhada ${runId}`;

    let adminActor: AuthenticatedActor;
    let adminUserId: string;
    let studentB: AuthenticatedActor;
    let studentBoth: AuthenticatedActor;
    let courseA: { productId: string; courseId: string; moduleId: string };
    let courseB: { productId: string; courseId: string; moduleId: string };
    let libraryLessonId: string;
    let unusedLessonId: string;

    const lessonInput = {
      videoProvider: "YOUTUBE" as const,
      videoExternalId: "M7lc1UVf-VE",
      durationSeconds: 840,
      isFreePreview: false,
      titlePt: uniqueTitle,
      titleIt: `Lezione Biblioteca Condivisa ${runId}`,
      summaryPt: "Resumo da aula da biblioteca",
      summaryIt: "Riassunto della lezione",
      contentNotesPt: "Notas didáticas compartilhadas entre cursos.",
      contentNotesIt: "Note didattiche condivise.",
      indexInTutor: true,
      categoryIds: [],
      tagIds: [],
      disciplineIds: [],
    };

    async function createActor(suffix: string, role: UserRole, twoFactor: boolean): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const userId = generateUuidV7();
      const email = `lessons-lib-${suffix}-${runId}@juliapontes.test`;
      await db.insert(users).values({
        id: userId,
        name: `Usuario Biblioteca ${suffix}`,
        email,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
        cpfCnpjEncrypted: cipher.encrypt("52998224725"),
      });
      createdUserIds.push(userId);
      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: twoFactor,
        twoFactorVerifiedAt: twoFactor ? now : null,
        user: {
          id: userId,
          name: `Usuario Biblioteca ${suffix}`,
          email,
          passwordHash: null,
          emailVerifiedAt: now,
          role,
          preferredLocale: "pt",
          phone: null,
          cpfCnpjEncrypted: cipher.encrypt("52998224725"),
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

    async function createCourseFixture(
      label: string,
      createdAt: Date,
    ): Promise<{ productId: string; courseId: string; moduleId: string }> {
      const { db } = getDb(databaseUrl!);
      const productId = generateUuidV7();
      const courseId = generateUuidV7();
      const moduleId = generateUuidV7();
      const slug = `biblioteca-${label}-${runId}`.toLowerCase();
      await db.insert(products).values({
        id: productId,
        productType: "RECORDED_COURSE",
        discipline: "ITALIAN",
        priceCents: 0,
        status: "PUBLISHED",
        createdAt,
        updatedAt: createdAt,
      });
      await db.insert(productTranslations).values([
        {
          id: generateUuidV7(),
          productId,
          locale: "pt",
          slug,
          title: `Curso Biblioteca ${label} (PT)`,
          subtitle: "Curso de teste",
          description: "Curso de teste",
          highlightsJson: [],
          createdAt,
          updatedAt: createdAt,
        },
        {
          id: generateUuidV7(),
          productId,
          locale: "it",
          slug: `${slug}-it`,
          title: `Corso Biblioteca ${label} (IT)`,
          subtitle: "Corso di test",
          description: "Corso di test",
          highlightsJson: [],
          createdAt,
          updatedAt: createdAt,
        },
      ]);
      await db.insert(courses).values({
        id: courseId,
        productId,
        workloadHours: 10,
        certificateEnabled: true,
        createdAt,
        updatedAt: createdAt,
      });
      await db.insert(modules).values({
        id: moduleId,
        courseId,
        position: 1,
        titlePt: `Módulo ${label}`,
        titleIt: `Modulo ${label}`,
        createdAt,
      });
      createdProductIds.push(productId);
      return { productId, courseId, moduleId };
    }

    beforeAll(async () => {
      if (!databaseUrl) return;
      const now = Date.now();
      courseA = await createCourseFixture("a", new Date(now - 2000));
      courseB = await createCourseFixture("b", new Date(now - 1000));

      adminActor = await createActor("admin", "ADMIN", true);
      adminUserId = adminActor.user.id;
      studentB = await createActor("aluno-b", "STUDENT", false);
      studentBoth = await createActor("aluno-ab", "STUDENT", false);

      const { db } = getDb(databaseUrl);
      await db.insert(entitlements).values([
        {
          id: generateUuidV7(),
          userId: studentB.user.id,
          productId: courseB.productId,
          sourceType: "MANUAL_GRANT",
          sourceId: generateUuidV7(),
          status: "ACTIVE",
        },
        {
          id: generateUuidV7(),
          userId: studentBoth.user.id,
          productId: courseA.productId,
          sourceType: "MANUAL_GRANT",
          sourceId: generateUuidV7(),
          status: "ACTIVE",
        },
        {
          id: generateUuidV7(),
          userId: studentBoth.user.id,
          productId: courseB.productId,
          sourceType: "MANUAL_GRANT",
          sourceId: generateUuidV7(),
          status: "ACTIVE",
        },
      ]);

      const created = await adminService.upsertLesson(
        adminActor,
        { ...lessonInput, moduleId: null, position: 1 },
        ctx,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      libraryLessonId = created.data;
      createdLessonIds.push(libraryLessonId);

      const unused = await adminService.upsertLesson(
        adminActor,
        { ...lessonInput, titlePt: `Aula Sem Uso ${runId}`, titleIt: `Lezione Senza Uso ${runId}`, indexInTutor: false, moduleId: null, position: 1 },
        ctx,
      );
      expect(unused.ok).toBe(true);
      if (!unused.ok) return;
      unusedLessonId = unused.data;
      createdLessonIds.push(unusedLessonId);
    });

    afterAll(async () => {
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        if (createdUserIds.length > 0) {
          await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
          await db.delete(certificates).where(inArray(certificates.userId, createdUserIds));
          await db.delete(lessonProgress).where(inArray(lessonProgress.userId, createdUserIds));
          await db.delete(entitlements).where(inArray(entitlements.userId, createdUserIds));
        }
        if (createdLessonIds.length > 0) {
          await db.delete(lessons).where(inArray(lessons.id, createdLessonIds));
        }
        if (createdProductIds.length > 0) {
          await db.delete(products).where(inArray(products.id, createdProductIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
      }
      await closeDb();
    });

    it("cria aula na biblioteca sem moduleId, anexa aos módulos dos cursos A e B e o helper devolve a aula em ambos", async () => {
      const { db } = getDb(databaseUrl!);
      const [row] = await db.select().from(lessons).where(eq(lessons.id, libraryLessonId));
      expect(row?.moduleId).toBeNull();
      expect(row?.durationSeconds).toBe(840);

      // Sem vínculo e sem módulo, o RAG não cria documento órfão (escopo PRODUCT_SPECIFIC exige curso).
      const ragBefore = await db
        .select()
        .from(ragDocuments)
        .where(
          and(
            eq(ragDocuments.sourceType, "LESSON_CONTENT"),
            eq(ragDocuments.sourceRefId, libraryLessonId),
          ),
        );
      expect(ragBefore).toHaveLength(0);

      const before = await listLessonIdsByModule(db, [courseA.moduleId, courseB.moduleId]);
      expect(before.get(courseA.moduleId) ?? []).toEqual([]);
      expect(before.get(courseB.moduleId) ?? []).toEqual([]);

      const attachedA = await attachModuleItem(databaseUrl!, {
        moduleId: courseA.moduleId,
        itemType: "LESSON",
        lessonId: libraryLessonId,
        actorUserId: adminUserId,
      });
      const attachedB = await attachModuleItem(databaseUrl!, {
        moduleId: courseB.moduleId,
        itemType: "LESSON",
        lessonId: libraryLessonId,
        actorUserId: adminUserId,
      });
      // Idempotente: anexar de novo ao mesmo módulo devolve o mesmo item.
      const attachedAgain = await attachModuleItem(databaseUrl!, {
        moduleId: courseA.moduleId,
        itemType: "LESSON",
        lessonId: libraryLessonId,
        actorUserId: adminUserId,
      });
      expect(attachedAgain.id).toBe(attachedA.id);
      expect(attachedB.id).not.toBe(attachedA.id);

      const after = await listLessonIdsByModule(db, [courseA.moduleId, courseB.moduleId]);
      expect(after.get(courseA.moduleId)).toEqual([libraryLessonId]);
      expect(after.get(courseB.moduleId)).toEqual([libraryLessonId]);

      const links = await db
        .select()
        .from(moduleItems)
        .where(eq(moduleItems.lessonId, libraryLessonId));
      expect(links).toHaveLength(2);

      const listed = await adminService.listLibraryLessons(adminActor, { q: uniqueTitle });
      expect(listed.ok).toBe(true);
      if (!listed.ok) return;
      expect(listed.data.total).toBe(1);
      const item = listed.data.items[0]!;
      expect(item.id).toBe(libraryLessonId);
      expect(item.titlePt).toBe(uniqueTitle);
      expect(item.usageCount).toBe(2);
      expect(item.courses.map((c) => c.courseId).sort()).toEqual(
        [courseA.courseId, courseB.courseId].sort(),
      );
      expect(item.courses.find((c) => c.courseId === courseB.courseId)?.titlePt).toBe(
        "Curso Biblioteca b (PT)",
      );
      expect(item.indexInTutor).toBe(false);
    });

    it("aluno com entitlement só do curso B vê a aula, conclui e recebe certificado do curso B", async () => {
      const ws = await lmsService.getCourseWorkspace(studentB, courseB.courseId, undefined, "pt");
      expect(ws.ok).toBe(true);
      if (!ws.ok) return;
      expect(ws.data.modules).toHaveLength(1);
      expect(ws.data.modules[0]!.lessons.map((l) => l.id)).toEqual([libraryLessonId]);
      expect(ws.data.modules[0]!.lessons[0]!.moduleId).toBe(courseB.moduleId);
      expect(ws.data.modules[0]!.lessons[0]!.position).toBe(1);
      expect(ws.data.totalLessons).toBe(1);
      expect(ws.data.activeLesson?.id).toBe(libraryLessonId);

      // Curso A não tem entitlement → 403.
      const blocked = await lmsService.getCourseWorkspace(studentB, courseA.courseId, undefined, "pt");
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) expect(blocked.error.httpStatus).toBe(403);

      // Comentário na aula compartilhada é liberado pelo entitlement do curso B.
      const comment = await lmsService.postLessonComment(studentB, libraryLessonId, {
        body: "Dúvida sobre a aula compartilhada entre cursos.",
      });
      expect(comment.ok).toBe(true);

      const progress = await lmsService.updateLessonProgress(
        studentB,
        libraryLessonId,
        { completed: true, lastPositionSeconds: 840 },
        "pt",
      );
      expect(progress.ok).toBe(true);
      if (!progress.ok) return;
      expect(progress.data.completedLessons).toBe(1);
      expect(progress.data.totalLessons).toBe(1);
      expect(progress.data.progressPct).toBe(100);
      expect(progress.data.certificate?.courseId).toBe(courseB.courseId);
      expect(progress.data.certificate?.studentCpfSnapshot).toBe("52998224725");

      const { db } = getDb(databaseUrl!);
      const progressRows = await db
        .select()
        .from(lessonProgress)
        .where(
          and(
            eq(lessonProgress.userId, studentB.user.id),
            eq(lessonProgress.lessonId, libraryLessonId),
          ),
        );
      expect(progressRows).toHaveLength(1);
      expect(progressRows[0]?.completedAt).not.toBeNull();
    });

    it("progresso é único por aula e compartilhado entre os cursos; o painel do aluno conta a aula nos dois", async () => {
      const dashboard = await lmsService.getStudentDashboard(studentBoth, "pt");
      expect(dashboard.ok).toBe(true);
      if (!dashboard.ok) return;
      expect(dashboard.data.enrolledCourses).toHaveLength(2);
      for (const card of dashboard.data.enrolledCourses) {
        expect(card.totalLessons).toBe(1);
        expect(card.completedLessons).toBe(0);
        expect(card.nextLessonId).toBe(libraryLessonId);
      }

      const wsB = await lmsService.getCourseWorkspace(
        studentBoth,
        courseB.courseId,
        libraryLessonId,
        "pt",
      );
      expect(wsB.ok).toBe(true);
      if (!wsB.ok) return;
      expect(wsB.data.activeLesson?.completed).toBe(false);

      // Aluno tem os dois cursos: o vínculo primário é o curso A (mais antigo) → certificado de A.
      const progress = await lmsService.updateLessonProgress(
        studentBoth,
        libraryLessonId,
        { completed: true, lastPositionSeconds: 500 },
        "pt",
      );
      expect(progress.ok).toBe(true);
      if (!progress.ok) return;
      expect(progress.data.progressPct).toBe(100);
      expect(progress.data.certificate?.courseId).toBe(courseA.courseId);

      // Mesmo progresso (por aula) refletido no outro curso que contém a aula.
      const wsAAfter = await lmsService.getCourseWorkspace(
        studentBoth,
        courseA.courseId,
        libraryLessonId,
        "pt",
      );
      const wsBAfter = await lmsService.getCourseWorkspace(
        studentBoth,
        courseB.courseId,
        libraryLessonId,
        "pt",
      );
      expect(wsAAfter.ok && wsAAfter.data.activeLesson?.completed).toBe(true);
      expect(wsBAfter.ok && wsBAfter.data.activeLesson?.completed).toBe(true);
      expect(wsBAfter.ok && wsBAfter.data.completedLessons).toBe(1);
      expect(wsBAfter.ok && wsBAfter.data.progressPct).toBe(100);

      const dashboardAfter = await lmsService.getStudentDashboard(studentBoth, "pt");
      expect(dashboardAfter.ok).toBe(true);
      if (dashboardAfter.ok) {
        for (const card of dashboardAfter.data.enrolledCourses) {
          expect(card.completedLessons).toBe(1);
          expect(card.progressPct).toBe(100);
        }
      }
    });

    it("atualizar aula da biblioteca indexa no Tutor usando o primeiro vínculo; excluir com progresso → 409 LESSON_IN_USE", async () => {
      const updated = await adminService.updateLibraryLesson(
        adminActor,
        libraryLessonId,
        { ...lessonInput, titlePt: `${uniqueTitle} (editada)` },
        ctx,
      );
      expect(updated.ok).toBe(true);

      const { db } = getDb(databaseUrl!);
      const trs = await db
        .select()
        .from(lessonTranslations)
        .where(
          and(
            eq(lessonTranslations.lessonId, libraryLessonId),
            eq(lessonTranslations.locale, "pt"),
          ),
        );
      expect(trs[0]?.title).toBe(`${uniqueTitle} (editada)`);

      const ragRows = await db
        .select()
        .from(ragDocuments)
        .where(
          and(
            eq(ragDocuments.sourceType, "LESSON_CONTENT"),
            eq(ragDocuments.sourceRefId, libraryLessonId),
          ),
        );
      expect(ragRows).toHaveLength(1);
      expect(ragRows[0]?.scopeType).toBe("PRODUCT_SPECIFIC");
      expect(ragRows[0]?.productId).toBe(courseA.productId);
      expect(ragRows[0]?.isEnabled).toBe(true);

      const inUse = await adminService.deleteLibraryLesson(adminActor, libraryLessonId, ctx);
      expect(inUse.ok).toBe(false);
      if (!inUse.ok) {
        expect(inUse.error.httpStatus).toBe(409);
        expect(inUse.error.code).toBe("LESSON_IN_USE");
        expect(inUse.error.messageKey).toBe("adminStudio.lessons.errors.inUse");
      }
      const stillThere = await db.select().from(lessons).where(eq(lessons.id, libraryLessonId));
      expect(stillThere).toHaveLength(1);

      const missing = await adminService.updateLibraryLesson(
        adminActor,
        generateUuidV7(),
        lessonInput,
        ctx,
      );
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.error.httpStatus).toBe(404);

      const deleteMissing = await adminService.deleteLibraryLesson(adminActor, generateUuidV7(), ctx);
      expect(deleteMissing.ok).toBe(false);
      if (!deleteMissing.ok) expect(deleteMissing.error.httpStatus).toBe(404);
    });

    it("excluir aula sem uso apaga a aula, traduções, vínculos em module_items e documento do Tutor", async () => {
      const { db } = getDb(databaseUrl!);
      // Anexa a aula sem uso ao módulo A e indexa no Tutor para provar o cascade.
      await attachModuleItem(databaseUrl!, {
        moduleId: courseA.moduleId,
        itemType: "LESSON",
        lessonId: unusedLessonId,
        actorUserId: adminUserId,
      });
      const indexed = await adminService.updateLibraryLesson(
        adminActor,
        unusedLessonId,
        { ...lessonInput, titlePt: `Aula Sem Uso ${runId}`, indexInTutor: true },
        ctx,
      );
      expect(indexed.ok).toBe(true);

      const before = await db
        .select()
        .from(lessonTranslations)
        .where(eq(lessonTranslations.lessonId, unusedLessonId));
      expect(before.length).toBe(2);

      const deleted = await adminService.deleteLibraryLesson(adminActor, unusedLessonId, ctx);
      expect(deleted.ok).toBe(true);

      expect(await db.select().from(lessons).where(eq(lessons.id, unusedLessonId))).toHaveLength(0);
      expect(
        await db.select().from(lessonTranslations).where(eq(lessonTranslations.lessonId, unusedLessonId)),
      ).toHaveLength(0);
      expect(
        await db.select().from(moduleItems).where(eq(moduleItems.lessonId, unusedLessonId)),
      ).toHaveLength(0);
      expect(
        await db
          .select()
          .from(ragDocuments)
          .where(
            and(
              eq(ragDocuments.sourceType, "LESSON_CONTENT"),
              eq(ragDocuments.sourceRefId, unusedLessonId),
            ),
          ),
      ).toHaveLength(0);

      const audit = await db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.actorUserId, adminUserId), eq(auditLogs.action, "LESSON_DELETED")));
      expect(audit.length).toBeGreaterThanOrEqual(1);
    });
  },
);
