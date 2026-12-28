import type { ProductDiscipline } from "@/domain/catalog/types";
import type { VideoProvider } from "@/domain/content/types";
import type { SupportedLocale, UserRole } from "@/domain/identity/types";

export type QuizQuestionType = "MULTIPLE_CHOICE" | "FILL_BLANK";
export type AssignmentSubmissionStatus =
  | "SUBMITTED"
  | "IN_REVIEW"
  | "GRADED"
  | "RESUBMISSION_REQUESTED";

export interface QuizOptionView {
  readonly key: string;
  readonly label: string;
}

export interface QuizQuestionView {
  readonly id: string;
  readonly position: number;
  readonly questionType: QuizQuestionType;
  readonly prompt: string;
  readonly options: readonly QuizOptionView[];
}

export interface QuizQuestionWithAnswer extends QuizQuestionView {
  readonly correctAnswer: string;
  readonly explanation: string;
}

export interface QuizAttemptView {
  readonly id: string;
  readonly scorePct: number;
  readonly passed: boolean;
  readonly submittedAt: Date;
}

export interface QuizView {
  readonly id: string;
  readonly title: string;
  readonly passingScorePct: number;
  readonly questions: readonly QuizQuestionView[];
  readonly latestAttempt: QuizAttemptView | null;
}

export interface LessonAttachmentView {
  readonly id: string;
  readonly lessonId: string;
  readonly title: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
  readonly applyWatermark: boolean;
}

export interface LessonCommentView {
  readonly id: string;
  readonly parentCommentId: string | null;
  readonly authorName: string;
  readonly authorRole: UserRole;
  readonly body: string;
  readonly status?: "VISIBLE" | "HIDDEN" | "FLAGGED";
  readonly answeredByTeacherAt: Date | null;
  readonly createdAt: Date;
}

export interface AssignmentSubmissionView {
  readonly id: string;
  readonly submissionText: string | null;
  readonly attachmentFileName: string | null;
  readonly attachmentMimeType: string | null;
  readonly status: AssignmentSubmissionStatus;
  readonly teacherFeedbackText: string | null;
  readonly grade: string | null;
  readonly submittedAt: Date;
  readonly gradedAt: Date | null;
}

export interface AssignmentView {
  readonly id: string;
  readonly title: string;
  readonly instructions: string;
  readonly allowPdfUpload: boolean;
  readonly allowAudioUpload: boolean;
  readonly latestSubmission: AssignmentSubmissionView | null;
}

export interface LessonSummaryView {
  readonly id: string;
  readonly moduleId: string;
  readonly position: number;
  readonly title: string;
  readonly durationSeconds: number;
  readonly isFreePreview: boolean;
  readonly completed: boolean;
}

export interface LessonDetailView extends LessonSummaryView {
  readonly summary: string;
  readonly contentNotes: string;
  readonly videoProvider: VideoProvider | null;
  readonly videoExternalId: string | null;
  readonly attachments: readonly LessonAttachmentView[];
  readonly quiz: QuizView | null;
  readonly assignment: AssignmentView | null;
  readonly comments: readonly LessonCommentView[];
}

export interface ModuleView {
  readonly id: string;
  readonly position: number;
  readonly title: string;
  readonly lessons: readonly LessonSummaryView[];
}

export interface CertificateRecord {
  readonly id: string;
  readonly verificationCode: string;
  readonly userId: string;
  readonly courseId: string;
  readonly studentNameSnapshot: string;
  /** CPF do aluno (dígitos) no momento da emissão — exigido para emitir (decisão do PO 28/12/2026). */
  readonly studentCpfSnapshot: string | null;
  readonly courseTitleSnapshot: string;
  readonly workloadHours: number;
  readonly issuedAt: Date;
  readonly revokedAt: Date | null;
}

export interface PublicCertificateVerification {
  readonly valid: boolean;
  readonly verificationCode: string;
  readonly studentName: string;
  /** CPF mascarado (`***.***.***-NN`) — a verificação pública nunca expõe o número completo. */
  readonly studentCpfMasked: string | null;
  readonly courseTitle: string;
  readonly workloadHours: number;
  readonly issuedAt: Date;
  readonly issuer: string;
}

export interface EnrolledCourseCardView {
  readonly courseId: string;
  readonly productId: string;
  readonly productSlug: string;
  readonly discipline: ProductDiscipline;
  readonly title: string;
  readonly subtitle: string;
  readonly coverImagePath: string | null;
  readonly workloadHours: number;
  readonly totalLessons: number;
  readonly completedLessons: number;
  readonly progressPct: number;
  readonly nextLessonId: string | null;
  readonly certificate: CertificateRecord | null;
}

export interface StudentDashboardView {
  readonly enrolledCourses: readonly EnrolledCourseCardView[];
  readonly certificates: readonly CertificateRecord[];
  readonly availableLessonCredits: number;
}

export interface CourseWorkspaceView {
  readonly courseId: string;
  readonly productId: string;
  readonly discipline: ProductDiscipline;
  readonly title: string;
  readonly workloadHours: number;
  readonly certificateEnabled: boolean;
  readonly totalLessons: number;
  readonly completedLessons: number;
  readonly progressPct: number;
  readonly certificate: CertificateRecord | null;
  readonly modules: readonly ModuleView[];
  readonly activeLesson: LessonDetailView | null;
  readonly resolvedLocale: SupportedLocale;
}
