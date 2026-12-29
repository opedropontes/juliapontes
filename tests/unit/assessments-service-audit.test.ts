import { describe, expect, it, vi } from "vitest";
import { AssessmentsService } from "@/application/assessments/assessments.service";
import type { UpsertAssessmentInput, UpsertQuestionInput } from "@/domain/assessments/contracts";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { ok } from "@/domain/shared/result";
import type { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";

const NOW = new Date("2026-12-27T12:00:00.000Z");
const ACTOR_ID = "01950900-0000-7000-8000-000000000032";
const QUESTION_ID = "01950900-0000-7000-8000-000000000201";
const ASSESSMENT_ID = "01950900-0000-7000-8000-000000000202";
const ANSWER_ID = "01950900-0000-7000-8000-000000000203";

const ADMIN = {
  sessionId: "01950900-0000-7000-8000-000000000062",
  twoFactorEnabled: true,
  twoFactorVerifiedAt: NOW,
  user: {
    id: ACTOR_ID,
    name: "Admin Auditoria",
    email: "admin-auditoria@juliapontes.test",
    passwordHash: null,
    emailVerifiedAt: NOW,
    role: "ADMIN",
    preferredLocale: "pt",
    phone: null,
    birthDate: null,
    guardianName: null,
    guardianEmail: null,
    guardianConsentAt: null,
    acceptedTermsAt: NOW,
    marketingConsentAt: null,
    anonymizedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  },
} satisfies AuthenticatedActor;

const QUESTION_INPUT: UpsertQuestionInput = {
  questionType: "ESSAY",
  cefrLevel: "A1",
  difficulty: "MEDIUM",
  promptPt: "Disserte sobre a Divina Comédia.",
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

const ASSESSMENT_INPUT: UpsertAssessmentInput = {
  kind: "EXERCISE_LIST",
  selectionMode: "MANUAL",
  cefrLevel: null,
  difficulty: null,
  titlePt: "Lista de auditoria",
  titleIt: null,
  descriptionPt: null,
  descriptionIt: null,
  passingScorePct: 70,
  showModelAnswerImmediately: true,
  isFreeArea: false,
  freeAccessGate: "PUBLIC",
  status: "DRAFT",
  categoryIds: [],
  tagIds: [],
  disciplineIds: [],
  items: [],
  randomRules: [],
};

function buildFixture() {
  const repo = {
    upsertQuestion: vi.fn(async () => ok({ id: QUESTION_ID })),
    deleteQuestion: vi.fn(async () => true),
    restoreQuestion: vi.fn(async () => true),
    upsertAssessment: vi.fn(async () => ok({ id: ASSESSMENT_ID })),
    deleteAssessment: vi.fn(async () => true),
    restoreAssessment: vi.fn(async () => true),
    gradeEssayAnswer: vi.fn(async () => true),
  };
  const service = new AssessmentsService(repo as unknown as PgAssessmentsRepository, {
    now: () => NOW,
  });
  return { repo, service };
}

describe("AssessmentsService — actor_user_id propagado às mutações para audit_logs (issue #36)", () => {
  it("banco de perguntas: cria, exclui e restaura repassando o ator", async () => {
    const { repo, service } = buildFixture();

    expect((await service.upsertQuestion(ADMIN, QUESTION_INPUT)).ok).toBe(true);
    expect(repo.upsertQuestion).toHaveBeenCalledWith(QUESTION_INPUT, ACTOR_ID, NOW);

    expect((await service.deleteQuestion(ADMIN, QUESTION_ID)).ok).toBe(true);
    expect(repo.deleteQuestion).toHaveBeenCalledWith(QUESTION_ID, ACTOR_ID);

    expect((await service.restoreQuestion(ADMIN, QUESTION_ID)).ok).toBe(true);
    expect(repo.restoreQuestion).toHaveBeenCalledWith(QUESTION_ID, ACTOR_ID);
  });

  it("avaliações: cria, exclui e restaura repassando o ator", async () => {
    const { repo, service } = buildFixture();

    expect((await service.upsertAssessment(ADMIN, ASSESSMENT_INPUT)).ok).toBe(true);
    expect(repo.upsertAssessment).toHaveBeenCalledWith(ASSESSMENT_INPUT, NOW, ACTOR_ID);

    expect((await service.deleteAssessment(ADMIN, ASSESSMENT_ID)).ok).toBe(true);
    expect(repo.deleteAssessment).toHaveBeenCalledWith(ASSESSMENT_ID, ACTOR_ID);

    expect((await service.restoreAssessment(ADMIN, ASSESSMENT_ID)).ok).toBe(true);
    expect(repo.restoreAssessment).toHaveBeenCalledWith(ASSESSMENT_ID, ACTOR_ID);
  });

  it("correção de dissertativa registra o corretor (graderUserId) e a data do relógio", async () => {
    const { repo, service } = buildFixture();

    const res = await service.gradeEssayAnswer(ADMIN, ANSWER_ID, {
      grade: "9,0",
      teacherFeedbackText: "  Boa dissertação.  ",
    });

    expect(res.ok).toBe(true);
    expect(repo.gradeEssayAnswer).toHaveBeenCalledWith({
      answerId: ANSWER_ID,
      grade: "9,0",
      teacherFeedbackText: "Boa dissertação.",
      graderUserId: ACTOR_ID,
      now: NOW,
    });
  });
});
