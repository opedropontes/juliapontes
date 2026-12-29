import type {
  CreateLessonCommentInput,
  GradeAssignmentSubmissionInput,
  SubmitQuizAttemptInput,
  UpdateLessonProgressInput,
} from "@/application/contracts/lms.contracts";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor, SupportedLocale } from "@/domain/identity/types";
import {
  generateCertificateCode,
  normalizeCertificateCode,
} from "@/domain/lms/certificate-code";
import {
  MAX_WATERMARK_PDF_BYTES,
  validateStudentAttachmentUpload,
} from "@/domain/lms/file-validation";
import { gradeQuizAnswers, type QuizGradeOutcome } from "@/domain/lms/quiz-grading";
import type { SecretCipherPort } from "@/domain/ports/security.ports";
import type {
  AssignmentSubmissionView,
  CertificateRecord,
  CourseWorkspaceView,
  LessonCommentView,
  PublicCertificateVerification,
  StudentDashboardView,
} from "@/domain/lms/types";
import { moderateStudentText } from "@/domain/moderation/content-moderator";
import type { ObjectStoragePort } from "@/domain/ports/content.ports";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { LmsRepositoryPort, PdfProcessorPort } from "@/domain/ports/lms.ports";
import type { PrerequisiteGatePort } from "@/domain/ports/teaching.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";

export type AttachmentDownloadResult =
  | {
      readonly kind: "bytes";
      readonly bytes: Uint8Array;
      readonly contentType: string;
      readonly fileName: string;
    }
  | {
      readonly kind: "signed_url";
      readonly url: string;
    };

export interface LmsServiceDeps {
  readonly repo: LmsRepositoryPort;
  readonly cipher: SecretCipherPort;
  readonly storage: ObjectStoragePort;
  readonly pdfProcessor: PdfProcessorPort;
  readonly clock: ClockPort;
  readonly appUrl: string;
  /**
   * Gate de pré-requisitos do Ensino (M2, `juliapontes#115`): quando presente, o acesso do
   * ALUNO à aula ativa do workspace é bloqueado (`403 PREREQUISITE_NOT_MET`) se houver
   * pré-requisito `blocks_access = true` não concluído. Opcional para não quebrar testes
   * existentes que constroem o serviço sem o gate.
   */
  readonly prerequisiteGate?: PrerequisiteGatePort;
}

/**
 * Casos de uso do módulo `lms` (Clean/Hexagonal).
 * - Toda rota de aula, anexo, quiz, comentário, tarefa e certificado valida `Entitlement` ativo
 *   no PostgreSQL (defesa em profundidade);
 * - PDFs pagos <= 25 MB recebem marca d'água dinâmica com nome/e-mail do aluno via `PdfProcessorPort`;
 * - Uploads de alunos passam por validação estrita de magic bytes e teto de 15 MB (`STRIDE §1.5`);
 * - Correção de tarefas exige `ADMIN` com 2FA verificado via `assertPermission`.
 */
export class LmsService {
  constructor(private readonly deps: LmsServiceDeps) {}

  /**
   * Garante acesso ao conteúdo: `ADMIN` com 2FA ativo ou entitlement ativo em **qualquer**
   * um dos produtos informados (aulas compartilhadas entre cursos — `ADR-0013`).
   */
  private async ensureCourseProductAccess(
    actor: AuthenticatedActor,
    productIdOrIds: string | readonly string[],
  ): Promise<Result<void, AppError>> {
    if (actor.user.role === "ADMIN" && actor.twoFactorVerifiedAt !== null) {
      return ok(undefined);
    }

    const entitled = await this.deps.repo.hasActiveProductEntitlement(
      actor.user.id,
      productIdOrIds,
      this.deps.clock.now(),
    );
    if (!entitled) {
      return err(createAppError("FORBIDDEN", 403, "lms.errors.enrollmentRequired"));
    }

    return ok(undefined);
  }

  async getStudentDashboard(
    actor: AuthenticatedActor | null,
    locale: SupportedLocale,
  ): Promise<Result<StudentDashboardView, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const dashboard = await this.deps.repo.getStudentDashboard(
      auth.data.user.id,
      locale,
      this.deps.clock.now(),
    );
    return ok(dashboard);
  }

  async getCourseWorkspace(
    actor: AuthenticatedActor | null,
    courseId: string,
    requestedLessonId: string | undefined,
    locale: SupportedLocale,
  ): Promise<Result<CourseWorkspaceView, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const productId = await this.deps.repo.findCourseProductId(courseId);
    if (!productId) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.courseNotFound"));
    }

    const access = await this.ensureCourseProductAccess(auth.data, productId);
    if (!access.ok) return access;

    const workspace = await this.deps.repo.getCourseWorkspace({
      courseId,
      userId: auth.data.user.id,
      requestedLessonId,
      locale,
    });
    if (!workspace) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.courseNotFound"));
    }

    // Gate de pré-requisitos (M2, #115): aluno só acessa a aula ativa após concluir os
    // pré-requisitos com `blocks_access = true`. ADMIN/EDITOR (preview) não são bloqueados.
    if (
      this.deps.prerequisiteGate &&
      auth.data.user.role === "STUDENT" &&
      workspace.activeLesson
    ) {
      const unmet = await this.deps.prerequisiteGate.findUnmetBlockingPrerequisites({
        userId: auth.data.user.id,
        entityType: "LESSON",
        entityId: workspace.activeLesson.id,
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

    return ok(workspace);
  }

  async updateLessonProgress(
    actor: AuthenticatedActor | null,
    lessonId: string,
    input: UpdateLessonProgressInput,
    locale: SupportedLocale,
  ): Promise<
    Result<
      {
        readonly completed: boolean;
        readonly completedLessons: number;
        readonly totalLessons: number;
        readonly progressPct: number;
        readonly certificate: CertificateRecord | null;
      },
      AppError
    >
  > {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    // A aula pode estar em vários cursos: prioriza o curso em que o aluno tem matrícula ativa.
    const ownership = await this.deps.repo.findLessonOwnership(lessonId, {
      userId: auth.data.user.id,
      now,
    });
    if (!ownership) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.lessonNotFound"));
    }

    const access = await this.ensureCourseProductAccess(auth.data, ownership.productIds);
    if (!access.ok) return access;

    const counts = await this.deps.repo.upsertLessonProgress({
      id: generateUuidV7(now.getTime()),
      userId: auth.data.user.id,
      lessonId,
      courseId: ownership.courseId,
      completed: input.completed,
      lastPositionSeconds: input.lastPositionSeconds,
      now,
    });

    const progressPct =
      counts.totalLessons > 0
        ? Math.round((counts.completedLessons / counts.totalLessons) * 100)
        : 0;

    let certificate: CertificateRecord | null = null;
    if (counts.totalLessons > 0 && counts.completedLessons >= counts.totalLessons) {
      const certRes = await this.issueOrGetCertificate(auth.data, ownership.courseId, locale);
      if (certRes.ok) {
        certificate = certRes.data;
      }
    }

    return ok(
      Object.freeze({
        completed: input.completed,
        completedLessons: counts.completedLessons,
        totalLessons: counts.totalLessons,
        progressPct,
        certificate,
      }),
    );
  }

  async downloadLessonAttachment(
    actor: AuthenticatedActor | null,
    attachmentId: string,
    locale: SupportedLocale,
  ): Promise<Result<AttachmentDownloadResult, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const att = await this.deps.repo.findAttachmentForAccess(attachmentId, locale);
    if (!att) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.attachmentNotFound"));
    }

    const access = await this.ensureCourseProductAccess(auth.data, att.productIds);
    if (!access.ok) return access;

    const shouldWatermark =
      att.applyWatermark &&
      att.mimeType === "application/pdf" &&
      att.fileSizeBytes <= MAX_WATERMARK_PDF_BYTES;

    if (shouldWatermark) {
      const rawRes = await this.deps.storage.readObjectBytes({
        objectKey: att.r2ObjectKey,
        fallbackTitle: att.title,
      });
      if (!rawRes.ok) return rawRes;

      if (rawRes.data.byteLength <= MAX_WATERMARK_PDF_BYTES) {
        const downloadId = generateUuidV7(this.deps.clock.now().getTime());
        const watermarked = await this.deps.pdfProcessor.applyStudentWatermark({
          sourcePdfBytes: rawRes.data,
          studentName: auth.data.user.name,
          studentEmail: auth.data.user.email,
          downloadId,
          locale,
        });
        if (!watermarked.ok) return watermarked;

        return ok({
          kind: "bytes",
          bytes: watermarked.data,
          contentType: "application/pdf",
          fileName: att.fileName,
        });
      }
    }

    const resolved = await this.deps.storage.resolveFileDownload({
      objectKey: att.r2ObjectKey,
      fileName: att.fileName,
      fallbackTitle: att.title,
      expiresInSeconds: 60,
    });
    if (!resolved.ok) return resolved;

    if (resolved.data.kind === "signed_url") {
      return ok({ kind: "signed_url", url: resolved.data.url });
    }

    return ok({
      kind: "bytes",
      bytes: new Uint8Array(resolved.data.bytes),
      contentType: resolved.data.contentType,
      fileName: resolved.data.fileName,
    });
  }

  async submitQuizAttempt(
    actor: AuthenticatedActor | null,
    quizId: string,
    input: SubmitQuizAttemptInput,
    locale: SupportedLocale,
  ): Promise<Result<QuizGradeOutcome, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const quiz = await this.deps.repo.findQuizForGrading(quizId, locale);
    if (!quiz) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.quizNotFound"));
    }

    const access = await this.ensureCourseProductAccess(auth.data, quiz.productIds);
    if (!access.ok) return access;

    const outcome = gradeQuizAnswers({
      questions: quiz.questions,
      answers: input.answers,
      passingScorePct: quiz.passingScorePct,
    });

    const now = this.deps.clock.now();
    await this.deps.repo.recordQuizAttempt({
      id: generateUuidV7(now.getTime()),
      quizId: quiz.quizId,
      userId: auth.data.user.id,
      answers: input.answers,
      scorePct: outcome.scorePct,
      passed: outcome.passed,
      now,
    });

    return ok(outcome);
  }

  async postLessonComment(
    actor: AuthenticatedActor | null,
    lessonId: string,
    input: CreateLessonCommentInput,
  ): Promise<Result<LessonCommentView, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const ownership = await this.deps.repo.findLessonOwnership(lessonId);
    if (!ownership) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.lessonNotFound"));
    }

    const access = await this.ensureCourseProductAccess(auth.data, ownership.productIds);
    if (!access.ok) return access;

    const now = this.deps.clock.now();
    const isTeacher = auth.data.user.role === "ADMIN" || auth.data.user.role === "EDITOR";
    const trimmedBody = input.body.trim();

    let commentStatus: "VISIBLE" | "FLAGGED" = "VISIBLE";
    if (!isTeacher) {
      const moderation = moderateStudentText(trimmedBody);
      if (moderation.action === "BLOCK_SEVERE") {
        return err(createAppError("VALIDATION_ERROR", 422, "lms.errors.commentBlockedModeration"));
      }
      if (moderation.action === "FLAG_FOR_REVIEW") {
        commentStatus = "FLAGGED";
      }
    }

    return this.deps.repo.createLessonComment({
      id: generateUuidV7(now.getTime()),
      lessonId,
      userId: auth.data.user.id,
      parentCommentId: input.parentCommentId ?? null,
      body: trimmedBody,
      isTeacher,
      status: commentStatus,
      now,
    });
  }

  async submitAssignment(
    actor: AuthenticatedActor | null,
    assignmentId: string,
    input: {
      readonly submissionText?: string | null;
      readonly fileBytes?: Uint8Array | null;
      readonly originalFileName?: string | null;
    },
  ): Promise<Result<AssignmentSubmissionView, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const assignment = await this.deps.repo.findAssignmentForAccess(assignmentId);
    if (!assignment) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.assignmentNotFound"));
    }

    const access = await this.ensureCourseProductAccess(auth.data, assignment.productIds);
    if (!access.ok) return access;

    const cleanText = input.submissionText?.trim() || null;
    const hasFile = Boolean(input.fileBytes && input.fileBytes.byteLength > 0);

    if (!cleanText && !hasFile) {
      return err(createAppError("VALIDATION_ERROR", 400, "lms.errors.submissionEmpty"));
    }

    if (cleanText && cleanText.length > 8000) {
      return err(createAppError("VALIDATION_ERROR", 400, "lms.errors.submissionTooLong"));
    }

    const now = this.deps.clock.now();
    const submissionId = generateUuidV7(now.getTime());

    let attachmentR2Key: string | null = null;
    let attachmentFileName: string | null = null;
    let attachmentMimeType: string | null = null;
    let attachmentSizeBytes: number | null = null;

    if (hasFile && input.fileBytes) {
      const validated = validateStudentAttachmentUpload({
        bytes: input.fileBytes,
        allowPdf: assignment.allowPdfUpload,
        allowAudio: assignment.allowAudioUpload,
      });
      if (!validated.ok) return validated;

      // Nome aleatório UUID no R2 (nunca usa o nome original do cliente no path — STRIDE §1.5)
      attachmentR2Key = `lms-submissions/${assignment.courseId}/${submissionId}.${validated.data.extension}`;
      attachmentMimeType = validated.data.mimeType;
      attachmentSizeBytes = validated.data.sizeBytes;
      attachmentFileName = `tarefa-${submissionId.slice(0, 8)}.${validated.data.extension}`;

      const putRes = await this.deps.storage.putObjectBytes({
        objectKey: attachmentR2Key,
        bytes: input.fileBytes,
        contentType: validated.data.mimeType,
      });
      if (!putRes.ok) return putRes;
    }

    const created = await this.deps.repo.createAssignmentSubmission({
      id: submissionId,
      assignmentId: assignment.assignmentId,
      userId: auth.data.user.id,
      submissionText: cleanText,
      attachmentR2Key,
      attachmentFileName,
      attachmentMimeType,
      attachmentSizeBytes,
      now,
    });

    return ok(created);
  }

  async gradeAssignmentSubmission(
    actor: AuthenticatedActor | null,
    submissionId: string,
    input: GradeAssignmentSubmissionInput,
  ): Promise<Result<AssignmentSubmissionView, AppError>> {
    const auth = assertPermission(actor, "lms:grade_assignments");
    if (!auth.ok) return auth;

    return this.deps.repo.gradeAssignmentSubmission({
      submissionId,
      teacherUserId: auth.data.user.id,
      status: input.status,
      teacherFeedbackText: input.teacherFeedbackText,
      grade: input.grade ?? null,
      now: this.deps.clock.now(),
    });
  }

  async issueOrGetCertificate(
    actor: AuthenticatedActor | null,
    courseId: string,
    locale: SupportedLocale,
  ): Promise<Result<CertificateRecord, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const status = await this.deps.repo.getCourseCompletionStatus(
      auth.data.user.id,
      courseId,
      locale,
    );
    if (!status) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.courseNotFound"));
    }

    const access = await this.ensureCourseProductAccess(auth.data, status.productId);
    if (!access.ok) return access;

    if (!status.certificateEnabled) {
      return err(createAppError("VALIDATION_ERROR", 400, "lms.errors.certificateUnavailable"));
    }

    if (status.totalLessons === 0 || status.completedLessons < status.totalLessons) {
      return err(createAppError("VALIDATION_ERROR", 422, "lms.errors.courseNotCompleted"));
    }

    // CPF obrigatório para emitir o certificado (decisão do PO 28/12/2026): cadastro, checkout ou perfil.
    const encryptedCpf = auth.data.user.cpfCnpjEncrypted ?? null;
    if (!encryptedCpf) {
      return err(createAppError("CPF_REQUIRED", 422, "lms.errors.cpfRequired"));
    }
    const cpfRes = this.deps.cipher.decrypt(encryptedCpf);
    if (!cpfRes.ok) return cpfRes;

    const now = this.deps.clock.now();
    const cert = await this.deps.repo.findOrCreateCertificate({
      id: generateUuidV7(now.getTime()),
      verificationCode: generateCertificateCode(now.getUTCFullYear()),
      userId: auth.data.user.id,
      courseId: status.courseId,
      studentNameSnapshot: auth.data.user.name,
      studentCpfSnapshot: cpfRes.data,
      courseTitleSnapshot: status.courseTitle,
      workloadHours: status.workloadHours,
      now,
    });

    return ok(cert);
  }

  async downloadCertificatePdf(
    actor: AuthenticatedActor | null,
    certificateId: string,
    locale: SupportedLocale,
  ): Promise<Result<{ readonly bytes: Uint8Array; readonly fileName: string }, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const cert = await this.deps.repo.findCertificateById(certificateId);
    if (!cert || cert.revokedAt !== null) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.certificateNotFound"));
    }

    const isAdminWith2fa = actor?.user.role === "ADMIN" && actor.twoFactorVerifiedAt !== null;
    if (cert.userId !== auth.data.user.id && !isAdminWith2fa) {
      return err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden"));
    }

    const verifyPath = locale === "it" ? "/it/certificados" : "/pt/certificados";
    const verificationUrl = `${this.deps.appUrl.replace(/\/+$/u, "")}${verifyPath}/${cert.verificationCode}`;

    const pdfRes = await this.deps.pdfProcessor.generateCertificatePdf({
      verificationCode: cert.verificationCode,
      studentName: cert.studentNameSnapshot,
      studentCpf: cert.studentCpfSnapshot,
      courseTitle: cert.courseTitleSnapshot,
      workloadHours: cert.workloadHours,
      issuedAt: cert.issuedAt,
      verificationUrl,
      locale,
    });
    if (!pdfRes.ok) return pdfRes;

    return ok({
      bytes: pdfRes.data,
      fileName: `certificado-${cert.verificationCode.toLowerCase()}-juliapontes.pdf`,
    });
  }

  async verifyPublicCertificate(
    rawCode: string,
  ): Promise<Result<PublicCertificateVerification, AppError>> {
    const code = normalizeCertificateCode(rawCode);
    if (!/^JP-\d{4}-[A-Z0-9]{6}$/u.test(code)) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.certificateNotFound"));
    }

    const result = await this.deps.repo.verifyCertificateByCode(code);
    if (!result) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.certificateNotFound"));
    }

    return ok(result);
  }
}
