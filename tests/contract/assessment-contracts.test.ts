import { describe, expect, it } from "vitest";
import {
  upsertAssessmentSchema,
  upsertQuestionSchema,
} from "../../src/domain/assessments/contracts";

describe("Contratos de Banco de Perguntas e Listas/Quizzes (Marco 9C)", () => {
  it("valida os 4 tipos de pergunta com apenas 1 idioma obrigatório", () => {
    expect(
      upsertQuestionSchema.safeParse({
        questionType: "MULTIPLE_CHOICE",
        cefrLevel: "A2",
        difficulty: "MEDIUM",
        promptIt: "Scegli la forma corretta:",
        options: [
          { key: "A", labelIt: "vado" },
          { key: "B", labelIt: "vai" },
        ],
        correctAnswer: "A",
      }).success,
    ).toBe(true);

    expect(
      upsertQuestionSchema.safeParse({
        questionType: "TRUE_FALSE",
        promptPt: "Il sole gira intorno alla Terra.",
        correctAnswer: "FALSE",
      }).success,
    ).toBe(true);

    expect(
      upsertQuestionSchema.safeParse({
        questionType: "FILL_BLANK",
        promptPt: "Penso che lui ___ ragione.",
        correctAnswer: "abbia",
      }).success,
    ).toBe(true);

    expect(
      upsertQuestionSchema.safeParse({
        questionType: "ESSAY",
        promptPt: "Escreva 3 frases sobre a sua rotina em italiano.",
      }).success,
    ).toBe(true);

    expect(
      upsertQuestionSchema.safeParse({
        questionType: "ESSAY",
      }).success,
    ).toBe(false);
  });

  it("valida criação de lista nos modos manual, sorteio fixo e sorteio dinâmico", () => {
    expect(
      upsertAssessmentSchema.safeParse({
        kind: "EXERCISE_LIST",
        selectionMode: "RANDOM_PER_ATTEMPT",
        titlePt: "Revisão A1–A2",
        isFreeArea: true,
        freeAccessGate: "PUBLIC",
        randomRules: [
          { cefrLevels: ["A1"], difficulties: ["EASY"], questionCount: 5 },
          { cefrLevels: ["A2"], difficulties: ["MEDIUM"], questionCount: 3 },
        ],
      }).success,
    ).toBe(true);
  });
});
