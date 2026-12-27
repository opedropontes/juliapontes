import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AssessmentsService } from "@/application/assessments/assessments.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  assessmentAttempts,
  assessmentItems,
  assessments,
  courses,
  entitlements,
  moduleItems,
  modules,
  products,
  questionBankItems,
  users,
} from "@/infrastructure/db/schema";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — escopo de entitlement e snapshot das avaliações (issue #37)",
  () => {
    const createdUserIds: string[] = [];
    const createdEntitlementIds: string[] = [];
    const createdProductIds: string[] = [];
    const createdAssessmentIds: string[] = [];
    const createdQuestionIds: string[] = [];

    const suffix = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    async function createStudent(label: string, now: Date) {
      const { db } = getDb(databaseUrl!);
      const userId = generateUuidV7(now.getTime());
      const email = `entitlement-int-${label}-${suffix()}@juliapontes.test`;
      await db.insert(users).values({
        id: userId,
        name: `Aluno Entitlement ${label}`,
        email,
        role: "STUDENT",
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(userId);
      const actor = {
        sessionId: generateUuidV7(now.getTime()),
        twoFactorEnabled: false,
        twoFactorVerifiedAt: null,
        user: { id: userId, role: "STUDENT" },
      } as unknown as AuthenticatedActor;
      return { userId, actor };
    }

    async function grantEntitlement(userId: string, productId: string, now: Date) {
      const { db } = getDb(databaseUrl!);
      const entitlementId = generateUuidV7(now.getTime());
      await db.insert(entitlements).values({
        id: entitlementId,
        userId,
        productId,
        sourceType: "MANUAL_GRANT",
        sourceId: generateUuidV7(now.getTime()),
        status: "ACTIVE",
        grantedAt: now,
        expiresAt: null,
      });
      createdEntitlementIds.push(entitlementId);
    }

    async function seedPaidAssessment(now: Date) {
      const { db } = getDb(databaseUrl!);
      const tag = suffix();
      const productId = generateUuidV7(now.getTime());
      const courseId = generateUuidV7(now.getTime() + 1);
      const moduleId = generateUuidV7(now.getTime() + 2);
      const assessmentId = generateUuidV7(now.getTime() + 3);
      const q1Id = generateUuidV7(now.getTime() + 4);
      const q2Id = generateUuidV7(now.getTime() + 5);
      const q3Id = generateUuidV7(now.getTime() + 6);

      await db.insert(products).values({
        id: productId,
        productType: "RECORDED_COURSE",
        priceCents: 19900,
        status: "PUBLISHED",
      });
      createdProductIds.push(productId);

      await db.insert(courses).values({ id: courseId, productId });
      await db.insert(modules).values({
        id: moduleId,
        courseId,
        position: 1,
        titlePt: `Módulo entitlement ${tag}`,
        titleIt: `Modulo entitlement ${tag}`,
      });

      await db.insert(questionBankItems).values([
        {
          id: q1Id,
          questionType: "MULTIPLE_CHOICE",
          cefrLevel: "A1",
          difficulty: "MEDIUM",
          promptPt: "Qual é a tradução de 'scuola'?",
          optionsJson: [
            { key: "A", labelPt: "Escola" },
            { key: "B", labelPt: "Casa" },
          ],
          correctAnswer: "A",
          explanationPt: "scuola = escola.",
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: q2Id,
          questionType: "MULTIPLE_CHOICE",
          cefrLevel: "A1",
          difficulty: "MEDIUM",
          promptPt: "Pergunta secreta fora da avaliação.",
          optionsJson: [
            { key: "A", labelPt: "Opção A" },
            { key: "B", labelPt: "Opção B" },
          ],
          correctAnswer: "B",
          explanationPt: "Gabarito secreto de Q2.",
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: q3Id,
          questionType: "MULTIPLE_CHOICE",
          cefrLevel: "A1",
          difficulty: "MEDIUM",
          promptPt: "Pergunta inativa no item da avaliação.",
          optionsJson: [
            { key: "A", labelPt: "Opção A" },
            { key: "B", labelPt: "Opção B" },
          ],
          correctAnswer: "B",
          explanationPt: "Gabarito de Q3 inativa.",
          isActive: false,
          createdAt: now,
          updatedAt: now,
        },
      ]);
      createdQuestionIds.push(q1Id, q2Id, q3Id);

      await db.insert(assessments).values({
        id: assessmentId,
        kind: "EXERCISE_LIST",
        selectionMode: "MANUAL",
        slug: `entitlement-${tag}`,
        titlePt: `Avaliação de produto pago ${tag}`,
        passingScorePct: 70,
        showModelAnswerImmediately: true,
        isFreeArea: false,
        freeAccessGate: "PUBLIC",
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
      });
      createdAssessmentIds.push(assessmentId);

      await db.insert(assessmentItems).values([
        {
          id: generateUuidV7(now.getTime() + 7),
          assessmentId,
          questionId: q1Id,
          position: 1,
          points: 1,
        },
        {
          id: generateUuidV7(now.getTime() + 8),
          assessmentId,
          questionId: q3Id,
          position: 2,
          points: 1,
        },
      ]);

      await db.insert(moduleItems).values({
        id: generateUuidV7(now.getTime() + 9),
        moduleId,
        position: 1,
        itemType: "EXERCISE_LIST",
        assessmentId,
      });

      return { productId, courseId, assessmentId, q1Id, q2Id, q3Id };
    }

    async function seedFreeAssessment(now: Date) {
      const { db } = getDb(databaseUrl!);
      const tag = suffix();
      const assessmentId = generateUuidV7(now.getTime());
      const q1Id = generateUuidV7(now.getTime() + 1);
      const q2Id = generateUuidV7(now.getTime() + 2);

      await db.insert(questionBankItems).values([
        {
          id: q1Id,
          questionType: "MULTIPLE_CHOICE",
          cefrLevel: "A1",
          difficulty: "MEDIUM",
          promptPt: "Pergunta pública da avaliação gratuita.",
          optionsJson: [
            { key: "A", labelPt: "Opção A" },
            { key: "B", labelPt: "Opção B" },
          ],
          correctAnswer: "A",
          explanationPt: "Explicação de Q1.",
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: q2Id,
          questionType: "MULTIPLE_CHOICE",
          cefrLevel: "A1",
          difficulty: "MEDIUM",
          promptPt: "Pergunta secreta fora da avaliação gratuita.",
          optionsJson: [
            { key: "A", labelPt: "Opção A" },
            { key: "B", labelPt: "Opção B" },
          ],
          correctAnswer: "B",
          explanationPt: "Gabarito secreto de Q2.",
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
      ]);
      createdQuestionIds.push(q1Id, q2Id);

      await db.insert(assessments).values({
        id: assessmentId,
        kind: "EXERCISE_LIST",
        selectionMode: "MANUAL",
        slug: `free-entitlement-${tag}`,
        titlePt: `Avaliação gratuita ${tag}`,
        passingScorePct: 70,
        showModelAnswerImmediately: true,
        isFreeArea: true,
        freeAccessGate: "PUBLIC",
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
      });
      createdAssessmentIds.push(assessmentId);

      await db.insert(assessmentItems).values({
        id: generateUuidV7(now.getTime() + 3),
        assessmentId,
        questionId: q1Id,
        position: 1,
        points: 1,
      });

      return { assessmentId, q1Id, q2Id };
    }

    afterAll(async () => {
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        if (createdEntitlementIds.length > 0) {
          await db.delete(entitlements).where(inArray(entitlements.id, createdEntitlementIds));
        }
        if (createdAssessmentIds.length > 0) {
          await db.delete(assessments).where(inArray(assessments.id, createdAssessmentIds));
        }
        if (createdProductIds.length > 0) {
          await db.delete(products).where(inArray(products.id, createdProductIds));
        }
        if (createdQuestionIds.length > 0) {
          await db.delete(questionBankItems).where(inArray(questionBankItems.id, createdQuestionIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
      }
      await closeDb();
    });

    it("aluno sem entitlement não inicia nem submete avaliação de produto pago", async () => {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const seed = await seedPaidAssessment(now);
      const { userId, actor } = await createStudent("sem-entitlement", now);
      const service = new AssessmentsService(new PgAssessmentsRepository(databaseUrl!), {
        now: () => now,
      });

      // 1) Não inicia: courseId do cliente não basta sem entitlement ativo.
      const startRes = await service.startAssessment(seed.assessmentId, actor, {
        courseId: seed.courseId,
      });
      expect(startRes.ok).toBe(false);
      if (!startRes.ok) {
        expect(startRes.error.code).toBe("FORBIDDEN");
        expect(startRes.error.httpStatus).toBe(403);
      }
      const attemptsAfterStart = await db
        .select()
        .from(assessmentAttempts)
        .where(
          and(
            eq(assessmentAttempts.userId, userId),
            eq(assessmentAttempts.assessmentId, seed.assessmentId),
          ),
        );
      expect(attemptsAfterStart).toHaveLength(0);

      // 2) Não submete sem attemptId (mesmo mandando courseId + questionIds no body).
      const directSubmit = await service.submitAssessment(seed.assessmentId, actor, {
        courseId: seed.courseId,
        questionIds: [seed.q1Id, seed.q2Id],
        answers: { [seed.q1Id]: "A", [seed.q2Id]: "B" },
      });
      expect(directSubmit.ok).toBe(false);
      if (!directSubmit.ok) {
        expect(directSubmit.error.code).toBe("FORBIDDEN");
        expect(directSubmit.error.httpStatus).toBe(403);
      }

      // 3) Não submete tentativa ENROLLED pré-existente (ex.: entitlement revogado depois de iniciar).
      const attemptId = generateUuidV7(now.getTime() + 100);
      await db.insert(assessmentAttempts).values({
        id: attemptId,
        assessmentId: seed.assessmentId,
        courseId: seed.courseId,
        userId,
        contextMode: "ENROLLED",
        questionSnapshotJson: [{ id: seed.q1Id }],
        answersJson: {},
        startedAt: now,
      });
      const attemptSubmit = await service.submitAssessment(seed.assessmentId, actor, {
        attemptId,
        answers: { [seed.q1Id]: "A" },
      });
      expect(attemptSubmit.ok).toBe(false);
      if (!attemptSubmit.ok) {
        expect(attemptSubmit.error.code).toBe("FORBIDDEN");
        expect(attemptSubmit.error.httpStatus).toBe(403);
      }
      const [attemptAfter] = await db
        .select()
        .from(assessmentAttempts)
        .where(eq(assessmentAttempts.id, attemptId));
      expect(attemptAfter?.submittedAt).toBeNull();
      expect(attemptAfter?.answersJson).toEqual({});
    });

    it("aluno com entitlement ativo inicia e submete a avaliação de produto pago", async () => {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const seed = await seedPaidAssessment(now);
      const { userId, actor } = await createStudent("com-entitlement", now);
      await grantEntitlement(userId, seed.productId, now);
      const service = new AssessmentsService(new PgAssessmentsRepository(databaseUrl!), {
        now: () => now,
      });

      const startRes = await service.startAssessment(seed.assessmentId, actor, {
        courseId: seed.courseId,
      });
      expect(startRes.ok).toBe(true);
      if (!startRes.ok) return;
      expect(startRes.data.contextMode).toBe("ENROLLED");
      expect(startRes.data.attemptId).not.toBeNull();
      // Q3 está inativa na avaliação: não entra no runner nem no snapshot.
      expect(startRes.data.questions.map((q) => q.id)).toEqual([seed.q1Id]);

      const submitRes = await service.submitAssessment(seed.assessmentId, actor, {
        attemptId: startRes.data.attemptId,
        questionIds: [seed.q1Id],
        answers: { [seed.q1Id]: "A" },
      });
      expect(submitRes.ok).toBe(true);
      if (submitRes.ok) {
        expect(submitRes.data.objectiveScorePct).toBe(100);
        expect(submitRes.data.passed).toBe(true);
        expect(submitRes.data.essayMode).toBe("TEACHER_QUEUE");
      }

      const [attempt] = await db
        .select()
        .from(assessmentAttempts)
        .where(eq(assessmentAttempts.id, startRes.data.attemptId!));
      expect(attempt?.submittedAt).toEqual(now);
      expect(attempt?.objectiveScorePct).toBe(100);
    });

    it("rejeita questionIds fora do snapshot da tentativa e não conclui a tentativa", async () => {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const seed = await seedPaidAssessment(now);
      const { userId, actor } = await createStudent("snapshot", now);
      await grantEntitlement(userId, seed.productId, now);
      const service = new AssessmentsService(new PgAssessmentsRepository(databaseUrl!), {
        now: () => now,
      });

      const startRes = await service.startAssessment(seed.assessmentId, actor, {
        courseId: seed.courseId,
      });
      expect(startRes.ok).toBe(true);
      if (!startRes.ok || !startRes.data.attemptId) return;
      const attemptId = startRes.data.attemptId;

      const outOfSnapshot = await service.submitAssessment(seed.assessmentId, actor, {
        attemptId,
        questionIds: [seed.q1Id, seed.q2Id],
        answers: { [seed.q1Id]: "A", [seed.q2Id]: "B" },
      });
      expect(outOfSnapshot.ok).toBe(false);
      if (!outOfSnapshot.ok) {
        expect(outOfSnapshot.error.code).toBe("VALIDATION_ERROR");
        expect(outOfSnapshot.error.httpStatus).toBe(400);
      }

      const [attemptAfterReject] = await db
        .select()
        .from(assessmentAttempts)
        .where(eq(assessmentAttempts.id, attemptId));
      expect(attemptAfterReject?.submittedAt).toBeNull();
      expect(attemptAfterReject?.answersJson).toEqual({});

      // Subconjunto do snapshot é aceito e corrigido pelo snapshot.
      const accepted = await service.submitAssessment(seed.assessmentId, actor, {
        attemptId,
        questionIds: [seed.q1Id],
        answers: { [seed.q1Id]: "A" },
      });
      expect(accepted.ok).toBe(true);
      if (accepted.ok) {
        expect(accepted.data.results.map((r) => r.questionId)).toEqual([seed.q1Id]);
        expect(accepted.data.objectiveScorePct).toBe(100);
      }
    });

    it("sem attemptId ignora questionIds do body e corrige só assessment.items", async () => {
      const now = new Date();
      const seed = await seedFreeAssessment(now);
      const service = new AssessmentsService(new PgAssessmentsRepository(databaseUrl!), {
        now: () => now,
      });

      const res = await service.submitAssessment(seed.assessmentId, null, {
        questionIds: [seed.q1Id, seed.q2Id],
        answers: { [seed.q1Id]: "A", [seed.q2Id]: "B" },
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.results.map((r) => r.questionId)).toEqual([seed.q1Id]);
        expect(res.data.results.some((r) => r.questionId === seed.q2Id)).toBe(false);
        expect(res.data.objectiveScorePct).toBe(100);
      }
    });
  },
);
