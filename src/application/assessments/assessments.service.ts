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
import { freeAreaTodayIso, isFreeToday } from "@/domain/content/free-area";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AssessmentsRepositoryPort } from "@/domain/ports/assessments.ports";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { PrerequisiteGatePort } from "@/domain/ports/teaching.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import type { CefrLevel, QuestionDifficulty } from "@/domain/taxonomy/types";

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
    private readonly repo: AssessmentsRepositoryPort,
    private readonly clock: ClockPort,
    /**
     * Gate de pré-requisitos do Ensino (M2, `juliapontes#115`): quando presente, o ALUNO só
     * inicia a avaliação após concluir pré-requisitos com `blocks_access = true`.
     */
    private readonly prerequisiteGate?: PrerequisiteGatePort,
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
    const deleted = await this.repo.deleteQuestion(id, auth.data.user.id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreQuestion(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreQuestion(id, auth.data.user.id);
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
    return this.repo.upsertAssessment(input, this.clock.now(), auth.data.user.id);
  }

  async deleteAssessment(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteAssessment(id, auth.data.user.id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreAssessment(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreAssessment(id, auth.data.user.id);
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

  /**
   * Autoriza o contexto `ENROLLED`: o curso existe, a avaliação pertence ao produto do curso e o
   * ator tem `Entitlement` ativo (ou é ADMIN com 2FA verificado, como no LMS).
   *
   * @param assessment Avaliação hidratada com `linkedReferences` (produtos vinculados).
   * @param actor Ator autenticado (ou `null`).
   * @param courseId Curso vindo do cliente ou da tentativa.
   * @param now Instante da checagem de entitlement.
   * @returns `ok` quando o contexto ENROLLED é legítimo; `403` sem entitlement/vínculo; `404` se o curso não existir.
   *
   * @example
   * const access = await this.ensureEnrolledAccess(assessment, actor, courseId, now);
   * if (!access.ok) return access;
   */
  private async ensureEnrolledAccess(
    assessment: AssessmentRecord,
    actor: AuthenticatedActor | null,
    courseId: string | null | undefined,
    now: Date,
  ): Promise<Result<void, AppError>> {
    if (!actor || !courseId) {
      return err(createAppError("FORBIDDEN", 403, "lms.errors.enrollmentRequired"));
    }
    const productId = await this.repo.findCourseProductId(courseId);
    if (!productId) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.courseNotFound"));
    }
    const linkedToCourseProduct =
      assessment.linkedReferences?.some((ref) => ref.id === productId) ?? false;
    if (!linkedToCourseProduct) {
      return err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden"));
    }
    if (actor.user.role === "ADMIN" && actor.twoFactorVerifiedAt !== null) {
      return ok(undefined);
    }
    const entitled = await this.repo.hasActiveProductEntitlement(actor.user.id, productId, now);
    if (!entitled) {
      return err(createAppError("FORBIDDEN", 403, "lms.errors.enrollmentRequired"));
    }
    return ok(undefined);
  }

  /**
   * Valida o acesso à Área Gratuita: avaliação vigente pela regra única `isFreeToday`
   * (flag `isFreeArea` + validade `freeAreaUntil`, inclusiva) e gate de conta respeitado.
   *
   * @param assessment Avaliação publicada.
   * @param actor Ator autenticado (ou `null`).
   * @param now Instante da checagem (vira o dia civil em São Paulo para `isFreeToday`).
   * @returns `ok` quando liberado; `403` se não for da Área Gratuita/estiver vencida; `401` se exigir conta e não houver ator.
   *
   * @example
   * const access = this.ensureFreeAreaAccess(assessment, actor, now);
   * if (!access.ok) return access;
   */
  private ensureFreeAreaAccess(
    assessment: AssessmentRecord,
    actor: AuthenticatedActor | null,
    now: Date,
  ): Result<void, AppError> {
    if (!isFreeToday(assessment, freeAreaTodayIso(now))) {
      return err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden"));
    }
    if (assessment.freeAccessGate === "FREE_ACCOUNT" && !actor) {
      return err(createAppError("UNAUTHORIZED", 401, "auth.errors.unauthorized"));
    }
    return ok(undefined);
  }

  /**
   * Inicia a execução de uma avaliação publicada.
   *
   * O contexto `ENROLLED` só é derivado de `hasActiveProductEntitlement` para o produto do curso
   * informado: o `courseId` do cliente, sozinho, nunca libera avaliação de produto pago.
   *
   * @param assessmentId UUID da avaliação.
   * @param actor Ator autenticado (ou `null` na Área Gratuita pública).
   * @param opts Curso do contexto da Área do Aluno (`courseId`).
   * @returns Payload do runner com perguntas ativas (sem gabarito) e `attemptId` quando autenticado.
   * @throws Nada — falhas de banco propagam como exceção para o envelope da rota.
   *
   * @example
   * const res = await service.startAssessment(assessmentId, actor, { courseId });
   */
  async startAssessment(
    assessmentId: string,
    actor: AuthenticatedActor | null,
    opts: { readonly courseId?: string | null } = {},
  ): Promise<Result<AssessmentStartPayload, AppError>> {
    const assessment = await this.repo.findAssessmentById(assessmentId);
    if (!assessment || assessment.status !== "PUBLISHED") {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    const now = this.clock.now();
    let contextMode: "ENROLLED" | "FREE_AREA" = "FREE_AREA";
    if (opts.courseId) {
      const access = await this.ensureEnrolledAccess(assessment, actor, opts.courseId, now);
      if (!access.ok) return access;
      contextMode = "ENROLLED";
    } else {
      const freeAccess = this.ensureFreeAreaAccess(assessment, actor, now);
      if (!freeAccess.ok) return freeAccess;
    }

    // Gate de pré-requisitos (M2, #115): bloqueia o aluno até concluir os pré-requisitos
    // obrigatórios da avaliação (ADMIN/EDITOR em preview e anônimo não são avaliados).
    if (this.prerequisiteGate && actor && actor.user.role === "STUDENT") {
      const unmet = await this.prerequisiteGate.findUnmetBlockingPrerequisites({
        userId: actor.user.id,
        entityType: "ASSESSMENT",
        entityId: assessment.id,
      });
      if (unmet.length > 0) {
        return err(
          createAppError("PREREQUISITE_NOT_MET", 403, "teaching.errors.prerequisiteNotMet", {
            prerequisites: unmet.map((p) => ({
              type: p.prerequisiteType,
              id: p.prerequisiteId,
            })),
          }),
        );
      }
    }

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

  /**
   * Corrige e conclui o envio das respostas.
   *
   * Regras de escopo (juliapontes#37):
   * - sem `attemptId`, a fonte de questões é SOMENTE `assessment.items` (o `questionIds` do body é ignorado);
   * - com `attemptId`, o snapshot da tentativa é a autoridade e qualquer `questionIds` fora dele é
   *   rejeitado com `400 VALIDATION_ERROR`;
   * - o contexto `ENROLLED` é revalidado via `hasActiveProductEntitlement` (inclusive em tentativas
   *   antigas com entitlement revogado);
   * - apenas perguntas `isActive` são corrigidas/exibidas.
   *
   * @param assessmentId UUID da avaliação.
   * @param actor Ator autenticado (ou `null`).
   * @param input Tentativa (opcional), respostas e `questionIds` a validar.
   * @returns Resultado da correção (nota objetiva, aprovação, modo de dissertativa e resultados).
   *
   * @example
   * const res = await service.submitAssessment(assessmentId, actor, { attemptId, answers });
   */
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
    let contextMode: "ENROLLED" | "FREE_AREA" = "FREE_AREA";
    let questionIds: readonly string[] = assessment.items.map((i) => i.questionId);

    if (input.attemptId) {
      const attempt = await this.repo.findAttemptById(input.attemptId);
      if (!attempt || attempt.assessmentId !== assessment.id) {
        return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
      }
      if (attempt.userId && attempt.userId !== actor?.user.id) {
        return err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden"));
      }

      if (attempt.contextMode === "ENROLLED") {
        const access = await this.ensureEnrolledAccess(assessment, actor, attempt.courseId, now);
        if (!access.ok) return access;
        contextMode = "ENROLLED";
      } else {
        const freeAccess = this.ensureFreeAreaAccess(assessment, actor, now);
        if (!freeAccess.ok) return freeAccess;
      }

      const snapIds = attempt.questionSnapshotJson
        .map((item) => String((item as { id?: string }).id ?? ""))
        .filter(Boolean);
      if (input.questionIds && input.questionIds.length > 0) {
        const snapshotSet = new Set(snapIds);
        if (input.questionIds.some((id) => !snapshotSet.has(id))) {
          return err(
            createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed", {
              field: "questionIds",
            }),
          );
        }
      }
      questionIds = snapIds;
    } else if (input.courseId && actor) {
      const access = await this.ensureEnrolledAccess(assessment, actor, input.courseId, now);
      if (!access.ok) return access;
      contextMode = "ENROLLED";
    } else {
      const freeAccess = this.ensureFreeAreaAccess(assessment, actor, now);
      if (!freeAccess.ok) return freeAccess;
    }

    const questions = (await this.repo.findQuestionsByIds(questionIds)).filter((q) => q.isActive);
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
      const attemptId = input.attemptId;
      const essayRows = questions
        .filter((q) => q.questionType === "ESSAY" && (input.answers[q.id] ?? "").trim().length > 0)
        .map((q, idx) => ({
          id: generateUuidV7(now.getTime() + idx),
          attemptId,
          questionId: q.id,
          userId: actor.user.id,
          answerText: (input.answers[q.id] ?? "").trim(),
          status:
            essayMode === "TEACHER_QUEUE"
              ? ("PENDING_REVIEW" as const)
              : ("SELF_ASSESSED" as const),
          now,
        }));

      await this.repo.completeAttemptWithEssayAnswers({
        attemptId,
        answers: input.answers,
        objectiveScorePct: graded.objectiveScorePct,
        passed: graded.passed,
        essayRows,
        now,
      });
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
