import type {
  UpsertAssessmentInput,
  UpsertQuestionInput,
} from "@/domain/assessments/contracts";
import type {
  AdminEssayQueueItem,
  AssessmentRecord,
  BankQuestionType,
  EssayReviewStatus,
  QuestionBankItemRecord,
} from "@/domain/assessments/types";
import type { AppError, Result } from "@/domain/shared/result";
import type { CefrLevel, QuestionDifficulty } from "@/domain/taxonomy/types";

/**
 * Filtros aceitos pela listagem do banco de perguntas.
 */
export interface QuestionListFilters {
  readonly disciplineId?: string;
  readonly cefrLevel?: CefrLevel;
  readonly difficulty?: QuestionDifficulty;
  readonly questionType?: BankQuestionType;
  readonly onlyActive?: boolean;
  readonly includeDeleted?: boolean;
}

/**
 * Snapshot persistido de uma tentativa de avaliação (usado para corrigir sem confiar no cliente).
 */
export interface AssessmentAttemptSnapshot {
  readonly id: string;
  readonly assessmentId: string;
  readonly courseId: string | null;
  readonly userId: string | null;
  readonly contextMode: string;
  readonly questionSnapshotJson: readonly Record<string, unknown>[];
}

/**
 * Entrada de criação de tentativa (`startAssessment`).
 */
export interface CreateAssessmentAttemptInput {
  readonly id: string;
  readonly assessmentId: string;
  readonly courseId: string | null;
  readonly userId: string | null;
  readonly contextMode: "ENROLLED" | "FREE_AREA";
  readonly questionIds: readonly string[];
  readonly now: Date;
}

/**
 * Dissertativa pronta para gravação atômica junto com a conclusão da tentativa.
 */
export interface EssayAnswerRowInput {
  readonly id: string;
  readonly attemptId: string;
  readonly questionId: string;
  readonly userId: string;
  readonly answerText: string;
  readonly status: EssayReviewStatus;
  readonly now: Date;
}

/**
 * Entrada da conclusão transacional de tentativa (`completeAttemptWithEssayAnswers`).
 */
export interface CompleteAttemptWithEssayAnswersInput {
  readonly attemptId: string;
  readonly answers: Readonly<Record<string, string>>;
  readonly objectiveScorePct: number | null;
  readonly passed: boolean | null;
  readonly essayRows: readonly EssayAnswerRowInput[];
  readonly now: Date;
}

/**
 * Entrada da correção manual de dissertativa.
 */
export interface GradeEssayAnswerInput {
  readonly answerId: string;
  readonly grade: string | null;
  readonly teacherFeedbackText: string;
  readonly graderUserId: string;
  readonly now: Date;
}

/**
 * Porta hexagonal de persistência do módulo `assessments` (banco de perguntas, avaliações,
 * tentativas e fila de dissertativas).
 *
 * @example
 * // Em produção: `new PgAssessmentsRepository(databaseUrl)`; em testes: um duplo em memória.
 * const service = new AssessmentsService(repo, clock);
 */
export interface AssessmentsRepositoryPort {
  listQuestions(filters?: QuestionListFilters): Promise<readonly QuestionBankItemRecord[]>;
  findQuestionsByIds(ids: readonly string[]): Promise<readonly QuestionBankItemRecord[]>;
  upsertQuestion(
    input: UpsertQuestionInput,
    actorUserId: string,
    now: Date,
  ): Promise<Result<QuestionBankItemRecord, AppError>>;
  deleteQuestion(id: string, actorUserId: string): Promise<boolean>;
  restoreQuestion(id: string, actorUserId: string): Promise<boolean>;
  listAssessments(includeDeleted?: boolean): Promise<readonly AssessmentRecord[]>;
  findAssessmentById(id: string): Promise<AssessmentRecord | null>;
  findAssessmentBySlug(slug: string): Promise<AssessmentRecord | null>;
  upsertAssessment(
    input: UpsertAssessmentInput,
    now: Date,
    actorUserId: string,
  ): Promise<Result<AssessmentRecord, AppError>>;
  deleteAssessment(id: string, actorUserId: string): Promise<boolean>;
  restoreAssessment(id: string, actorUserId: string): Promise<boolean>;
  findCourseProductId(courseId: string): Promise<string | null>;
  hasActiveProductEntitlement(userId: string, productId: string, now: Date): Promise<boolean>;
  createAttempt(input: CreateAssessmentAttemptInput): Promise<void>;
  findAttemptById(id: string): Promise<AssessmentAttemptSnapshot | null>;
  completeAttemptWithEssayAnswers(input: CompleteAttemptWithEssayAnswersInput): Promise<void>;
  listEssayQueue(): Promise<readonly AdminEssayQueueItem[]>;
  gradeEssayAnswer(input: GradeEssayAnswerInput): Promise<boolean>;
}
