import { describe, expect, it, vi } from "vitest";
import { AssessmentsService } from "@/application/assessments/assessments.service";
import type { AssessmentRecord, QuestionBankItemRecord } from "@/domain/assessments/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";

const NOW = new Date("2026-12-27T12:00:00.000Z");
const ASSESSMENT_ID = "01950900-0000-7000-8000-000000000010";
const ATTEMPT_ID = "01950900-0000-7000-8000-000000000020";
const USER_ID = "01950900-0000-7000-8000-000000000030";
const ESSAY_ID = "01950900-0000-7000-8000-000000000040";
const OBJECTIVE_ID = "01950900-0000-7000-8000-000000000050";
const COURSE_ID = "01950900-0000-7000-8000-000000000070";
const PRODUCT_ID = "01950900-0000-7000-8000-000000000071";

function makeQuestion(
  partial: Partial<QuestionBankItemRecord> & { readonly id: string },
): QuestionBankItemRecord {
  return {
    disciplineId: null,
    questionType: "ESSAY",
    cefrLevel: "A1",
    difficulty: "MEDIUM",
    promptPt: `Pergunta ${partial.id}`,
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
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...partial,
  };
}

function makeAssessment(): AssessmentRecord {
  return {
    id: ASSESSMENT_ID,
    kind: "EXERCISE_LIST",
    selectionMode: "MANUAL",
    disciplineId: null,
    cefrLevel: null,
    difficulty: null,
    slug: "avaliacao-transacional",
    titlePt: "Avaliação transacional",
    titleIt: null,
    descriptionPt: null,
    descriptionIt: null,
    passingScorePct: 70,
    showModelAnswerImmediately: true,
    isFreeArea: true,
    freeAreaUntil: null,
    freeAccessGate: "PUBLIC",
    status: "PUBLISHED",
    items: [],
    randomRules: [],
    categoryIds: [],
    tagIds: [],
    disciplineIds: [],
    linkedReferences: [{ id: PRODUCT_ID, kind: "COURSE", title: "Curso" }],
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  };
}

const ACTOR = {
  sessionId: "01950900-0000-7000-8000-000000000060",
  twoFactorEnabled: false,
  twoFactorVerifiedAt: null,
  user: { id: USER_ID, role: "STUDENT" },
} as unknown as AuthenticatedActor;

function buildFixture(attempt: {
  readonly userId: string | null;
  readonly contextMode: "ENROLLED" | "FREE_AREA";
  readonly questionIds: readonly string[];
}) {
  const repo = {
    findAssessmentById: vi.fn(async () => makeAssessment()),
    findAttemptById: vi.fn(async () => ({
      id: ATTEMPT_ID,
      assessmentId: ASSESSMENT_ID,
      courseId: COURSE_ID,
      userId: attempt.userId,
      contextMode: attempt.contextMode,
      questionSnapshotJson: attempt.questionIds.map((id) => ({ id })),
    })),
    findCourseProductId: vi.fn(async () => PRODUCT_ID),
    hasActiveProductEntitlement: vi.fn(async () => true),
    findQuestionsByIds: vi.fn(async (ids: readonly string[]) =>
      [
        makeQuestion({
          id: OBJECTIVE_ID,
          questionType: "MULTIPLE_CHOICE",
          promptPt: "O que significa 'scuola'?",
          options: [
            { key: "A", labelPt: "Escola" },
            { key: "B", labelPt: "Casa" },
          ],
          correctAnswer: "A",
          explanationPt: "scuola = escola.",
        }),
        makeQuestion({ id: ESSAY_ID, questionType: "ESSAY" }),
      ].filter((q) => ids.includes(q.id)),
    ),
    completeAttemptWithEssayAnswers: vi.fn(async () => undefined),
  };

  const service = new AssessmentsService(repo as unknown as PgAssessmentsRepository, {
    now: () => NOW,
  });

  return { repo, service };
}

describe("AssessmentsService.submitAssessment — conclusão da tentativa + dissertativas em uma transação (issue #35)", () => {
  it("envia conclusão da tentativa e dissertativas numa ÚNICA chamada transacional ao repositório (ENROLLED → PENDING_REVIEW)", async () => {
    const { repo, service } = buildFixture({
      userId: USER_ID,
      contextMode: "ENROLLED",
      questionIds: [OBJECTIVE_ID, ESSAY_ID],
    });
    const answers = { [OBJECTIVE_ID]: "A", [ESSAY_ID]: "  Minha dissertação.  " };

    const result = await service.submitAssessment(ASSESSMENT_ID, ACTOR, {
      attemptId: ATTEMPT_ID,
      answers,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.objectiveScorePct).toBe(100);
      expect(result.data.passed).toBe(true);
      expect(result.data.essayMode).toBe("TEACHER_QUEUE");
    }

    expect(repo.completeAttemptWithEssayAnswers).toHaveBeenCalledTimes(1);
    expect(repo.completeAttemptWithEssayAnswers).toHaveBeenCalledWith({
      attemptId: ATTEMPT_ID,
      answers,
      objectiveScorePct: 100,
      passed: true,
      essayRows: [
        {
          id: expect.any(String),
          attemptId: ATTEMPT_ID,
          questionId: ESSAY_ID,
          userId: USER_ID,
          answerText: "Minha dissertação.",
          status: "PENDING_REVIEW",
          now: NOW,
        },
      ],
      now: NOW,
    });
  });

  it("marca dissertativas da Área Gratuita como SELF_ASSESSED na mesma chamada transacional", async () => {
    const { repo, service } = buildFixture({
      userId: null,
      contextMode: "FREE_AREA",
      questionIds: [ESSAY_ID],
    });

    const result = await service.submitAssessment(ASSESSMENT_ID, ACTOR, {
      attemptId: ATTEMPT_ID,
      answers: { [ESSAY_ID]: "Resposta livre." },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.essayMode).toBe("SELF_ASSESSMENT");
      expect(result.data.objectiveScorePct).toBeNull();
    }

    expect(repo.completeAttemptWithEssayAnswers).toHaveBeenCalledTimes(1);
    expect(repo.completeAttemptWithEssayAnswers).toHaveBeenCalledWith(
      expect.objectContaining({
        essayRows: [
          expect.objectContaining({ questionId: ESSAY_ID, status: "SELF_ASSESSED" }),
        ],
      }),
    );
  });

  it("propaga a falha da transação (não engole exceção nem devolve resultado ok)", async () => {
    const { repo, service } = buildFixture({
      userId: USER_ID,
      contextMode: "ENROLLED",
      questionIds: [ESSAY_ID],
    });
    repo.completeAttemptWithEssayAnswers.mockRejectedValueOnce(
      new Error("falha simulada na 2ª escrita"),
    );

    await expect(
      service.submitAssessment(ASSESSMENT_ID, ACTOR, {
        attemptId: ATTEMPT_ID,
        answers: { [ESSAY_ID]: "Resposta que dispara rollback." },
      }),
    ).rejects.toThrow("falha simulada na 2ª escrita");

    expect(repo.completeAttemptWithEssayAnswers).toHaveBeenCalledTimes(1);
  });
});
