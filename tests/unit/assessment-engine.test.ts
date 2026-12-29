import { describe, expect, it } from "vitest";
import {
  drawQuestionsByRules,
  gradeAssessmentSubmission,
} from "../../src/domain/assessments/engine";
import type { QuestionBankItemRecord } from "../../src/domain/assessments/types";

function makeQuestion(partial: Partial<QuestionBankItemRecord> & { id: string }): QuestionBankItemRecord {
  return {
    disciplineId: "01950900-0000-7000-8000-000000000001",
    questionType: "MULTIPLE_CHOICE",
    cefrLevel: "A1",
    difficulty: "EASY",
    promptPt: `Pergunta ${partial.id}`,
    promptIt: null,
    options: [
      { key: "A", labelPt: "Opção A" },
      { key: "B", labelPt: "Opção B" },
    ],
    correctAnswer: "A",
    explanationPt: "Explicação modelo.",
    explanationIt: null,
    isActive: true,
    media: [],
    categoryIds: [],
    tagIds: [],
    disciplineIds: [],
    createdAt: "2026-12-26T00:00:00Z",
    updatedAt: "2026-12-26T00:00:00Z",
    ...partial,
  };
}

describe("Motor de Banco de Perguntas e Listas (Marco 9C)", () => {
  it("sorteia perguntas agrupadas por CEFR e dificuldade sem duplicatas e avisa quando faltar", () => {
    const pool = [
      makeQuestion({ id: "q1", cefrLevel: "A1", difficulty: "EASY" }),
      makeQuestion({ id: "q2", cefrLevel: "A1", difficulty: "EASY" }),
      makeQuestion({ id: "q3", cefrLevel: "B2", difficulty: "HARD" }),
    ];

    const res = drawQuestionsByRules(
      pool,
      [
        {
          cefrLevels: ["A1"],
          difficulties: ["EASY"],
          questionTypes: [],
          categoryIds: [],
          tagIds: [],
          questionCount: 2,
        },
        {
          cefrLevels: ["B2"],
          difficulties: ["HARD"],
          questionTypes: [],
          categoryIds: [],
          tagIds: [],
          questionCount: 2,
        },
      ],
      { rng: () => 0.1 },
    );

    const ids = res.drawn.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(3);
    expect(res.warnings).toHaveLength(1);
  });

  it("corrige MULTIPLE_CHOICE, TRUE_FALSE e FILL_BLANK (variantes com |) e separa ESSAY", () => {
    const questions = [
      makeQuestion({ id: "mc", questionType: "MULTIPLE_CHOICE", correctAnswer: "B" }),
      makeQuestion({ id: "tf", questionType: "TRUE_FALSE", correctAnswer: "FALSE" }),
      makeQuestion({ id: "fb", questionType: "FILL_BLANK", correctAnswer: "abbia|possa" }),
      makeQuestion({ id: "es", questionType: "ESSAY", correctAnswer: "Resposta modelo esperada." }),
    ];

    const graded = gradeAssessmentSubmission(
      questions,
      {
        mc: "b",
        tf: "FALSE",
        fb: "  Abbia ",
        es: "Minha redação em italiano.",
      },
      70,
      true,
    );

    expect(graded.totalObjective).toBe(3);
    expect(graded.correctObjective).toBe(3);
    expect(graded.objectiveScorePct).toBe(100);
    expect(graded.passed).toBe(true);
    expect(graded.hasEssayQuestions).toBe(true);
    expect(graded.results.find((r) => r.questionId === "es")?.expectedAnswer).toBe(
      "Resposta modelo esperada.",
    );
  });
});
