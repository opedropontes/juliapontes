import { describe, expect, it, vi } from "vitest";
import { AssessmentsService } from "@/application/assessments/assessments.service";
import type { AssessmentRecord, QuestionBankItemRecord } from "@/domain/assessments/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";

const NOW = new Date("2026-12-27T12:00:00.000Z");
const ASSESSMENT_ID = "01950900-0000-7000-8000-000000000110";
const COURSE_ID = "01950900-0000-7000-8000-000000000120";
const PRODUCT_ID = "01950900-0000-7000-8000-000000000130";
const OTHER_PRODUCT_ID = "01950900-0000-7000-8000-000000000131";
const USER_ID = "01950900-0000-7000-8000-000000000140";
const OTHER_USER_ID = "01950900-0000-7000-8000-000000000141";
const ATTEMPT_ID = "01950900-0000-7000-8000-000000000150";
const Q1 = "01950900-0000-7000-8000-000000000201";
const Q2 = "01950900-0000-7000-8000-000000000202";
const Q3 = "01950900-0000-7000-8000-000000000203";

const ACTOR = {
  sessionId: "01950900-0000-7000-8000-000000000160",
  twoFactorEnabled: false,
  twoFactorVerifiedAt: null,
  user: { id: USER_ID, role: "STUDENT" },
} as unknown as AuthenticatedActor;

function makeQuestion(
  partial: Partial<QuestionBankItemRecord> & { readonly id: string },
): QuestionBankItemRecord {
  return {
    disciplineId: null,
    questionType: "MULTIPLE_CHOICE",
    cefrLevel: "A1",
    difficulty: "MEDIUM",
    promptPt: `Pergunta ${partial.id}`,
    promptIt: null,
    options: [
      { key: "A", labelPt: "Opção A" },
      { key: "B", labelPt: "Opção B" },
    ],
    correctAnswer: "A",
    explanationPt: `Explicação ${partial.id}`,
    explanationIt: null,
    isActive: true,
    media: [],
    categoryIds: [],
    tagIds: [],
    disciplineIds: [],
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...partial,
  };
}

const BANK = [
  makeQuestion({ id: Q1, correctAnswer: "A", explanationPt: "Explicação pública de Q1." }),
  makeQuestion({ id: Q2, correctAnswer: "SEGREDO-Q2", explanationPt: "Gabarito secreto de Q2." }),
  makeQuestion({ id: Q3, correctAnswer: "B", isActive: false, explanationPt: "Gabarito de Q3 inativa." }),
];
const Q_BY_ID = new Map(BANK.map((q) => [q.id, q]));

function makeAssessment(overrides: Partial<AssessmentRecord> = {}): AssessmentRecord {
  return {
    id: ASSESSMENT_ID,
    kind: "EXERCISE_LIST",
    selectionMode: "MANUAL",
    disciplineId: null,
    cefrLevel: null,
    difficulty: null,
    slug: "avaliacao-produto-pago",
    titlePt: "Avaliação de produto pago",
    titleIt: null,
    descriptionPt: null,
    descriptionIt: null,
    passingScorePct: 70,
    showModelAnswerImmediately: true,
    isFreeArea: false,
    freeAreaUntil: null,
    freeAccessGate: "PUBLIC",
    status: "PUBLISHED",
    items: [
      { id: "item-1", questionId: Q1, position: 1, points: 1, question: Q_BY_ID.get(Q1) },
      { id: "item-2", questionId: Q3, position: 2, points: 1, question: Q_BY_ID.get(Q3) },
    ],
    randomRules: [],
    categoryIds: [],
    tagIds: [],
    disciplineIds: [],
    linkedReferences: [{ id: PRODUCT_ID, kind: "COURSE", title: "Curso pago" }],
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    deletedAt: null,
    ...overrides,
  };
}

interface FixtureOptions {
  readonly assessment?: Partial<AssessmentRecord>;
  readonly entitled?: boolean;
  readonly courseProductId?: string | null;
  readonly attempt?: {
    readonly assessmentId?: string;
    readonly courseId?: string | null;
    readonly userId?: string | null;
    readonly contextMode?: "ENROLLED" | "FREE_AREA";
    readonly questionIds?: readonly string[];
  } | null;
}

function buildFixture(options: FixtureOptions = {}) {
  const assessment = makeAssessment(options.assessment);

  const attemptRecord = options.attempt
    ? {
        id: ATTEMPT_ID,
        assessmentId: options.attempt.assessmentId ?? ASSESSMENT_ID,
        courseId: options.attempt.courseId === undefined ? COURSE_ID : options.attempt.courseId,
        userId: options.attempt.userId === undefined ? USER_ID : options.attempt.userId,
        contextMode: options.attempt.contextMode ?? "ENROLLED",
        questionSnapshotJson: (options.attempt.questionIds ?? [Q1]).map((id) => ({ id })),
        answersJson: {},
        startedAt: NOW,
      }
    : null;

  const repo = {
    findAssessmentById: vi.fn(async () => assessment),
    findCourseProductId: vi.fn(async () =>
      options.courseProductId === undefined ? PRODUCT_ID : options.courseProductId,
    ),
    hasActiveProductEntitlement: vi.fn(async () => options.entitled ?? false),
    createAttempt: vi.fn(async () => undefined),
    findAttemptById: vi.fn(async () => attemptRecord),
    findQuestionsByIds: vi.fn(async (ids: readonly string[]) =>
      ids.map((id) => Q_BY_ID.get(id)).filter((q): q is QuestionBankItemRecord => Boolean(q)),
    ),
    completeAttemptWithEssayAnswers: vi.fn(async () => undefined),
  };

  const service = new AssessmentsService(repo as unknown as PgAssessmentsRepository, {
    now: () => NOW,
  });

  return { repo, service };
}

describe("AssessmentsService — escopo de entitlement e snapshot (issue #37)", () => {
  describe("startAssessment", () => {
    it("aluno sem entitlement não inicia avaliação de produto pago (403, sem tentativa)", async () => {
      const { repo, service } = buildFixture({ entitled: false });

      const result = await service.startAssessment(ASSESSMENT_ID, ACTOR, { courseId: COURSE_ID });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("FORBIDDEN");
        expect(result.error.httpStatus).toBe(403);
      }
      expect(repo.findCourseProductId).toHaveBeenCalledWith(COURSE_ID);
      expect(repo.hasActiveProductEntitlement).toHaveBeenCalledWith(USER_ID, PRODUCT_ID, NOW);
      expect(repo.createAttempt).not.toHaveBeenCalled();
    });

    it("aluno com entitlement ativo inicia em ENROLLED e o snapshot só leva perguntas ativas", async () => {
      const { repo, service } = buildFixture({ entitled: true });

      const result = await service.startAssessment(ASSESSMENT_ID, ACTOR, { courseId: COURSE_ID });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.contextMode).toBe("ENROLLED");
        expect(result.data.attemptId).not.toBeNull();
        expect(result.data.questions.map((q) => q.id)).toEqual([Q1]);
      }
      expect(repo.createAttempt).toHaveBeenCalledWith(
        expect.objectContaining({
          assessmentId: ASSESSMENT_ID,
          courseId: COURSE_ID,
          userId: USER_ID,
          contextMode: "ENROLLED",
          questionIds: [Q1],
        }),
      );
    });

    it("courseId de produto diferente do produto da avaliação é rejeitado (403)", async () => {
      const { repo, service } = buildFixture({
        entitled: true,
        courseProductId: OTHER_PRODUCT_ID,
      });

      const result = await service.startAssessment(ASSESSMENT_ID, ACTOR, { courseId: COURSE_ID });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("FORBIDDEN");
        expect(result.error.httpStatus).toBe(403);
      }
      expect(repo.hasActiveProductEntitlement).not.toHaveBeenCalled();
      expect(repo.createAttempt).not.toHaveBeenCalled();
    });

    it("courseId inexistente retorna 404 e não cria tentativa", async () => {
      const { repo, service } = buildFixture({ entitled: true, courseProductId: null });

      const result = await service.startAssessment(ASSESSMENT_ID, ACTOR, { courseId: COURSE_ID });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("NOT_FOUND");
        expect(result.error.httpStatus).toBe(404);
      }
      expect(repo.createAttempt).not.toHaveBeenCalled();
    });

    it("avaliação paga sem courseId continua bloqueada para o aluno (403)", async () => {
      const { repo, service } = buildFixture({ entitled: true });

      const result = await service.startAssessment(ASSESSMENT_ID, ACTOR, {});

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("FORBIDDEN");
        expect(result.error.httpStatus).toBe(403);
      }
      expect(repo.hasActiveProductEntitlement).not.toHaveBeenCalled();
      expect(repo.createAttempt).not.toHaveBeenCalled();
    });

    it("avaliação da Área Gratuita sem ator segue em FREE_AREA sem tentativa", async () => {
      const { repo, service } = buildFixture({
        assessment: { isFreeArea: true, linkedReferences: [] },
      });

      const result = await service.startAssessment(ASSESSMENT_ID, null, {});

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.contextMode).toBe("FREE_AREA");
        expect(result.data.attemptId).toBeNull();
        expect(result.data.questions.map((q) => q.id)).toEqual([Q1]);
      }
      expect(repo.hasActiveProductEntitlement).not.toHaveBeenCalled();
      expect(repo.createAttempt).not.toHaveBeenCalled();
    });
  });

  describe("submitAssessment", () => {
    it("sem attemptId usa somente assessment.items e ignora questionIds do body", async () => {
      const { repo, service } = buildFixture({
        assessment: {
          isFreeArea: true,
          linkedReferences: [],
          items: [{ id: "item-1", questionId: Q1, position: 1, points: 1, question: Q_BY_ID.get(Q1) }],
        },
      });

      const result = await service.submitAssessment(ASSESSMENT_ID, null, {
        questionIds: [Q1, Q2],
        answers: { [Q1]: "A", [Q2]: "SEGREDO-Q2" },
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.results.map((r) => r.questionId)).toEqual([Q1]);
        expect(result.data.objectiveScorePct).toBe(100);
      }
      expect(repo.findQuestionsByIds).toHaveBeenCalledWith([Q1]);
      expect(repo.completeAttemptWithEssayAnswers).not.toHaveBeenCalled();
    });

    it("rejeita questionIds fora do snapshot da tentativa (400 VALIDATION_ERROR)", async () => {
      const { repo, service } = buildFixture({
        entitled: true,
        attempt: { contextMode: "ENROLLED", questionIds: [Q1] },
      });

      const result = await service.submitAssessment(ASSESSMENT_ID, ACTOR, {
        attemptId: ATTEMPT_ID,
        questionIds: [Q1, Q2],
        answers: { [Q1]: "A", [Q2]: "SEGREDO-Q2" },
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("VALIDATION_ERROR");
        expect(result.error.httpStatus).toBe(400);
      }
      expect(repo.findQuestionsByIds).not.toHaveBeenCalled();
      expect(repo.completeAttemptWithEssayAnswers).not.toHaveBeenCalled();
    });

    it("aceita questionIds ⊆ snapshot e corrige pelo snapshot da tentativa", async () => {
      const { repo, service } = buildFixture({
        entitled: true,
        attempt: { contextMode: "ENROLLED", questionIds: [Q1, Q2] },
      });

      const result = await service.submitAssessment(ASSESSMENT_ID, ACTOR, {
        attemptId: ATTEMPT_ID,
        questionIds: [Q1],
        answers: { [Q1]: "A", [Q2]: "SEGREDO-Q2" },
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.results.map((r) => r.questionId)).toEqual([Q1, Q2]);
        expect(result.data.objectiveScorePct).toBe(100);
        expect(result.data.essayMode).toBe("TEACHER_QUEUE");
      }
      expect(repo.hasActiveProductEntitlement).toHaveBeenCalledWith(USER_ID, PRODUCT_ID, NOW);
      expect(repo.findQuestionsByIds).toHaveBeenCalledWith([Q1, Q2]);
      expect(repo.completeAttemptWithEssayAnswers).toHaveBeenCalledTimes(1);
    });

    it("attempt ENROLLED com entitlement revogado não é submetido (403)", async () => {
      const { repo, service } = buildFixture({
        entitled: false,
        attempt: { contextMode: "ENROLLED", questionIds: [Q1] },
      });

      const result = await service.submitAssessment(ASSESSMENT_ID, ACTOR, {
        attemptId: ATTEMPT_ID,
        answers: { [Q1]: "A" },
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("FORBIDDEN");
        expect(result.error.httpStatus).toBe(403);
      }
      expect(repo.findQuestionsByIds).not.toHaveBeenCalled();
      expect(repo.completeAttemptWithEssayAnswers).not.toHaveBeenCalled();
    });

    it("attemptId inexistente ou de outra avaliação retorna 404 e não corrige pelo body", async () => {
      const { repo, service } = buildFixture({
        assessment: { isFreeArea: true, linkedReferences: [] },
        attempt: null,
      });

      const result = await service.submitAssessment(ASSESSMENT_ID, ACTOR, {
        attemptId: ATTEMPT_ID,
        questionIds: [Q1, Q2],
        answers: { [Q1]: "A", [Q2]: "SEGREDO-Q2" },
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("NOT_FOUND");
        expect(result.error.httpStatus).toBe(404);
      }
      expect(repo.findQuestionsByIds).not.toHaveBeenCalled();
      expect(repo.completeAttemptWithEssayAnswers).not.toHaveBeenCalled();
    });

    it("attempt de outra avaliação é rejeitado (404)", async () => {
      const { repo, service } = buildFixture({
        entitled: true,
        attempt: {
          assessmentId: "01950900-0000-7000-8000-000000000199",
          contextMode: "ENROLLED",
          questionIds: [Q1],
        },
      });

      const result = await service.submitAssessment(ASSESSMENT_ID, ACTOR, {
        attemptId: ATTEMPT_ID,
        answers: { [Q1]: "A" },
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("NOT_FOUND");
        expect(result.error.httpStatus).toBe(404);
      }
      expect(repo.completeAttemptWithEssayAnswers).not.toHaveBeenCalled();
    });

    it("attempt de outro usuário é rejeitado (403)", async () => {
      const { repo, service } = buildFixture({
        entitled: true,
        attempt: { userId: OTHER_USER_ID, contextMode: "ENROLLED", questionIds: [Q1] },
      });

      const result = await service.submitAssessment(ASSESSMENT_ID, ACTOR, {
        attemptId: ATTEMPT_ID,
        answers: { [Q1]: "A" },
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("FORBIDDEN");
        expect(result.error.httpStatus).toBe(403);
      }
      expect(repo.findQuestionsByIds).not.toHaveBeenCalled();
      expect(repo.completeAttemptWithEssayAnswers).not.toHaveBeenCalled();
    });

    it("sem attemptId, courseId + ator sem entitlement em avaliação paga retorna 403", async () => {
      const { repo, service } = buildFixture({ entitled: false });

      const result = await service.submitAssessment(ASSESSMENT_ID, ACTOR, {
        courseId: COURSE_ID,
        questionIds: [Q1, Q2],
        answers: { [Q1]: "A", [Q2]: "SEGREDO-Q2" },
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("FORBIDDEN");
        expect(result.error.httpStatus).toBe(403);
      }
      expect(repo.hasActiveProductEntitlement).toHaveBeenCalledWith(USER_ID, PRODUCT_ID, NOW);
      expect(repo.findQuestionsByIds).not.toHaveBeenCalled();
    });

    it("filtra perguntas inativas ao corrigir (não corrige nem expõe gabarito)", async () => {
      const { repo, service } = buildFixture({
        assessment: {
          isFreeArea: true,
          linkedReferences: [],
          items: [
            { id: "item-1", questionId: Q1, position: 1, points: 1, question: Q_BY_ID.get(Q1) },
            { id: "item-3", questionId: Q3, position: 2, points: 1, question: Q_BY_ID.get(Q3) },
          ],
        },
      });

      const result = await service.submitAssessment(ASSESSMENT_ID, null, {
        answers: { [Q1]: "A", [Q3]: "B" },
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.results.map((r) => r.questionId)).toEqual([Q1]);
        expect(result.data.totalObjective).toBe(1);
      }
      expect(repo.findQuestionsByIds).toHaveBeenCalledWith([Q1, Q3]);
    });

    it("Área Gratuita com gate FREE_ACCOUNT continua exigindo ator (401)", async () => {
      const { service } = buildFixture({
        assessment: {
          isFreeArea: true,
          freeAccessGate: "FREE_ACCOUNT",
          linkedReferences: [],
        },
      });

      const result = await service.submitAssessment(ASSESSMENT_ID, null, {
        answers: {},
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("UNAUTHORIZED");
        expect(result.error.httpStatus).toBe(401);
      }
    });

    it("attempt FREE_AREA de outro usuário também é rejeitado (403)", async () => {
      const { service } = buildFixture({
        assessment: { isFreeArea: true, linkedReferences: [] },
        attempt: { userId: OTHER_USER_ID, contextMode: "FREE_AREA", questionIds: [Q1] },
      });

      const result = await service.submitAssessment(ASSESSMENT_ID, ACTOR, {
        attemptId: ATTEMPT_ID,
        answers: { [Q1]: "A" },
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("FORBIDDEN");
        expect(result.error.httpStatus).toBe(403);
      }
    });
  });
});
