import type {
  GradedQuestionResult,
  QuestionBankItemRecord,
} from "@/domain/assessments/types";
import type { RandomRuleInput } from "@/domain/assessments/contracts";

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}

function normalizeAnswerText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .trim();
}

export interface DrawResult {
  readonly drawn: readonly QuestionBankItemRecord[];
  readonly warnings: readonly string[];
}

/**
 * Sorteia perguntas do Banco de Perguntas agrupadas por regras (Disciplina, CEFR,
 * Dificuldade, Tipo, Categorias e Palavras-chave), garantindo zero duplicatas.
 */
export function drawQuestionsByRules(
  pool: readonly QuestionBankItemRecord[],
  rules: readonly RandomRuleInput[],
  options: {
    readonly excludeIds?: readonly string[];
    readonly rng?: () => number;
  } = {},
): DrawResult {
  const rng = options.rng ?? Math.random;
  const usedIds = new Set<string>(options.excludeIds ?? []);
  const drawn: QuestionBankItemRecord[] = [];
  const warnings: string[] = [];

  for (let idx = 0; idx < rules.length; idx += 1) {
    const rule = rules[idx]!;
    const candidates = pool.filter((q) => {
      if (!q.isActive) return false;
      if (usedIds.has(q.id)) return false;
      if (rule.disciplineId && q.disciplineId !== rule.disciplineId) return false;
      if (rule.cefrLevels.length > 0 && !rule.cefrLevels.includes(q.cefrLevel)) return false;
      if (rule.difficulties.length > 0 && !rule.difficulties.includes(q.difficulty)) return false;
      if (rule.questionTypes.length > 0 && !rule.questionTypes.includes(q.questionType)) return false;
      if (
        rule.categoryIds.length > 0 &&
        !rule.categoryIds.some((catId) => q.categoryIds.includes(catId))
      ) {
        return false;
      }
      if (rule.tagIds.length > 0 && !rule.tagIds.some((tagId) => q.tagIds.includes(tagId))) {
        return false;
      }
      return true;
    });

    const shuffled = shuffleInPlace([...candidates], rng);
    const picked = shuffled.slice(0, rule.questionCount);
    for (const item of picked) {
      usedIds.add(item.id);
      drawn.push(item);
    }

    if (picked.length < rule.questionCount) {
      warnings.push(
        `Regra ${idx + 1}: solicitadas ${rule.questionCount}, encontradas ${picked.length}.`,
      );
    }
  }

  return { drawn, warnings };
}

export interface GradeSummary {
  readonly objectiveScorePct: number | null;
  readonly passed: boolean | null;
  readonly totalObjective: number;
  readonly correctObjective: number;
  readonly hasEssayQuestions: boolean;
  readonly results: readonly GradedQuestionResult[];
}

/**
 * Corrige automaticamente perguntas objetivas (`MULTIPLE_CHOICE`, `TRUE_FALSE`,
 * `FILL_BLANK` com variantes separadas por `|`) e separa `ESSAY` para fila ou autoavaliação.
 */
export function gradeAssessmentSubmission(
  questions: readonly QuestionBankItemRecord[],
  answers: Readonly<Record<string, string>>,
  passingScorePct: number,
  includeModelAnswers: boolean,
): GradeSummary {
  let totalObjective = 0;
  let correctObjective = 0;
  let hasEssayQuestions = false;
  const results: GradedQuestionResult[] = [];

  for (const q of questions) {
    const rawUserAnswer = String(answers[q.id] ?? "").trim();

    if (q.questionType === "ESSAY") {
      hasEssayQuestions = true;
      results.push({
        questionId: q.id,
        questionType: q.questionType,
        userAnswer: rawUserAnswer,
        isObjective: false,
        isCorrect: null,
        expectedAnswer: includeModelAnswers ? q.correctAnswer : null,
        explanationPt: includeModelAnswers ? q.explanationPt : null,
        explanationIt: includeModelAnswers ? q.explanationIt : null,
      });
      continue;
    }

    totalObjective += 1;
    let isCorrect = false;
    const expected = q.correctAnswer ?? "";

    if (q.questionType === "MULTIPLE_CHOICE" || q.questionType === "TRUE_FALSE") {
      isCorrect = rawUserAnswer.toUpperCase() === expected.trim().toUpperCase();
    } else if (q.questionType === "FILL_BLANK") {
      const normalizedUser = normalizeAnswerText(rawUserAnswer);
      const variants = expected
        .split("|")
        .map((v) => normalizeAnswerText(v))
        .filter(Boolean);
      isCorrect = Boolean(normalizedUser && variants.includes(normalizedUser));
    }

    if (isCorrect) correctObjective += 1;

    results.push({
      questionId: q.id,
      questionType: q.questionType,
      userAnswer: rawUserAnswer,
      isObjective: true,
      isCorrect,
      expectedAnswer: expected || null,
      explanationPt: q.explanationPt,
      explanationIt: q.explanationIt,
    });
  }

  const objectiveScorePct =
    totalObjective > 0 ? Math.round((correctObjective / totalObjective) * 100) : null;
  const passed = objectiveScorePct !== null ? objectiveScorePct >= passingScorePct : null;

  return {
    objectiveScorePct,
    passed,
    totalObjective,
    correctObjective,
    hasEssayQuestions,
    results,
  };
}
