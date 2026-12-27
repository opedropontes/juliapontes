import type {
  RandomRuleInput,
  SubmitAssessmentInput,
  UpsertAssessmentInput,
  UpsertQuestionInput,
} from "@/domain/assessments/contracts";
import { drawQuestionsByRules, gradeAssessmentSubmission } from "@/domain/assessments/engine";
import type {
  AdminEssayQueueItem,
  AssessmentRecord,
  AssessmentRunnerQuestion,
  AssessmentStartPayload,
  AssessmentSubmitResult,
  BankQuestionType,
  QuestionBankItemRecord,
} from "@/domain/assessments/types";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import type { CefrLevel, QuestionDifficulty } from "@/domain/taxonomy/types";
import type { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";

function toRunnerQuestion(q: QuestionBankItemRecord): AssessmentRunnerQuestion {
  return {
    id: q.id,
    questionType: q.questionType,
    cefrLevel: q.cefrLevel,
    difficulty: q.difficulty,
    promptPt: q.promptPt,
    promptIt: q.promptIt,
    options: q.options,
    media: q.media,
  };
}

export class AssessmentsService {
  constructor(
    private readonly repo: PgAssessmentsRepository,
    private readonly clock: ClockPort,
  ) {}

  async listQuestions(
    actor: AuthenticatedActor | null,
    filters?: {
      readonly disciplineId?: string;
      readonly cefrLevel?: CefrLevel;
      readonly difficulty?: QuestionDifficulty;
      readonly questionType?: BankQuestionType;
      readonly includeDeleted?: boolean;
    },
  ): Promise<Result<readonly QuestionBankItemRecord[], AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return ok(await this.repo.listQuestions(filters));
  }

  async upsertQuestion(
    actor: AuthenticatedActor | null,
    input: UpsertQuestionInput,
  ): Promise<Result<QuestionBankItemRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return this.repo.upsertQuestion(input, auth.data.user.id, this.clock.now());
  }

  async deleteQuestion(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteQuestion(id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreQuestion(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreQuestion(id);
    if (!restored) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async listAssessments(
    actor: AuthenticatedActor | null,
    includeDeleted = false,
  ): Promise<Result<readonly AssessmentRecord[], AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return ok(await this.repo.listAssessments(includeDeleted));
  }

  async upsertAssessment(
    actor: AuthenticatedActor | null,
    input: UpsertAssessmentInput,
  ): Promise<Result<AssessmentRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return this.repo.upsertAssessment(input, this.clock.now());
  }

  async deleteAssessment(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteAssessment(id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreAssessment(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreAssessment(id);
    if (!restored) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async previewRandomDraw(
    actor: AuthenticatedActor | null,
    rules: readonly RandomRuleInput[],
    excludeIds: readonly string[] = [],
  ): Promise<Result<{ readonly questions: readonly QuestionBankItemRecord[]; readonly warnings: readonly string[] }, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const pool = await this.repo.listQuestions({ onlyActive: true });
    const result = drawQuestionsByRules(pool, rules, { excludeIds });
    return ok({ questions: result.drawn, warnings: result.warnings });
  }

  async listEssayQueue(
    actor: AuthenticatedActor | null,
  ): Promise<Result<readonly AdminEssayQueueItem[], AppError>> {
    const auth = assertPermission(actor, "lms:grade_assignments");
    if (!auth.ok) return auth;
    return ok(await this.repo.listEssayQueue());
  }

  async gradeEssayAnswer(
    actor: AuthenticatedActor | null,
    answerId: string,
    input: { readonly grade?: string | null; readonly teacherFeedbackText: string },
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:grade_assignments");
    if (!auth.ok) return auth;
    const updated = await this.repo.gradeEssayAnswer({
      answerId,
      grade: input.grade?.trim() || null,
      teacherFeedbackText: input.teacherFeedbackText.trim(),
      graderUserId: auth.data.user.id,
      now: this.clock.now(),
    });
    if (!updated) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  // ==========================================================================
  // Runner (Área do Aluno e Área Gratuita)
  // ==========================================================================

  async startAssessment(
    assessmentId: string,
    actor: AuthenticatedActor | null,
    opts: { readonly courseId?: string | null } = {},
  ): Promise<Result<AssessmentStartPayload, AppError>> {
    const assessment = await this.repo.findAssessmentById(assessmentId);
    if (!assessment || assessment.status !== "PUBLISHED") {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    const isEnrolledContext = Boolean(opts.courseId && actor);
    if (!isEnrolledContext) {
      if (!assessment.isFreeArea) {
        return err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden"));
      }
      if (assessment.freeAccessGate === "FREE_ACCOUNT" && !actor) {
        return err(createAppError("UNAUTHORIZED", 401, "auth.errors.unauthorized"));
      }
    }

    const contextMode: "ENROLLED" | "FREE_AREA" = isEnrolledContext ? "ENROLLED" : "FREE_AREA";
    let selectedQuestions: readonly QuestionBankItemRecord[] = [];

    if (assessment.selectionMode === "RANDOM_PER_ATTEMPT" && assessment.randomRules.length > 0) {
      const pool = await this.repo.listQuestions({ onlyActive: true });
      const rulesInput: RandomRuleInput[] = assessment.randomRules.map((r) => ({
        disciplineId: r.disciplineId,
        cefrLevels: [...r.cefrLevels],
        difficulties: [...r.difficulties],
        questionTypes: [...r.questionTypes],
        categoryIds: [...r.categoryIds],
        tagIds: [...r.tagIds],
        questionCount: r.questionCount,
      }));
      selectedQuestions = drawQuestionsByRules(pool, rulesInput).drawn;
    } else {
      selectedQuestions = assessment.items
        .map((i) => i.question)
        .filter((q): q is QuestionBankItemRecord => Boolean(q && q.isActive));
    }

    let attemptId: string | null = null;
    if (actor) {
      const now = this.clock.now();
      attemptId = generateUuidV7(now.getTime());
      await this.repo.createAttempt({
        id: attemptId,
        assessmentId: assessment.id,
        courseId: opts.courseId ?? null,
        userId: actor.user.id,
        contextMode,
        questionIds: selectedQuestions.map((q) => q.id),
        now,
      });
    }

    return ok({
      attemptId,
      assessmentId: assessment.id,
      kind: assessment.kind,
      contextMode,
      titlePt: assessment.titlePt,
      titleIt: assessment.titleIt,
      descriptionPt: assessment.descriptionPt,
      descriptionIt: assessment.descriptionIt,
      passingScorePct: assessment.passingScorePct,
      questions: selectedQuestions.map(toRunnerQuestion),
    });
  }

  async submitAssessment(
    assessmentId: string,
    actor: AuthenticatedActor | null,
    input: SubmitAssessmentInput,
  ): Promise<Result<AssessmentSubmitResult, AppError>> {
    const assessment = await this.repo.findAssessmentById(assessmentId);
    if (!assessment || assessment.status !== "PUBLISHED") {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    const now = this.clock.now();
    let contextMode: "ENROLLED" | "FREE_AREA" =
      input.courseId && actor ? "ENROLLED" : "FREE_AREA";
    let questionIds: readonly string[] =
      input.questionIds && input.questionIds.length > 0
        ? input.questionIds
        : assessment.items.map((i) => i.questionId);

    if (input.attemptId) {
      const attempt = await this.repo.findAttemptById(input.attemptId);
      if (attempt && attempt.assessmentId === assessment.id) {
        if (attempt.userId && attempt.userId !== actor?.user.id) {
          return err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden"));
        }
        contextMode = attempt.contextMode === "ENROLLED" ? "ENROLLED" : "FREE_AREA";
        const snapIds = attempt.questionSnapshotJson
          .map((item) => String((item as { id?: string }).id ?? ""))
          .filter(Boolean);
        if (snapIds.length > 0) questionIds = snapIds;
      }
    } else if (contextMode === "FREE_AREA") {
      if (!assessment.isFreeArea) {
        return err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden"));
      }
      if (assessment.freeAccessGate === "FREE_ACCOUNT" && !actor) {
        return err(createAppError("UNAUTHORIZED", 401, "auth.errors.unauthorized"));
      }
    }

    const questions = await this.repo.findQuestionsByIds(questionIds);
    const essayMode: "TEACHER_QUEUE" | "SELF_ASSESSMENT" =
      contextMode === "ENROLLED" ? "TEACHER_QUEUE" : "SELF_ASSESSMENT";
    const includeModelAnswers =
      essayMode === "SELF_ASSESSMENT" || assessment.showModelAnswerImmediately;

    const graded = gradeAssessmentSubmission(
      questions,
      input.answers,
      assessment.passingScorePct,
      includeModelAnswers,
    );

    if (input.attemptId && actor) {
      await this.repo.completeAttempt({
        attemptId: input.attemptId,
        answers: input.answers,
        objectiveScorePct: graded.objectiveScorePct,
        passed: graded.passed,
        now,
      });

      const essayRows = questions
        .filter((q) => q.questionType === "ESSAY" && (input.answers[q.id] ?? "").trim().length > 0)
        .map((q, idx) => ({
          id: generateUuidV7(now.getTime() + idx),
          attemptId: input.attemptId!,
          questionId: q.id,
          userId: actor.user.id,
          answerText: (input.answers[q.id] ?? "").trim(),
          status:
            essayMode === "TEACHER_QUEUE"
              ? ("PENDING_REVIEW" as const)
              : ("SELF_ASSESSED" as const),
          now,
        }));
      await this.repo.insertEssayAnswers(essayRows);
    }

    return ok({
      attemptId: input.attemptId ?? null,
      objectiveScorePct: graded.objectiveScorePct,
      passed: graded.passed,
      totalObjective: graded.totalObjective,
      correctObjective: graded.correctObjective,
      hasEssayQuestions: graded.hasEssayQuestions,
      essayMode,
      results: graded.results,
    });
  }
}
