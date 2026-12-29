import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import { AssessmentsService } from "@/application/assessments/assessments.service";
import { LmsService } from "@/application/lms/lms.service";
import { ContentLinksService } from "@/application/teaching/content-links.service";
import { FormationsService } from "@/application/teaching/formations.service";
import { ModulesService } from "@/application/teaching/modules.service";
import { PrerequisitesService } from "@/application/teaching/prerequisites.service";
import { TaxonomyService } from "@/application/taxonomy/taxonomy.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { getDb } from "@/infrastructure/db/client";
import {
  assessments,
  auditLogs,
  categories,
  contentLinks,
  courseModules,
  courses,
  disciplines,
  entitlements,
  entityDisciplines,
  formations,
  lessonProgress,
  lessons,
  lessonTranslations,
  moduleItems,
  moduleLessons,
  modules,
  prerequisites,
  products,
  productTranslations,
  questionBankItems,
  supportMaterials,
  tags,
  users,
} from "@/infrastructure/db/schema";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";
import { PgLmsRepository } from "@/infrastructure/lms/pg-lms.repository";
import { PdfLibAdapter } from "@/infrastructure/pdf/pdf-lib.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";
import { PgTaxonomyRepository } from "@/infrastructure/taxonomy/pg-taxonomy.repository";
import { PgTeachingRepository } from "@/infrastructure/teaching/pg-teaching.repository";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Ensino: relações reutilizáveis M2 (issue #115)",
  () => {
    const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const createdUserIds: string[] = [];
    const createdProductIds: string[] = [];
    const createdLessonIds: string[] = [];
    const createdModuleIds: string[] = [];
    const createdFormationIds: string[] = [];
    const createdAssessmentIds: string[] = [];
    const createdQuestionIds: string[] = [];
    const createdMaterialIds: string[] = [];
    const createdDisciplineIds: string[] = [];
    const createdCategoryIds: string[] = [];
    const createdTagIds: string[] = [];

    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
      sessionSecret: "dev_only_integration_session_secret_min_32_chars",
    });
    const clock = { now: () => new Date() };

    const teachingRepo = new PgTeachingRepository(databaseUrl ?? "");
    const formationsService = new FormationsService({ repo: teachingRepo, clock });
    const modulesService = new ModulesService({ repo: teachingRepo, clock });
    const contentLinksService = new ContentLinksService({ repo: teachingRepo, clock });
    const prerequisitesService = new PrerequisitesService({ repo: teachingRepo, clock });
    const taxonomyService = new TaxonomyService(new PgTaxonomyRepository(databaseUrl ?? ""), clock);
    const assessmentsService = new AssessmentsService(
      new PgAssessmentsRepository(databaseUrl ?? ""),
      clock,
      teachingRepo,
    );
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
      clock,
      appUrl: "http://localhost:3001",
      prerequisiteGate: teachingRepo,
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
      clock,
      envMediaKeys: {},
      resendConfigured: false,
    });

    let admin: AuthenticatedActor;
    let student: AuthenticatedActor;
    let courseA: { productId: string; courseId: string };
    let courseB: { productId: string; courseId: string };
    let lesson1Id: string;
    let lesson2Id: string;
    let lesson3Id: string;

    async function createActor(
      suffix: string,
      role: UserRole,
      twoFactor: boolean,
    ): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const userId = generateUuidV7();
      const email = `teaching-${suffix}-${runId}@juliapontes.test`;
      await db.insert(users).values({
        id: userId,
        name: `Usuario Ensino ${suffix}`,
        email,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(userId);
      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: twoFactor,
        twoFactorVerifiedAt: twoFactor ? now : null,
        user: {
          id: userId,
          name: `Usuario Ensino ${suffix}`,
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

    async function createCourseFixture(label: string): Promise<{ productId: string; courseId: string }> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const productId = generateUuidV7();
      const courseId = generateUuidV7();
      const slug = `teaching-${label}-${runId}`.toLowerCase();
      await db.insert(products).values({
        id: productId,
        productType: "RECORDED_COURSE",
        discipline: "ITALIAN",
        priceCents: 0,
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
      });
      await db.insert(productTranslations).values([
        {
          id: generateUuidV7(),
          productId,
          locale: "pt",
          slug,
          title: `Curso Ensino ${label} (PT)`,
          subtitle: "Curso de teste",
          description: "Curso de teste",
          highlightsJson: [],
          createdAt: now,
          updatedAt: now,
        },
        {
          id: generateUuidV7(),
          productId,
          locale: "it",
          slug: `${slug}-it`,
          title: `Corso Insegnamento ${label} (IT)`,
          subtitle: "Corso di test",
          description: "Corso di test",
          highlightsJson: [],
          createdAt: now,
          updatedAt: now,
        },
      ]);
      await db.insert(courses).values({
        id: courseId,
        productId,
        workloadHours: 10,
        certificateEnabled: true,
        createdAt: now,
        updatedAt: now,
      });
      createdProductIds.push(productId);
      return { productId, courseId };
    }

    async function createLessonFixture(label: string): Promise<string> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7();
      await db.insert(lessons).values({
        id,
        position: 1,
        durationSeconds: 300,
        isFreePreview: false,
        createdAt: now,
      });
      await db.insert(lessonTranslations).values([
        {
          id: generateUuidV7(),
          lessonId: id,
          locale: "pt",
          title: `Aula Ensino ${label}`,
          summary: `Resumo da aula ${label}`,
          contentNotes: `Notas da aula ${label}`,
        },
        {
          id: generateUuidV7(),
          lessonId: id,
          locale: "it",
          title: `Lezione Insegnamento ${label}`,
          summary: `Riassunto della lezione ${label}`,
          contentNotes: `Note della lezione ${label}`,
        },
      ]);
      createdLessonIds.push(id);
      return id;
    }

    beforeAll(async () => {
      if (!databaseUrl) return;
      admin = await createActor("admin", "ADMIN", true);
      student = await createActor("aluno", "STUDENT", false);
      courseA = await createCourseFixture("a");
      courseB = await createCourseFixture("b");
      lesson1Id = await createLessonFixture("1");
      lesson2Id = await createLessonFixture("2");
      lesson3Id = await createLessonFixture("3");

      const { db } = getDb(databaseUrl);
      await db.insert(entitlements).values({
        id: generateUuidV7(),
        userId: student.user.id,
        productId: courseB.productId,
        sourceType: "MANUAL_GRANT",
        sourceId: generateUuidV7(),
        status: "ACTIVE",
      });
    });

    afterAll(async () => {
      if (!databaseUrl) return;
      const { db } = getDb(databaseUrl);
      if (createdUserIds.length > 0) {
        await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
        await db.delete(lessonProgress).where(inArray(lessonProgress.userId, createdUserIds));
        await db.delete(entitlements).where(inArray(entitlements.userId, createdUserIds));
      }
      if (createdLessonIds.length > 0) {
        await db.delete(prerequisites).where(inArray(prerequisites.prerequisiteId, createdLessonIds));
        await db.delete(contentLinks).where(inArray(contentLinks.parentId, createdLessonIds));
      }
      if (createdFormationIds.length > 0) {
        await db.delete(prerequisites).where(inArray(prerequisites.entityId, createdFormationIds));
        await db.delete(contentLinks).where(inArray(contentLinks.parentId, createdFormationIds));
        await db.delete(formations).where(inArray(formations.id, createdFormationIds));
      }
      if (createdModuleIds.length > 0) {
        await db.delete(prerequisites).where(inArray(prerequisites.entityId, createdModuleIds));
        await db.delete(contentLinks).where(inArray(contentLinks.parentId, createdModuleIds));
        await db.delete(modules).where(inArray(modules.id, createdModuleIds));
      }
      if (createdMaterialIds.length > 0) {
        await db.delete(contentLinks).where(inArray(contentLinks.childId, createdMaterialIds));
        await db.delete(prerequisites).where(inArray(prerequisites.prerequisiteId, createdMaterialIds));
        await db.delete(supportMaterials).where(inArray(supportMaterials.id, createdMaterialIds));
      }
      if (createdAssessmentIds.length > 0) {
        await db.delete(contentLinks).where(inArray(contentLinks.childId, createdAssessmentIds));
        await db.delete(assessments).where(inArray(assessments.id, createdAssessmentIds));
      }
      if (createdQuestionIds.length > 0) {
        await db.delete(questionBankItems).where(inArray(questionBankItems.id, createdQuestionIds));
      }
      if (createdLessonIds.length > 0) {
        await db.delete(lessons).where(inArray(lessons.id, createdLessonIds));
      }
      if (createdProductIds.length > 0) {
        await db.delete(products).where(inArray(products.id, createdProductIds));
      }
      if (createdDisciplineIds.length > 0) {
        await db.delete(entityDisciplines).where(inArray(entityDisciplines.disciplineId, createdDisciplineIds));
        await db.delete(disciplines).where(inArray(disciplines.id, createdDisciplineIds));
      }
      if (createdCategoryIds.length > 0) {
        await db.delete(categories).where(inArray(categories.id, createdCategoryIds));
      }
      if (createdTagIds.length > 0) {
        await db.delete(tags).where(inArray(tags.id, createdTagIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
    });

    it("(a) formação com 2 cursos publica; com 1 curso falha 422 FORMATION_MIN_COURSES; publicada não perde curso", async () => {
      const created = await formationsService.upsert(admin, {
        slug: `formacao-${runId}`,
        position: 0,
        pt: { title: "Formação Ensino", summary: "Formação de teste do M2.", description: "" },
        it: { title: "Formazione Insegnamento", summary: "Formazione di test.", description: "" },
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      createdFormationIds.push(created.data.id);
      expect(created.data.status).toBe("DRAFT");
      expect(created.data.courses).toHaveLength(0);

      // 0 cursos → 422
      const zero = await formationsService.publish(admin, created.data.id);
      expect(zero.ok).toBe(false);
      if (!zero.ok) {
        expect(zero.error.code).toBe("FORMATION_MIN_COURSES");
        expect(zero.error.httpStatus).toBe(422);
        expect(zero.error.messageKey).toBe("teaching.errors.formationMinCourses");
      }

      // 1 curso → ainda falha
      const addA = await formationsService.addCourse(admin, created.data.id, courseA.courseId);
      expect(addA.ok).toBe(true);
      if (addA.ok) expect(addA.data.courses).toHaveLength(1);
      const one = await formationsService.publish(admin, created.data.id);
      expect(one.ok).toBe(false);
      if (!one.ok) expect(one.error.code).toBe("FORMATION_MIN_COURSES");

      // 2 cursos → publica
      const addB = await formationsService.addCourse(admin, created.data.id, courseB.courseId);
      expect(addB.ok).toBe(true);
      const published = await formationsService.publish(admin, created.data.id);
      expect(published.ok).toBe(true);
      if (!published.ok) return;
      expect(published.data.status).toBe("PUBLISHED");
      expect(published.data.courses.map((c) => c.courseId)).toEqual([
        courseA.courseId,
        courseB.courseId,
      ]);

      // reordena (B antes de A)
      const reordered = await formationsService.reorderCourses(admin, created.data.id, [
        courseB.courseId,
        courseA.courseId,
      ]);
      expect(reordered.ok).toBe(true);
      if (reordered.ok) {
        expect(reordered.data.courses.map((c) => c.courseId)).toEqual([
          courseB.courseId,
          courseA.courseId,
        ]);
      }

      // publicada não pode cair abaixo de 2 cursos
      const drop = await formationsService.removeCourse(admin, created.data.id, courseB.courseId);
      expect(drop.ok).toBe(false);
      if (!drop.ok) expect(drop.error.code).toBe("FORMATION_MIN_COURSES");
      const still = await formationsService.getById(admin, created.data.id);
      expect(still.ok).toBe(true);
      if (still.ok) expect(still.data.courses).toHaveLength(2);

      // slug duplicado → 409
      const dup = await formationsService.upsert(admin, {
        slug: `formacao-${runId}`,
        position: 0,
        pt: { title: "Outra", summary: "Outra formação.", description: "" },
      });
      expect(dup.ok).toBe(false);
      if (!dup.ok) expect(dup.error.httpStatus).toBe(409);

      // soft delete
      const removed = await formationsService.remove(admin, created.data.id);
      expect(removed.ok).toBe(true);
      const gone = await formationsService.getById(admin, created.data.id);
      expect(gone.ok).toBe(false);
      if (!gone.ok) expect(gone.error.code).toBe("NOT_FOUND");
    });

    it("(b) módulo reutilizado em 2 cursos (course_modules + module_lessons + espelho module_items + workspace)", async () => {
      const created = await modulesService.upsert(admin, {
        titlePt: "Módulo Reutilizável",
        titleIt: "Modulo Riutilizzabile",
        slug: `modulo-${runId}`,
        status: "PUBLISHED",
        position: 1,
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      createdModuleIds.push(created.data.id);
      const moduleId = created.data.id;

      const linkLesson = await modulesService.linkLesson(admin, moduleId, lesson1Id);
      expect(linkLesson.ok).toBe(true);
      const linkLesson2 = await modulesService.linkLesson(admin, moduleId, lesson2Id);
      expect(linkLesson2.ok).toBe(true);

      const toA = await modulesService.linkToCourse(admin, moduleId, courseA.courseId);
      expect(toA.ok).toBe(true);
      const toB = await modulesService.linkToCourse(admin, moduleId, courseB.courseId);
      expect(toB.ok).toBe(true);

      const detail = await modulesService.getById(admin, moduleId);
      expect(detail.ok).toBe(true);
      if (!detail.ok) return;
      expect(detail.data.courses.map((c) => c.courseId).sort()).toEqual(
        [courseA.courseId, courseB.courseId].sort(),
      );
      expect(detail.data.lessons.map((l) => l.lessonId)).toEqual([lesson1Id, lesson2Id]);

      const { db } = getDb(databaseUrl!);
      const cmRows = await db
        .select({ courseId: courseModules.courseId })
        .from(courseModules)
        .where(eq(courseModules.moduleId, moduleId));
      expect(cmRows).toHaveLength(2);
      const mirrorRows = await db
        .select({ lessonId: moduleItems.lessonId })
        .from(moduleItems)
        .where(and(eq(moduleItems.moduleId, moduleId), eq(moduleItems.itemType, "LESSON")));
      expect(mirrorRows).toHaveLength(2);

      // O aluno (entitlement no curso B) vê o módulo reutilizado no workspace do curso B.
      const workspace = await lmsService.getCourseWorkspace(
        student,
        courseB.courseId,
        lesson1Id,
        "pt",
      );
      expect(workspace.ok).toBe(true);
      if (workspace.ok) {
        expect(workspace.data.modules.some((m) => m.id === moduleId)).toBe(true);
        const moduleView = workspace.data.modules.find((m) => m.id === moduleId);
        expect(moduleView?.lessons.map((l) => l.id)).toEqual([lesson1Id, lesson2Id]);
      }

      // listModules inclui o módulo com os 2 cursos
      const listed = await modulesService.list(admin);
      expect(listed.ok).toBe(true);
      if (listed.ok) {
        const found = listed.data.find((m) => m.id === moduleId);
        expect(found?.courses).toHaveLength(2);
      }

      // desvincular do curso B mantém o curso A
      const unlink = await modulesService.unlinkFromCourse(admin, moduleId, courseB.courseId);
      expect(unlink.ok).toBe(true);
      const after = await modulesService.getById(admin, moduleId);
      if (after.ok) expect(after.data.courses.map((c) => c.courseId)).toEqual([courseA.courseId]);

      // desvincular aula remove de module_lessons e do espelho module_items
      const unlinkLesson = await modulesService.unlinkLesson(admin, moduleId, lesson1Id);
      expect(unlinkLesson.ok).toBe(true);
      const mirrorAfter = await db
        .select({ lessonId: moduleItems.lessonId })
        .from(moduleItems)
        .where(
          and(
            eq(moduleItems.moduleId, moduleId),
            eq(moduleItems.itemType, "LESSON"),
            eq(moduleItems.lessonId, lesson1Id),
          ),
        );
      expect(mirrorAfter).toHaveLength(0);
      const mlAfter = await db
        .select({ lessonId: moduleLessons.lessonId })
        .from(moduleLessons)
        .where(
          and(eq(moduleLessons.moduleId, moduleId), eq(moduleLessons.lessonId, lesson1Id)),
        );
      expect(mlAfter).toHaveLength(0);
    });

    it("(c) material anexado a curso e a aula (content_links) + disciplina N-N no material", async () => {
      const disc = await taxonomyService.upsertDiscipline(admin, {
        slug: `disc-mat-${runId}`,
        namePt: "Disciplina Material",
        nameIt: "Disciplina Materiale",
        position: 1,
        isActive: true,
      });
      expect(disc.ok).toBe(true);
      if (!disc.ok) return;
      createdDisciplineIds.push(disc.data.id);

      const material = await taxonomyService.upsertSupportMaterial(admin, {
        legacyDiscipline: "ITALIAN",
        levelLabel: "A1",
        resourceType: "PDF_GUIDE",
        isFreeArea: true,
        freeAccessGate: "PUBLIC",
        status: "PUBLISHED",
        categoryIds: [],
        tagIds: [],
        disciplineIds: [disc.data.id],
        pt: {
          slug: `material-ensino-${runId}`,
          title: "Material de Apoio Ensino",
          summary: "Resumo do material de apoio do Ensino.",
        },
      });
      expect(material.ok).toBe(true);
      if (!material.ok) return;
      createdMaterialIds.push(material.data.id);
      expect(material.data.disciplineIds).toEqual([disc.data.id]);

      const listMaterials = await taxonomyService.listSupportMaterials(admin);
      expect(listMaterials.ok).toBe(true);
      if (listMaterials.ok) {
        const found = listMaterials.data.find((m) => m.id === material.data.id);
        expect(found?.disciplineIds).toEqual([disc.data.id]);
      }

      // anexa ao curso A e à aula 1
      const linkCourse = await contentLinksService.link(admin, {
        parentType: "COURSE",
        parentId: courseA.courseId,
        childType: "SUPPORT_MATERIAL",
        childId: material.data.id,
        position: 1,
      });
      expect(linkCourse.ok).toBe(true);
      const linkLesson = await contentLinksService.link(admin, {
        parentType: "LESSON",
        parentId: lesson1Id,
        childType: "SUPPORT_MATERIAL",
        childId: material.data.id,
        position: 1,
      });
      expect(linkLesson.ok).toBe(true);

      const byCourse = await contentLinksService.list(admin, "COURSE", courseA.courseId);
      expect(byCourse.ok).toBe(true);
      if (byCourse.ok) {
        expect(byCourse.data.map((l) => l.childId)).toContain(material.data.id);
      }
      const byLesson = await contentLinksService.list(admin, "LESSON", lesson1Id);
      expect(byLesson.ok).toBe(true);
      if (byLesson.ok) {
        expect(byLesson.data.map((l) => l.childId)).toContain(material.data.id);
      }

      // duplicado → 409
      const dup = await contentLinksService.link(admin, {
        parentType: "COURSE",
        parentId: courseA.courseId,
        childType: "SUPPORT_MATERIAL",
        childId: material.data.id,
        position: 1,
      });
      expect(dup.ok).toBe(false);
      if (!dup.ok) expect(dup.error.httpStatus).toBe(409);

      // pai inexistente → 404
      const missingParent = await contentLinksService.link(admin, {
        parentType: "COURSE",
        parentId: generateUuidV7(),
        childType: "SUPPORT_MATERIAL",
        childId: material.data.id,
        position: 1,
      });
      expect(missingParent.ok).toBe(false);
      if (!missingParent.ok) expect(missingParent.error.code).toBe("NOT_FOUND");

      // filho inexistente → 404
      const missingChild = await contentLinksService.link(admin, {
        parentType: "LESSON",
        parentId: lesson1Id,
        childType: "ASSESSMENT",
        childId: generateUuidV7(),
        position: 1,
      });
      expect(missingChild.ok).toBe(false);
      if (!missingChild.ok) expect(missingChild.error.code).toBe("NOT_FOUND");

      // unlink remove
      if (linkCourse.ok) {
        const unlinked = await contentLinksService.unlink(admin, linkCourse.data.id);
        expect(unlinked.ok).toBe(true);
      }
      const after = await contentLinksService.list(admin, "COURSE", courseA.courseId);
      if (after.ok) expect(after.data.some((l) => l.childId === material.data.id)).toBe(false);
    });

    it("(d) pré-requisito circular rejeitado (422 PREREQUISITE_CYCLE) e auto-referência rejeitada", async () => {
      const first = await prerequisitesService.add(admin, {
        entityType: "LESSON",
        entityId: lesson2Id,
        prerequisiteType: "LESSON",
        prerequisiteId: lesson1Id,
        blocksAccess: false,
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;

      // L1 exige L2 fecharia o ciclo L2→L1→L2
      const cycle = await prerequisitesService.add(admin, {
        entityType: "LESSON",
        entityId: lesson1Id,
        prerequisiteType: "LESSON",
        prerequisiteId: lesson2Id,
        blocksAccess: true,
      });
      expect(cycle.ok).toBe(false);
      if (!cycle.ok) {
        expect(cycle.error.code).toBe("PREREQUISITE_CYCLE");
        expect(cycle.error.httpStatus).toBe(422);
        expect(cycle.error.messageKey).toBe("teaching.errors.prerequisiteCycle");
      }

      // auto-referência → 422 VALIDATION_ERROR
      const self = await prerequisitesService.add(admin, {
        entityType: "LESSON",
        entityId: lesson1Id,
        prerequisiteType: "LESSON",
        prerequisiteId: lesson1Id,
        blocksAccess: true,
      });
      expect(self.ok).toBe(false);
      if (!self.ok) {
        expect(self.error.code).toBe("VALIDATION_ERROR");
        expect(self.error.httpStatus).toBe(422);
        expect(self.error.messageKey).toBe("teaching.errors.prerequisiteSelf");
      }

      // entidade inexistente → 404
      const missing = await prerequisitesService.add(admin, {
        entityType: "LESSON",
        entityId: generateUuidV7(),
        prerequisiteType: "LESSON",
        prerequisiteId: lesson1Id,
        blocksAccess: false,
      });
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.error.code).toBe("NOT_FOUND");

      // duplicado → 409
      const dup = await prerequisitesService.add(admin, {
        entityType: "LESSON",
        entityId: lesson2Id,
        prerequisiteType: "LESSON",
        prerequisiteId: lesson1Id,
        blocksAccess: false,
      });
      expect(dup.ok).toBe(false);
      if (!dup.ok) expect(dup.error.httpStatus).toBe(409);

      // list + remove
      const listed = await prerequisitesService.list(admin, "LESSON", lesson2Id);
      expect(listed.ok).toBe(true);
      if (listed.ok) expect(listed.data.map((p) => p.id)).toContain(first.data.id);

      const removed = await prerequisitesService.remove(admin, first.data.id);
      expect(removed.ok).toBe(true);
      const after = await prerequisitesService.list(admin, "LESSON", lesson2Id);
      if (after.ok) expect(after.data.some((p) => p.id === first.data.id)).toBe(false);
    });

    it("(e) gate 403 PREREQUISITE_NOT_MET x advisory ok no acesso do aluno (aula e avaliação)", async () => {
      // Módulo no curso B com L1, L2 e L3
      const mod = await modulesService.upsert(admin, {
        titlePt: "Módulo Gate",
        titleIt: "Modulo Gate",
        slug: `modulo-gate-${runId}`,
        status: "PUBLISHED",
        position: 1,
      });
      expect(mod.ok).toBe(true);
      if (!mod.ok) return;
      createdModuleIds.push(mod.data.id);
      for (const [idx, lessonId] of [lesson1Id, lesson2Id, lesson3Id].entries()) {
        const linked = await modulesService.linkLesson(admin, mod.data.id, lessonId, idx + 1);
        expect(linked.ok).toBe(true);
      }
      const linkedCourse = await modulesService.linkToCourse(admin, mod.data.id, courseB.courseId);
      expect(linkedCourse.ok).toBe(true);

      // L2 exige L1 com blocks_access = true
      const blocking = await prerequisitesService.add(admin, {
        entityType: "LESSON",
        entityId: lesson2Id,
        prerequisiteType: "LESSON",
        prerequisiteId: lesson1Id,
        blocksAccess: true,
      });
      expect(blocking.ok).toBe(true);
      if (!blocking.ok) return;

      // Aluno ainda não concluiu L1 → 403
      const blocked = await lmsService.getCourseWorkspace(student, courseB.courseId, lesson2Id, "pt");
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) {
        expect(blocked.error.code).toBe("PREREQUISITE_NOT_MET");
        expect(blocked.error.httpStatus).toBe(403);
        expect(blocked.error.messageKey).toBe("teaching.errors.prerequisiteNotMet");
      }

      // Concluir L1 libera L2
      const progress = await lmsService.updateLessonProgress(
        student,
        lesson1Id,
        { completed: true, lastPositionSeconds: 120 },
        "pt",
      );
      expect(progress.ok).toBe(true);
      const allowed = await lmsService.getCourseWorkspace(student, courseB.courseId, lesson2Id, "pt");
      expect(allowed.ok).toBe(true);
      if (allowed.ok) expect(allowed.data.activeLesson?.id).toBe(lesson2Id);

      // Advisory (blocks_access = false): L3 exige L2 (não concluído) mas não bloqueia
      const advisory = await prerequisitesService.add(admin, {
        entityType: "LESSON",
        entityId: lesson3Id,
        prerequisiteType: "LESSON",
        prerequisiteId: lesson2Id,
        blocksAccess: false,
      });
      expect(advisory.ok).toBe(true);
      const advisoryAccess = await lmsService.getCourseWorkspace(
        student,
        courseB.courseId,
        lesson3Id,
        "pt",
      );
      expect(advisoryAccess.ok).toBe(true);

      // Avaliação: pré-requisito bloqueante não concluído → 403 no startAssessment
      const question = await assessmentsService.upsertQuestion(admin, {
        questionType: "TRUE_FALSE",
        cefrLevel: "A1",
        difficulty: "MEDIUM",
        promptPt: "Um teste de verdadeiro ou falso.",
        promptIt: null,
        options: [],
        correctAnswer: "TRUE",
        explanationPt: null,
        explanationIt: null,
        isActive: true,
        media: [],
        categoryIds: [],
        tagIds: [],
        disciplineIds: [],
      });
      expect(question.ok).toBe(true);
      if (!question.ok) return;
      createdQuestionIds.push(question.data.id);

      const quiz = await assessmentsService.upsertAssessment(admin, {
        kind: "QUIZ",
        selectionMode: "MANUAL",
        disciplineId: null,
        cefrLevel: null,
        difficulty: null,
        slug: `quiz-gate-${runId}`,
        titlePt: "Quiz de gate",
        titleIt: null,
        descriptionPt: null,
        descriptionIt: null,
        passingScorePct: 70,
        showModelAnswerImmediately: true,
        isFreeArea: true,
        freeAccessGate: "PUBLIC",
        status: "PUBLISHED",
        categoryIds: [],
        tagIds: [],
        disciplineIds: [],
        items: [{ questionId: question.data.id, position: 1, points: 1 }],
        randomRules: [],
      });
      expect(quiz.ok).toBe(true);
      if (!quiz.ok) return;
      createdAssessmentIds.push(quiz.data.id);

      const quizPrereq = await prerequisitesService.add(admin, {
        entityType: "ASSESSMENT",
        entityId: quiz.data.id,
        prerequisiteType: "LESSON",
        prerequisiteId: lesson2Id,
        blocksAccess: true,
      });
      expect(quizPrereq.ok).toBe(true);

      const blockedStart = await assessmentsService.startAssessment(quiz.data.id, student);
      expect(blockedStart.ok).toBe(false);
      if (!blockedStart.ok) {
        expect(blockedStart.error.code).toBe("PREREQUISITE_NOT_MET");
        expect(blockedStart.error.httpStatus).toBe(403);
      }

      // remove o bloqueio e adiciona o mesmo pré-requisito como advisory → inicia
      if (quizPrereq.ok) {
        expect((await prerequisitesService.remove(admin, quizPrereq.data.id)).ok).toBe(true);
      }
      const advisoryQuiz = await prerequisitesService.add(admin, {
        entityType: "ASSESSMENT",
        entityId: quiz.data.id,
        prerequisiteType: "LESSON",
        prerequisiteId: lesson2Id,
        blocksAccess: false,
      });
      expect(advisoryQuiz.ok).toBe(true);
      const started = await assessmentsService.startAssessment(quiz.data.id, student);
      expect(started.ok).toBe(true);
    });

    it("(f) disciplina N-N em aula (AdminService + listLibraryLessons) e em curso (TaxonomyService)", async () => {
      const tag = runId;
      const d1 = await taxonomyService.upsertDiscipline(admin, {
        slug: `disc-nn-a-${tag}`,
        namePt: "Disciplina N-N A",
        nameIt: "Disciplina N-N A",
        position: 1,
        isActive: true,
      });
      const d2 = await taxonomyService.upsertDiscipline(admin, {
        slug: `disc-nn-b-${tag}`,
        namePt: "Disciplina N-N B",
        nameIt: "Disciplina N-N B",
        position: 2,
        isActive: true,
      });
      expect(d1.ok && d2.ok).toBe(true);
      if (!d1.ok || !d2.ok) return;
      createdDisciplineIds.push(d1.data.id, d2.data.id);

      // Curso: N-N via TaxonomyService (COURSE)
      const setCourse = await taxonomyService.setEntityDisciplines(admin, "COURSE", courseA.courseId, [
        d1.data.id,
        d2.data.id,
      ]);
      expect(setCourse.ok).toBe(true);
      const courseDiscs = await taxonomyService.getEntityDisciplines(admin, "COURSE", courseA.courseId);
      expect(courseDiscs.ok).toBe(true);
      if (courseDiscs.ok) {
        expect([...courseDiscs.data].sort()).toEqual([d1.data.id, d2.data.id].sort());
      }

      // Aula: N-N + categorias + tags via upsertLesson da biblioteca
      const cat = await taxonomyService.upsertCategory(admin, {
        slug: `cat-nn-${tag}`,
        namePt: "Categoria N-N",
        nameIt: "Categoria N-N",
        position: 1,
      });
      expect(cat.ok).toBe(true);
      if (!cat.ok) return;
      createdCategoryIds.push(cat.data.id);
      const tg = await taxonomyService.createTag(admin, {
        slug: `tag-nn-${tag}`,
        namePt: "Tag N-N",
        nameIt: "Tag N-N",
      });
      expect(tg.ok).toBe(true);
      if (!tg.ok) return;
      createdTagIds.push(tg.data.id);

      const created = await adminService.upsertLesson(admin, {
        videoProvider: "YOUTUBE",
        videoExternalId: "M7lc1UVf-VE",
        durationSeconds: 600,
        isFreePreview: false,
        titlePt: `Aula N-N ${tag}`,
        titleIt: `Lezione N-N ${tag}`,
        summaryPt: "Resumo da aula N-N",
        summaryIt: "Riassunto della lezione N-N",
        contentNotesPt: "Notas da aula N-N",
        contentNotesIt: "Note della lezione N-N",
        indexInTutor: false,
        categoryIds: [cat.data.id],
        tagIds: [tg.data.id],
        disciplineIds: [d1.data.id],
        moduleId: null,
        position: 1,
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      createdLessonIds.push(created.data);

      const page = await adminService.listLibraryLessons(admin, { q: `Aula N-N ${tag}`, page: 1, pageSize: 10 });
      expect(page.ok).toBe(true);
      if (page.ok) {
        const record = page.data.items.find((l) => l.id === created.data);
        expect(record?.categoryIds).toEqual([cat.data.id]);
        expect(record?.tagIds).toEqual([tg.data.id]);
        expect(record?.disciplineIds).toEqual([d1.data.id]);
      }

      // Atualizar trocando a disciplina N-N (substitui o conjunto)
      const updated = await adminService.updateLibraryLesson(admin, created.data, {
        videoProvider: "YOUTUBE",
        videoExternalId: "M7lc1UVf-VE",
        durationSeconds: 600,
        isFreePreview: false,
        titlePt: `Aula N-N ${tag}`,
        titleIt: `Lezione N-N ${tag}`,
        summaryPt: "Resumo da aula N-N",
        summaryIt: "Riassunto della lezione N-N",
        contentNotesPt: "Notas da aula N-N",
        contentNotesIt: "Note della lezione N-N",
        indexInTutor: false,
        categoryIds: [cat.data.id],
        tagIds: [tg.data.id],
        disciplineIds: [d2.data.id],
      });
      expect(updated.ok).toBe(true);
      const page2 = await adminService.listLibraryLessons(admin, { q: `Aula N-N ${tag}`, page: 1, pageSize: 10 });
      if (page2.ok) {
        const record = page2.data.items.find((l) => l.id === created.data);
        expect(record?.disciplineIds).toEqual([d2.data.id]);
      }

      // Disciplina inexistente → 422 adminStudio.errors.disciplineNotFound
      const invalid = await adminService.updateLibraryLesson(admin, created.data, {
        videoProvider: "YOUTUBE",
        videoExternalId: "M7lc1UVf-VE",
        durationSeconds: 600,
        isFreePreview: false,
        titlePt: `Aula N-N ${tag}`,
        titleIt: `Lezione N-N ${tag}`,
        summaryPt: "Resumo da aula N-N",
        summaryIt: "Riassunto della lezione N-N",
        contentNotesPt: "Notas da aula N-N",
        contentNotesIt: "Note della lezione N-N",
        indexInTutor: false,
        categoryIds: [],
        tagIds: [],
        disciplineIds: [generateUuidV7()],
      });
      expect(invalid.ok).toBe(false);
      if (!invalid.ok) {
        expect(invalid.error.httpStatus).toBe(422);
        expect(invalid.error.messageKey).toBe("adminStudio.errors.disciplineNotFound");
      }
    });
  },
);
