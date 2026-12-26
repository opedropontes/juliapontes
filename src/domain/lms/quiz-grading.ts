import type { QuizQuestionWithAnswer } from "@/domain/lms/types";

export interface QuizQuestionGradeResult {
  readonly questionId: string;
  readonly correct: boolean;
  readonly explanation: string;
}

export interface QuizGradeOutcome {
  readonly scorePct: number;
  readonly passed: boolean;
  readonly correctCount: number;
  readonly totalQuestions: number;
  readonly breakdown: readonly QuizQuestionGradeResult[];
}

function normalizeTextAnswer(raw: string): string {
  return raw
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .replace(/\s+/gu, " ")
    .toLowerCase();
}

/**
 * Correção determinística server-side de quizzes (`MULTIPLE_CHOICE` e `FILL_BLANK`).
 * Jamais aceita pontuação calculada no cliente.
 */
export function gradeQuizAnswers(input: {
  readonly questions: readonly QuizQuestionWithAnswer[];
  readonly answers: Readonly<Record<string, string>>;
  readonly passingScorePct: number;
}): QuizGradeOutcome {
  if (input.questions.length === 0) {
    return Object.freeze({
      scorePct: 100,
      passed: true,
      correctCount: 0,
      totalQuestions: 0,
      breakdown: Object.freeze([]),
    });
  }

  let correctCount = 0;
  const breakdown: QuizQuestionGradeResult[] = [];

  for (const question of input.questions) {
    const provided = input.answers[question.id] ?? "";
    const isCorrect =
      question.questionType === "MULTIPLE_CHOICE"
        ? provided.trim().toUpperCase() === question.correctAnswer.trim().toUpperCase()
        : normalizeTextAnswer(provided) === normalizeTextAnswer(question.correctAnswer);

    if (isCorrect) {
      correctCount += 1;
    }

    breakdown.push(
      Object.freeze({
        questionId: question.id,
        correct: isCorrect,
        explanation: question.explanation,
      }),
    );
  }

  const scorePct = Math.round((correctCount / input.questions.length) * 100);
  const passed = scorePct >= input.passingScorePct;

  return Object.freeze({
    scorePct,
    passed,
    correctCount,
    totalQuestions: input.questions.length,
    breakdown: Object.freeze(breakdown),
  });
}
