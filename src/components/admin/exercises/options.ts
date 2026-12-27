import type { BankQuestionType } from "@/domain/assessments/types";
import type { CefrLevel, QuestionDifficulty } from "@/domain/taxonomy/types";

/**
 * Opções canônicas compartilhadas pelos painéis do Estúdio de Exercícios
 * (Banco de Perguntas e Listas & Quizzes).
 */
export const CEFR_LEVELS: readonly CefrLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
export const DIFFICULTIES: readonly QuestionDifficulty[] = ["EASY", "MEDIUM", "HARD"];
export const QUESTION_TYPES: readonly BankQuestionType[] = [
  "MULTIPLE_CHOICE",
  "TRUE_FALSE",
  "FILL_BLANK",
  "ESSAY",
];
