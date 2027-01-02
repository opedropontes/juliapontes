import type { AccessGate, ContentStatus, VideoProvider } from "@/domain/content/types";
import type { CefrLevel, QuestionDifficulty } from "@/domain/taxonomy/types";

export type BankQuestionType = "MULTIPLE_CHOICE" | "TRUE_FALSE" | "ESSAY" | "FILL_BLANK";
export type AssessmentKind = "QUIZ" | "EXERCISE_LIST";
export type AssessmentSelectionMode = "MANUAL" | "RANDOM_FIXED" | "RANDOM_PER_ATTEMPT";
export type EssayReviewStatus = "PENDING_REVIEW" | "GRADED" | "SELF_ASSESSED";
export type QuestionMediaKind = "AUDIO" | "IMAGE" | "VIDEO";

export interface QuestionOptionItem {
  readonly key: string;
  readonly labelPt?: string;
  readonly labelIt?: string;
}

export interface QuestionMediaItem {
  readonly id: string;
  readonly mediaKind: QuestionMediaKind;
  readonly mediaAssetId: string | null;
  readonly publicUrl: string | null;
  readonly videoProvider: VideoProvider | null;
  readonly videoExternalId: string | null;
  readonly captionPt: string | null;
  readonly captionIt: string | null;
  readonly position: number;
}

export interface QuestionLinkedReference {
  readonly id: string;
  readonly kind: AssessmentKind;
  readonly title: string;
}

export interface AssessmentLinkedReference {
  readonly id: string;
  readonly kind: "COURSE";
  readonly title: string;
  readonly moduleTitle?: string | null;
}

export interface QuestionBankItemRecord {
  readonly id: string;
  readonly disciplineId: string | null;
  readonly questionType: BankQuestionType;
  readonly cefrLevel: CefrLevel;
  readonly difficulty: QuestionDifficulty;
  readonly promptPt: string | null;
  readonly promptIt: string | null;
  readonly options: readonly QuestionOptionItem[];
  readonly correctAnswer: string | null;
  readonly explanationPt: string | null;
  readonly explanationIt: string | null;
  readonly isActive: boolean;
  readonly media: readonly QuestionMediaItem[];
  readonly categoryIds: readonly string[];
  readonly tagIds: readonly string[];
  /** Disciplinas N-N (`entity_disciplines` — Estúdio IA v2, M2, `juliapontes#115`). */
  readonly disciplineIds: readonly string[];
  readonly linkedReferences?: readonly QuestionLinkedReference[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt?: string | null;
}

export interface AssessmentItemRecord {
  readonly id: string;
  readonly questionId: string;
  readonly position: number;
  readonly points: number;
  readonly question?: QuestionBankItemRecord;
}

export interface AssessmentRandomRuleRecord {
  readonly id: string;
  readonly position: number;
  readonly disciplineId: string | null;
  readonly cefrLevels: readonly CefrLevel[];
  readonly difficulties: readonly QuestionDifficulty[];
  readonly questionTypes: readonly BankQuestionType[];
  readonly categoryIds: readonly string[];
  readonly tagIds: readonly string[];
  readonly questionCount: number;
}

export interface AssessmentRecord {
  readonly id: string;
  readonly kind: AssessmentKind;
  readonly selectionMode: AssessmentSelectionMode;
  readonly disciplineId: string | null;
  readonly cefrLevel: CefrLevel | null;
  readonly difficulty: QuestionDifficulty | null;
  readonly slug: string;
  readonly titlePt: string | null;
  readonly titleIt: string | null;
  readonly descriptionPt: string | null;
  readonly descriptionIt: string | null;
  readonly passingScorePct: number;
  readonly showModelAnswerImmediately: boolean;
  readonly isFreeArea: boolean;
  /** Validade civil `YYYY-MM-DD` (inclusiva) da Área Gratuita; `null` = sem prazo (Fase G, `#127`). */
  readonly freeAreaUntil: string | null;
  readonly freeAccessGate: AccessGate;
  readonly status: ContentStatus;
  readonly items: readonly AssessmentItemRecord[];
  readonly randomRules: readonly AssessmentRandomRuleRecord[];
  readonly categoryIds: readonly string[];
  readonly tagIds: readonly string[];
  /** Disciplinas N-N (`entity_disciplines` — Estúdio IA v2, M2, `juliapontes#115`). */
  readonly disciplineIds: readonly string[];
  readonly linkedReferences?: readonly AssessmentLinkedReference[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt?: string | null;
}

/**
 * Questão segura enviada ao runner antes do envio (sem `correctAnswer` nem gabarito comentado).
 */
export interface AssessmentRunnerQuestion {
  readonly id: string;
  readonly questionType: BankQuestionType;
  readonly cefrLevel: CefrLevel;
  readonly difficulty: QuestionDifficulty;
  readonly promptPt: string | null;
  readonly promptIt: string | null;
  readonly options: readonly QuestionOptionItem[];
  readonly media: readonly QuestionMediaItem[];
}

export interface AssessmentStartPayload {
  readonly attemptId: string | null;
  readonly assessmentId: string;
  readonly kind: AssessmentKind;
  readonly contextMode: "ENROLLED" | "FREE_AREA";
  readonly titlePt: string | null;
  readonly titleIt: string | null;
  readonly descriptionPt: string | null;
  readonly descriptionIt: string | null;
  readonly passingScorePct: number;
  readonly questions: readonly AssessmentRunnerQuestion[];
}

export interface GradedQuestionResult {
  readonly questionId: string;
  readonly questionType: BankQuestionType;
  readonly userAnswer: string;
  readonly isObjective: boolean;
  readonly isCorrect: boolean | null;
  readonly expectedAnswer: string | null;
  readonly explanationPt: string | null;
  readonly explanationIt: string | null;
}

export interface AssessmentSubmitResult {
  readonly attemptId: string | null;
  readonly objectiveScorePct: number | null;
  readonly passed: boolean | null;
  readonly totalObjective: number;
  readonly correctObjective: number;
  readonly hasEssayQuestions: boolean;
  readonly essayMode: "TEACHER_QUEUE" | "SELF_ASSESSMENT";
  readonly results: readonly GradedQuestionResult[];
}

export interface AdminEssayQueueItem {
  readonly id: string;
  readonly attemptId: string;
  readonly assessmentTitle: string;
  readonly courseTitle: string | null;
  readonly questionPrompt: string;
  readonly studentName: string;
  readonly studentEmail: string;
  readonly answerText: string;
  readonly status: EssayReviewStatus;
  readonly grade: string | null;
  readonly teacherFeedbackText: string | null;
  readonly createdAt: string;
}
