import type { SupportedLocale } from "@/domain/identity/types";
import type {
  AssignmentSubmissionStatus,
  AssignmentSubmissionView,
  CertificateRecord,
  CourseWorkspaceView,
  LessonCommentView,
  PublicCertificateVerification,
  QuizQuestionWithAnswer,
  StudentDashboardView,
} from "@/domain/lms/types";
import type { AppError, Result } from "@/domain/shared/result";

/**
 * Porta hexagonal de processamento de PDFs (`pdf-lib`, `ADR-0001` / `STRIDE §1.5`).
 */
export interface PdfProcessorPort {
  applyStudentWatermark(input: {
    readonly sourcePdfBytes: Uint8Array;
    readonly studentName: string;
    readonly studentEmail: string;
    readonly downloadId: string;
    readonly locale: SupportedLocale;
  }): Promise<Result<Uint8Array, AppError>>;

  generateCertificatePdf(input: {
    readonly verificationCode: string;
    readonly studentName: string;
    readonly studentCpf?: string | null;
    readonly courseTitle: string;
    readonly workloadHours: number;
    readonly issuedAt: Date;
    readonly verificationUrl: string;
    readonly locale: SupportedLocale;
  }): Promise<Result<Uint8Array, AppError>>;
}

export interface AttachmentAccessRecord {
  readonly id: string;
  readonly lessonId: string;
  readonly courseId: string;
  readonly productId: string;
  /** Produtos de todos os cursos que contêm a aula (acesso = entitlement ativo em qualquer um). */
  readonly productIds: readonly string[];
  readonly title: string;
  readonly r2ObjectKey: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
  readonly applyWatermark: boolean;
}

export interface LessonOwnershipRecord {
  readonly lessonId: string;
  readonly courseId: string;
  readonly productId: string;
  /** Produtos de todos os cursos que contêm a aula (acesso = entitlement ativo em qualquer um). */
  readonly productIds: readonly string[];
  readonly isFreePreview: boolean;
}

export interface QuizGradingData {
  readonly quizId: string;
  readonly lessonId: string;
  readonly courseId: string;
  readonly productId: string;
  /** Produtos de todos os cursos que contêm a aula do quiz. */
  readonly productIds: readonly string[];
  readonly passingScorePct: number;
  readonly questions: readonly QuizQuestionWithAnswer[];
}

export interface AssignmentAccessRecord {
  readonly assignmentId: string;
  readonly lessonId: string;
  readonly courseId: string;
  readonly productId: string;
  /** Produtos de todos os cursos que contêm a aula da tarefa. */
  readonly productIds: readonly string[];
  readonly allowPdfUpload: boolean;
  readonly allowAudioUpload: boolean;
}

/**
 * Porta hexagonal de persistência do módulo `lms`.
 */
export interface LmsRepositoryPort {
  /**
   * `true` quando o usuário possui entitlement `ACTIVE` (não expirado) para o produto informado
   * ou para **qualquer** produto da lista (aula compartilhada entre cursos, `ADR-0013`).
   */
  hasActiveProductEntitlement(
    userId: string,
    productIdOrIds: string | readonly string[],
    now: Date,
  ): Promise<boolean>;

  getStudentDashboard(
    userId: string,
    locale: SupportedLocale,
    now: Date,
  ): Promise<StudentDashboardView>;

  findCourseProductId(courseId: string): Promise<string | null>;

  getCourseWorkspace(input: {
    readonly courseId: string;
    readonly userId: string;
    readonly requestedLessonId?: string;
    readonly locale: SupportedLocale;
  }): Promise<CourseWorkspaceView | null>;

  /**
   * Vínculos da aula (via `module_items` `LESSON`) com cursos/produtos. Com `access`, o
   * vínculo primário (`courseId`/`productId`) é o de um curso em que o usuário tem entitlement
   * ativo (fallback: primeiro vínculo por criação do curso); sem `access`, o primeiro vínculo.
   */
  findLessonOwnership(
    lessonId: string,
    access?: { readonly userId: string; readonly now: Date },
  ): Promise<LessonOwnershipRecord | null>;

  upsertLessonProgress(input: {
    readonly id: string;
    readonly userId: string;
    readonly lessonId: string;
    /** Curso cujo progresso é contabilizado (aula pode estar em vários cursos). */
    readonly courseId: string;
    readonly completed: boolean;
    readonly lastPositionSeconds: number;
    readonly now: Date;
  }): Promise<{ readonly completedLessons: number; readonly totalLessons: number }>;

  findAttachmentForAccess(
    attachmentId: string,
    locale: SupportedLocale,
  ): Promise<AttachmentAccessRecord | null>;

  findQuizForGrading(quizId: string, locale: SupportedLocale): Promise<QuizGradingData | null>;

  recordQuizAttempt(input: {
    readonly id: string;
    readonly quizId: string;
    readonly userId: string;
    readonly answers: Readonly<Record<string, string>>;
    readonly scorePct: number;
    readonly passed: boolean;
    readonly now: Date;
  }): Promise<void>;

  createLessonComment(input: {
    readonly id: string;
    readonly lessonId: string;
    readonly userId: string;
    readonly parentCommentId: string | null;
    readonly body: string;
    readonly isTeacher: boolean;
    readonly status?: "VISIBLE" | "HIDDEN" | "FLAGGED";
    readonly now: Date;
  }): Promise<Result<LessonCommentView, AppError>>;

  findAssignmentForAccess(assignmentId: string): Promise<AssignmentAccessRecord | null>;

  createAssignmentSubmission(input: {
    readonly id: string;
    readonly assignmentId: string;
    readonly userId: string;
    readonly submissionText: string | null;
    readonly attachmentR2Key: string | null;
    readonly attachmentFileName: string | null;
    readonly attachmentMimeType: string | null;
    readonly attachmentSizeBytes: number | null;
    readonly now: Date;
  }): Promise<AssignmentSubmissionView>;

  gradeAssignmentSubmission(input: {
    readonly submissionId: string;
    readonly teacherUserId: string;
    readonly status: Extract<AssignmentSubmissionStatus, "GRADED" | "RESUBMISSION_REQUESTED">;
    readonly teacherFeedbackText: string;
    readonly grade: string | null;
    readonly now: Date;
  }): Promise<Result<AssignmentSubmissionView, AppError>>;

  getCourseCompletionStatus(
    userId: string,
    courseId: string,
    locale: SupportedLocale,
  ): Promise<{
    readonly courseId: string;
    readonly productId: string;
    readonly courseTitle: string;
    readonly workloadHours: number;
    readonly certificateEnabled: boolean;
    readonly totalLessons: number;
    readonly completedLessons: number;
  } | null>;

  findOrCreateCertificate(input: {
    readonly id: string;
    readonly verificationCode: string;
    readonly userId: string;
    readonly courseId: string;
    readonly studentNameSnapshot: string;
    readonly studentCpfSnapshot: string | null;
    readonly courseTitleSnapshot: string;
    readonly workloadHours: number;
    readonly now: Date;
  }): Promise<CertificateRecord>;

  findCertificateById(certificateId: string): Promise<CertificateRecord | null>;

  verifyCertificateByCode(code: string): Promise<PublicCertificateVerification | null>;
}
