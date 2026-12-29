import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AssessmentsService } from "@/application/assessments/assessments.service";
import { TaxonomyService } from "@/application/taxonomy/taxonomy.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  assessmentAttempts,
  assessmentEssayAnswers,
  assessments,
  auditLogs,
  categories,
  disciplines,
  entityCategories,
  entityTags,
  lessons,
  modules,
  products,
  questionBankItems,
  supportMaterials,
  tags,
  users,
} from "@/infrastructure/db/schema";
import { SEED_LMS_IDS, seedInitialLms } from "@/infrastructure/db/seed-lms";
import { seedInitialCatalog } from "@/infrastructure/db/seed-catalog";
import {
  attachModuleItem,
  removeModuleItem,
  reorderModuleItem,
  updateCourseProductTaxonomyAndFree,
} from "@/infrastructure/lms/module-items.repository";
import { PgTaxonomyRepository } from "@/infrastructure/taxonomy/pg-taxonomy.repository";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — audit_logs em taxonomy, assessments e module-items (issue #36)",
  () => {
    const createdUserIds: string[] = [];
    const createdDisciplineIds: string[] = [];
    const createdCategoryIds: string[] = [];
    const createdTagIds: string[] = [];
    const createdMaterialIds: string[] = [];
    const createdQuestionIds: string[] = [];
    const createdAssessmentIds: string[] = [];
    const createdAttemptIds: string[] = [];
    const createdModuleIds: string[] = [];
    const createdLessonIds: string[] = [];
    const createdProductIds: string[] = [];

    let admin: AuthenticatedActor;

    function suffix(): string {
      return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    }

    async function createActor(
      name: string,
      role: "ADMIN",
      twoFactorVerified: boolean,
    ): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7(now.getTime());
      const email = `audit-int-${name}-${suffix()}@juliapontes.test`;
      await db.insert(users).values({
        id,
        name: `Usuario Audit ${name}`,
        email,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(id);

      return {
        sessionId: generateUuidV7(now.getTime()),
        twoFactorEnabled: twoFactorVerified,
        twoFactorVerifiedAt: twoFactorVerified ? now : null,
        user: {
          id,
          name: `Usuario Audit ${name}`,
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

    async function expectAudit(expected: {
      readonly actorUserId: string;
      readonly action: string;
      readonly resourceType: string;
      readonly resourceId: string | null;
      readonly metadataSafe: Readonly<Record<string, unknown>>;
    }): Promise<void> {
      const { db } = getDb(databaseUrl!);
      const rows = await db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.actorUserId, expected.actorUserId),
            eq(auditLogs.action, expected.action),
          ),
        );
      const match = rows.find(
        (row) =>
          row.resourceId === expected.resourceId && row.resourceType === expected.resourceType,
      );
      expect(match, `audit_logs ausente: ${expected.action} → ${expected.resourceId}`).toBeDefined();
      expect(match?.actorUserId).toBe(expected.actorUserId);
      expect(match?.action).toBe(expected.action);
      expect(match?.resourceType).toBe(expected.resourceType);
      expect(match?.resourceId).toBe(expected.resourceId);
      expect(match?.metadataSafe).toEqual(expected.metadataSafe);
    }

    beforeAll(async () => {
      if (!databaseUrl) return;
      await seedInitialCatalog(databaseUrl);
      await seedInitialLms(databaseUrl);
      admin = await createActor("admin", "ADMIN", true);
    });

    afterAll(async () => {
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        if (createdUserIds.length > 0) {
          await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
        }
        if (createdModuleIds.length > 0) {
          // `lessons.module_id` passou a `ON DELETE SET NULL` (0020/ADR-0013): apaga as aulas do teste
          // explicitamente; os `module_items` continuam cascateando pelo módulo.
          await db.delete(modules).where(inArray(modules.id, createdModuleIds));
        }
        if (createdLessonIds.length > 0) {
          await db.delete(lessons).where(inArray(lessons.id, createdLessonIds));
        }
        if (createdAttemptIds.length > 0) {
          await db
            .delete(assessmentAttempts)
            .where(inArray(assessmentAttempts.id, createdAttemptIds));
        }
        if (createdAssessmentIds.length > 0) {
          await db.delete(assessments).where(inArray(assessments.id, createdAssessmentIds));
        }
        if (createdQuestionIds.length > 0) {
          await db
            .delete(questionBankItems)
            .where(inArray(questionBankItems.id, createdQuestionIds));
        }
        if (createdMaterialIds.length > 0) {
          await db
            .delete(entityCategories)
            .where(
              and(
                eq(entityCategories.entityType, "SUPPORT_MATERIAL"),
                inArray(entityCategories.entityId, createdMaterialIds),
              ),
            );
          await db
            .delete(entityTags)
            .where(
              and(
                eq(entityTags.entityType, "SUPPORT_MATERIAL"),
                inArray(entityTags.entityId, createdMaterialIds),
              ),
            );
          await db
            .delete(supportMaterials)
            .where(inArray(supportMaterials.id, createdMaterialIds));
        }
        if (createdProductIds.length > 0) {
          await db
            .delete(entityCategories)
            .where(
              and(
                eq(entityCategories.entityType, "PRODUCT"),
                inArray(entityCategories.entityId, createdProductIds),
              ),
            );
          await db
            .delete(entityTags)
            .where(
              and(eq(entityTags.entityType, "PRODUCT"), inArray(entityTags.entityId, createdProductIds)),
            );
          await db.delete(products).where(inArray(products.id, createdProductIds));
        }
        if (createdCategoryIds.length > 0) {
          await db.delete(categories).where(inArray(categories.id, createdCategoryIds));
        }
        if (createdTagIds.length > 0) {
          await db.delete(tags).where(inArray(tags.id, createdTagIds));
        }
        if (createdDisciplineIds.length > 0) {
          await db.delete(disciplines).where(inArray(disciplines.id, createdDisciplineIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
      }
      await closeDb();
    });

    it("taxonomy: disciplinas, categorias, tags, materiais e vínculos gravam audit_logs", async () => {
      const service = new TaxonomyService(new PgTaxonomyRepository(databaseUrl!), {
        now: () => new Date(),
      });
      const tag = suffix();

      // Disciplina: criar → atualizar → excluir → restaurar
      const discSlug = `disc-audit-${tag}`;
      const discRes = await service.upsertDiscipline(admin, {
        slug: discSlug,
        namePt: `Disciplina Auditoria ${tag}`,
        nameIt: `Disciplina Auditoria ${tag}`,
        position: 5,
        isActive: true,
      });
      expect(discRes.ok).toBe(true);
      if (!discRes.ok) return;
      createdDisciplineIds.push(discRes.data.id);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_DISCIPLINE_CREATED",
        resourceType: "discipline",
        resourceId: discRes.data.id,
        metadataSafe: { slug: discSlug, isActive: true },
      });

      const discUpd = await service.upsertDiscipline(admin, {
        id: discRes.data.id,
        slug: discSlug,
        namePt: `Disciplina Auditoria ${tag} (revista)`,
        nameIt: `Disciplina Auditoria ${tag} (revisada)`,
        position: 6,
        isActive: true,
      });
      expect(discUpd.ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_DISCIPLINE_UPDATED",
        resourceType: "discipline",
        resourceId: discRes.data.id,
        metadataSafe: { slug: discSlug, isActive: true },
      });

      expect((await service.deleteDiscipline(admin, discRes.data.id)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_DISCIPLINE_DELETED",
        resourceType: "discipline",
        resourceId: discRes.data.id,
        metadataSafe: {},
      });

      expect((await service.restoreDiscipline(admin, discRes.data.id)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_DISCIPLINE_RESTORED",
        resourceType: "discipline",
        resourceId: discRes.data.id,
        metadataSafe: {},
      });

      // Categoria: criar → excluir → restaurar
      const catSlug = `cat-audit-${tag}`;
      const catRes = await service.upsertCategory(admin, {
        disciplineId: discRes.data.id,
        slug: catSlug,
        namePt: `Categoria Auditoria ${tag}`,
        nameIt: `Categoria Auditoria ${tag}`,
        position: 1,
      });
      expect(catRes.ok).toBe(true);
      if (!catRes.ok) return;
      createdCategoryIds.push(catRes.data.id);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_CATEGORY_CREATED",
        resourceType: "category",
        resourceId: catRes.data.id,
        metadataSafe: { slug: catSlug, disciplineId: discRes.data.id, parentId: null },
      });

      expect((await service.deleteCategory(admin, catRes.data.id)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_CATEGORY_DELETED",
        resourceType: "category",
        resourceId: catRes.data.id,
        metadataSafe: {},
      });

      expect((await service.restoreCategory(admin, catRes.data.id)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_CATEGORY_RESTORED",
        resourceType: "category",
        resourceId: catRes.data.id,
        metadataSafe: {},
      });

      // Tag: criar → atualizar → excluir → restaurar
      const tagSlug = `tag-audit-${tag}`;
      const tagRes = await service.createTag(admin, {
        slug: tagSlug,
        namePt: `Tag Auditoria ${tag}`,
        nameIt: `Tag Auditoria ${tag}`,
      });
      expect(tagRes.ok).toBe(true);
      if (!tagRes.ok) return;
      createdTagIds.push(tagRes.data.id);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_TAG_CREATED",
        resourceType: "tag",
        resourceId: tagRes.data.id,
        metadataSafe: { slug: tagSlug },
      });

      const tagSlug2 = `tag-audit-${tag}-v2`;
      const tagUpd = await service.updateTag(admin, tagRes.data.id, {
        slug: tagSlug2,
        namePt: `Tag Auditoria ${tag} v2`,
        nameIt: `Tag Auditoria ${tag} v2`,
      });
      expect(tagUpd.ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_TAG_UPDATED",
        resourceType: "tag",
        resourceId: tagRes.data.id,
        metadataSafe: { slug: tagSlug2 },
      });

      expect((await service.deleteTag(admin, tagRes.data.id)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_TAG_DELETED",
        resourceType: "tag",
        resourceId: tagRes.data.id,
        metadataSafe: {},
      });

      expect((await service.restoreTag(admin, tagRes.data.id)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_TAG_RESTORED",
        resourceType: "tag",
        resourceId: tagRes.data.id,
        metadataSafe: {},
      });

      // Material de apoio: criar → atualizar → vínculos → excluir → restaurar
      const matInput = {
        legacyDiscipline: "ITALIAN" as const,
        cefrLevel: "A1" as const,
        levelLabel: "A1",
        resourceType: "PDF_GUIDE" as const,
        isFreeArea: true,
        freeAccessGate: "PUBLIC" as const,
        status: "PUBLISHED" as const,
        disciplineId: discRes.data.id,
        categoryIds: [catRes.data.id],
        tagIds: [tagRes.data.id],
        disciplineIds: [discRes.data.id],
        pt: {
          slug: `mat-audit-pt-${tag}`,
          title: `Material Auditoria ${tag}`,
          summary: "Resumo do material de auditoria.",
        },
      };
      const matRes = await service.upsertSupportMaterial(admin, matInput);
      expect(matRes.ok).toBe(true);
      if (!matRes.ok) return;
      createdMaterialIds.push(matRes.data.id);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "SUPPORT_MATERIAL_CREATED",
        resourceType: "support_material",
        resourceId: matRes.data.id,
        metadataSafe: { status: "PUBLISHED", isFreeArea: true, resourceType: "PDF_GUIDE" },
      });

      const matUpd = await service.upsertSupportMaterial(admin, {
        ...matInput,
        id: matRes.data.id,
        levelLabel: "A1–A2",
      });
      expect(matUpd.ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "SUPPORT_MATERIAL_UPDATED",
        resourceType: "support_material",
        resourceId: matRes.data.id,
        metadataSafe: { status: "PUBLISHED", isFreeArea: true, resourceType: "PDF_GUIDE" },
      });

      const linksRes = await service.setEntityTaxonomy(
        admin,
        "SUPPORT_MATERIAL",
        matRes.data.id,
        [catRes.data.id],
        [tagRes.data.id],
      );
      expect(linksRes.ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "TAXONOMY_LINKS_UPDATED",
        resourceType: "entity_taxonomy",
        resourceId: matRes.data.id,
        metadataSafe: { entityType: "SUPPORT_MATERIAL", categoryCount: 1, tagCount: 1 },
      });

      expect((await service.deleteSupportMaterial(admin, matRes.data.id)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "SUPPORT_MATERIAL_DELETED",
        resourceType: "support_material",
        resourceId: matRes.data.id,
        metadataSafe: {},
      });

      expect((await service.restoreSupportMaterial(admin, matRes.data.id)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "SUPPORT_MATERIAL_RESTORED",
        resourceType: "support_material",
        resourceId: matRes.data.id,
        metadataSafe: {},
      });
    });

    it("assessments: banco de perguntas, avaliações e correção de dissertativa gravam audit_logs", async () => {
      const { db } = getDb(databaseUrl!);
      const service = new AssessmentsService(new PgAssessmentsRepository(databaseUrl!), {
        now: () => new Date(),
      });
      const tag = suffix();

      // Pergunta: criar → atualizar → excluir → restaurar
      const questionInput = {
        questionType: "ESSAY" as const,
        cefrLevel: "A1" as const,
        difficulty: "MEDIUM" as const,
        promptPt: `Disserte sobre Dante (${tag}).`,
        promptIt: null,
        options: [],
        correctAnswer: null,
        explanationPt: null,
        explanationIt: null,
        isActive: true,
        media: [],
        categoryIds: [],
        tagIds: [],
        disciplineIds: [],
      };
      const qRes = await service.upsertQuestion(admin, questionInput);
      expect(qRes.ok).toBe(true);
      if (!qRes.ok) return;
      const questionId = qRes.data.id;
      createdQuestionIds.push(questionId);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "QUESTION_BANK_ITEM_CREATED",
        resourceType: "question_bank_item",
        resourceId: questionId,
        metadataSafe: { questionType: "ESSAY", isActive: true },
      });

      const qUpd = await service.upsertQuestion(admin, {
        ...questionInput,
        id: questionId,
        promptPt: `Disserte sobre Dante e Virgílio (${tag}).`,
      });
      expect(qUpd.ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "QUESTION_BANK_ITEM_UPDATED",
        resourceType: "question_bank_item",
        resourceId: questionId,
        metadataSafe: { questionType: "ESSAY", isActive: true },
      });

      expect((await service.deleteQuestion(admin, questionId)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "QUESTION_BANK_ITEM_DELETED",
        resourceType: "question_bank_item",
        resourceId: questionId,
        metadataSafe: {},
      });

      expect((await service.restoreQuestion(admin, questionId)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "QUESTION_BANK_ITEM_RESTORED",
        resourceType: "question_bank_item",
        resourceId: questionId,
        metadataSafe: {},
      });

      // Avaliação: criar → excluir → restaurar
      const assessmentInput = {
        kind: "EXERCISE_LIST" as const,
        selectionMode: "MANUAL" as const,
        cefrLevel: "A1" as const,
        difficulty: "MEDIUM" as const,
        titlePt: `Lista de auditoria ${tag}`,
        titleIt: null,
        descriptionPt: null,
        descriptionIt: null,
        passingScorePct: 70,
        showModelAnswerImmediately: true,
        isFreeArea: false,
        freeAccessGate: "PUBLIC" as const,
        status: "DRAFT" as const,
        categoryIds: [],
        tagIds: [],
        disciplineIds: [],
        items: [{ questionId, position: 1, points: 1 }],
        randomRules: [],
      };
      const aRes = await service.upsertAssessment(admin, assessmentInput);
      expect(aRes.ok).toBe(true);
      if (!aRes.ok) return;
      const assessmentId = aRes.data.id;
      createdAssessmentIds.push(assessmentId);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "ASSESSMENT_CREATED",
        resourceType: "assessment",
        resourceId: assessmentId,
        metadataSafe: { kind: "EXERCISE_LIST", status: "DRAFT" },
      });

      expect((await service.deleteAssessment(admin, assessmentId)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "ASSESSMENT_DELETED",
        resourceType: "assessment",
        resourceId: assessmentId,
        metadataSafe: {},
      });

      expect((await service.restoreAssessment(admin, assessmentId)).ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "ASSESSMENT_RESTORED",
        resourceType: "assessment",
        resourceId: assessmentId,
        metadataSafe: {},
      });

      // Correção de dissertativa
      const now = new Date();
      const attemptId = generateUuidV7(now.getTime());
      const answerId = generateUuidV7(now.getTime() + 1);
      await db.insert(assessmentAttempts).values({
        id: attemptId,
        assessmentId,
        courseId: null,
        userId: admin.user.id,
        contextMode: "ENROLLED",
        questionSnapshotJson: [{ id: questionId }],
        answersJson: {},
        startedAt: now,
      });
      createdAttemptIds.push(attemptId);
      await db.insert(assessmentEssayAnswers).values({
        id: answerId,
        attemptId,
        questionId,
        userId: admin.user.id,
        answerText: "Dissertação de auditoria sobre a obra de Dante.",
        status: "PENDING_REVIEW",
        createdAt: now,
      });

      const gradeRes = await service.gradeEssayAnswer(admin, answerId, {
        grade: "9,0",
        teacherFeedbackText: "Boa dissertação.",
      });
      expect(gradeRes.ok).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "ASSESSMENT_ESSAY_GRADED",
        resourceType: "assessment_essay_answer",
        resourceId: answerId,
        metadataSafe: { hasGrade: true },
      });

      const [graded] = await db
        .select()
        .from(assessmentEssayAnswers)
        .where(eq(assessmentEssayAnswers.id, answerId));
      expect(graded?.status).toBe("GRADED");
      expect(graded?.gradedByUserId).toBe(admin.user.id);
    });

    it("module-items: attach, reorder, remove e taxonomia do curso gravam audit_logs", async () => {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const tag = suffix();

      const moduleId = generateUuidV7(now.getTime());
      await db.insert(modules).values({
        id: moduleId,
        courseId: SEED_LMS_IDS.COURSE_ITALIAN,
        position: 999,
        titlePt: `Módulo auditoria ${tag}`,
        titleIt: `Modulo audit ${tag}`,
      });
      createdModuleIds.push(moduleId);

      const lessonA = generateUuidV7(now.getTime() + 1);
      const lessonB = generateUuidV7(now.getTime() + 2);
      createdLessonIds.push(lessonA, lessonB);
      await db.insert(lessons).values([
        { id: lessonA, moduleId, position: 1, durationSeconds: 60 },
        { id: lessonB, moduleId, position: 2, durationSeconds: 60 },
      ]);

      const itemA = await attachModuleItem(databaseUrl!, {
        moduleId,
        itemType: "LESSON",
        lessonId: lessonA,
        actorUserId: admin.user.id,
      });
      expect(itemA.position).toBe(1);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "MODULE_ITEM_ATTACHED",
        resourceType: "module_item",
        resourceId: itemA.id,
        metadataSafe: { moduleId, itemType: "LESSON", position: 1 },
      });

      const itemB = await attachModuleItem(databaseUrl!, {
        moduleId,
        itemType: "LESSON",
        lessonId: lessonB,
        actorUserId: admin.user.id,
      });
      expect(itemB.position).toBe(2);

      const reordered = await reorderModuleItem(databaseUrl!, {
        moduleId,
        itemId: itemB.id,
        direction: "UP",
        actorUserId: admin.user.id,
      });
      expect(reordered).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "MODULE_ITEM_REORDERED",
        resourceType: "module_item",
        resourceId: itemB.id,
        metadataSafe: { moduleId, direction: "UP", position: 1 },
      });

      const removed = await removeModuleItem(databaseUrl!, itemA.id, admin.user.id);
      expect(removed).toBe(true);
      await expectAudit({
        actorUserId: admin.user.id,
        action: "MODULE_ITEM_REMOVED",
        resourceType: "module_item",
        resourceId: itemA.id,
        metadataSafe: { moduleId, itemType: "LESSON" },
      });

      // Taxonomia + área gratuita do produto do curso
      const productId = generateUuidV7(now.getTime() + 3);
      await db.insert(products).values({ id: productId, productType: "DIGITAL_MATERIAL", priceCents: 0 });
      createdProductIds.push(productId);

      const metaDisciplineId = generateUuidV7(now.getTime() + 4);
      await db.insert(disciplines).values({
        id: metaDisciplineId,
        slug: `meta-disc-audit-${tag}`,
        namePt: "Meta disciplina",
        nameIt: "Meta disciplina",
        position: 0,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });
      createdDisciplineIds.push(metaDisciplineId);

      const metaCategoryId = generateUuidV7(now.getTime() + 5);
      await db.insert(categories).values({
        id: metaCategoryId,
        slug: `meta-cat-audit-${tag}`,
        namePt: "Meta categoria",
        nameIt: "Meta categoria",
        position: 0,
        createdAt: now,
        updatedAt: now,
      });
      createdCategoryIds.push(metaCategoryId);

      const metaTagId = generateUuidV7(now.getTime() + 6);
      await db.insert(tags).values({
        id: metaTagId,
        slug: `meta-tag-audit-${tag}`,
        namePt: "Meta tag",
        nameIt: "Meta tag",
        createdAt: now,
      });
      createdTagIds.push(metaTagId);

      await updateCourseProductTaxonomyAndFree(databaseUrl!, {
        productId,
        disciplineId: metaDisciplineId,
        isFreeArea: true,
        freeAccessGate: "FREE_ACCOUNT",
        categoryIds: [metaCategoryId],
        tagIds: [metaTagId],
        actorUserId: admin.user.id,
      });
      await expectAudit({
        actorUserId: admin.user.id,
        action: "PRODUCT_TAXONOMY_UPDATED",
        resourceType: "product",
        resourceId: productId,
        metadataSafe: {
          disciplineId: metaDisciplineId,
          isFreeArea: true,
          freeAccessGate: "FREE_ACCOUNT",
          categoryCount: 1,
          tagCount: 1,
        },
      });
    });

    it("atomicidade: falha ao gravar audit_logs reverte a mutação de taxonomia", async () => {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const ghostUserId = generateUuidV7(now.getTime());
      const ghostAdmin: AuthenticatedActor = {
        sessionId: generateUuidV7(now.getTime()),
        twoFactorEnabled: true,
        twoFactorVerifiedAt: now,
        user: {
          id: ghostUserId,
          name: "Admin Fantasma",
          email: `ghost-${suffix()}@juliapontes.test`,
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
      const service = new TaxonomyService(new PgTaxonomyRepository(databaseUrl!), {
        now: () => now,
      });
      const slug = `fantasma-audit-${suffix()}`;

      // `ghostUserId` não existe em `users` → INSERT em audit_logs viola a FK
      // `audit_logs.actor_user_id` e a transação inteira deve reverter.
      await expect(
        service.upsertDiscipline(ghostAdmin, {
          slug,
          namePt: "Disciplina Fantasma",
          nameIt: "Disciplina Fantasma",
          position: 0,
          isActive: true,
        }),
      ).rejects.toThrow();

      const rows = await db.select().from(disciplines).where(eq(disciplines.slug, slug));
      expect(rows).toHaveLength(0);
    });
  },
);
