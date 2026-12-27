"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { VideoPlayerFrame } from "@/components/editorial/VideoPlayerFrame";
import { AssessmentRunner } from "@/components/lms/AssessmentRunner";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import { validateFormOnSubmit } from "@/components/ui/form-validation";
import { useFieldValidation } from "@/components/ui/use-field-validation";
import type { SupportedLocale } from "@/domain/identity/types";
import type { QuizGradeOutcome } from "@/domain/lms/quiz-grading";
import type {
  AssignmentSubmissionStatus,
  AssignmentSubmissionView,
  CertificateRecord,
  CourseWorkspaceView,
  LessonCommentView,
} from "@/domain/lms/types";
import type { HydratedModuleItem } from "@/infrastructure/lms/module-items.repository";
import { Link, useRouter } from "@/i18n/navigation";

export interface CourseWorkspaceClientProps {
  readonly locale: SupportedLocale;
  readonly workspace: CourseWorkspaceView;
  readonly moduleItems?: Readonly<Record<string, readonly HydratedModuleItem[]>>;
}

export function CourseWorkspaceClient({
  locale,
  workspace,
  moduleItems = {},
}: CourseWorkspaceClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const lesson = workspace.activeLesson;
  const [activeAssessmentItem, setActiveAssessmentItem] = useState<HydratedModuleItem | null>(null);

  const [completed, setCompleted] = useState<boolean>(lesson?.completed ?? false);
  const [completedLessons, setCompletedLessons] = useState<number>(workspace.completedLessons);
  const [totalLessons] = useState<number>(workspace.totalLessons);
  const [progressPct, setProgressPct] = useState<number>(workspace.progressPct);
  const [certificate, setCertificate] = useState<CertificateRecord | null>(workspace.certificate);

  const [togglingProgress, setTogglingProgress] = useState(false);
  const [issuingCert, setIssuingCert] = useState(false);

  // Quiz state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizOutcome, setQuizOutcome] = useState<QuizGradeOutcome | null>(null);

  // Assignment state
  const [submissionText, setSubmissionText] = useState("");
  const [submissionFile, setSubmissionFile] = useState<File | null>(null);
  const [submittingAssignment, setSubmittingAssignment] = useState(false);
  const [latestSubmission, setLatestSubmission] = useState<AssignmentSubmissionView | null>(
    lesson?.assignment?.latestSubmission ?? null,
  );
  const [assignmentSentNow, setAssignmentSentNow] = useState(false);

  // Comments state
  const validation = useFieldValidation();
  const [comments, setComments] = useState<readonly LessonCommentView[]>(lesson?.comments ?? []);
  const [commentBody, setCommentBody] = useState("");
  const [commentFormKey, setCommentFormKey] = useState(0);
  const [commentPostedNow, setCommentPostedNow] = useState(false);
  const [commentFlaggedNotice, setCommentFlaggedNotice] = useState(false);
  const [postingComment, setPostingComment] = useState(false);

  const [errorKey, setErrorKey] = useState<string | null>(null);

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  const assignmentStatusLabel = (status: AssignmentSubmissionStatus): string => {
    switch (status) {
      case "SUBMITTED":
        return t("lms.assignmentStatusSubmitted");
      case "IN_REVIEW":
        return t("lms.assignmentStatusInReview");
      case "GRADED":
        return t("lms.assignmentStatusGraded");
      case "RESUBMISSION_REQUESTED":
        return t("lms.assignmentStatusResubmit");
    }
  };

  async function handleToggleProgress() {
    if (!lesson) return;
    setTogglingProgress(true);
    setErrorKey(null);
    const nextCompleted = !completed;
    try {
      const response = await fetch(`/api/lms/lessons/${lesson.id}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          completed: nextCompleted,
          lastPositionSeconds: nextCompleted ? lesson.durationSeconds : 0,
        }),
      });
      const data = (await response.json()) as {
        readonly completed?: boolean;
        readonly completedLessons?: number;
        readonly progressPct?: number;
        readonly certificate?: CertificateRecord | null;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }

      setCompleted(Boolean(data.completed));
      if (typeof data.completedLessons === "number") setCompletedLessons(data.completedLessons);
      if (typeof data.progressPct === "number") setProgressPct(data.progressPct);
      if (data.certificate) setCertificate(data.certificate);
      router.refresh();
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setTogglingProgress(false);
    }
  }

  async function handleIssueCertificate() {
    setIssuingCert(true);
    setErrorKey(null);
    try {
      const response = await fetch(`/api/lms/courses/${workspace.courseId}/certificate`, {
        method: "POST",
      });
      const data = (await response.json()) as {
        readonly certificate?: CertificateRecord;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok || !data.certificate) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }
      setCertificate(data.certificate);
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setIssuingCert(false);
    }
  }

  async function handleQuizSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lesson?.quiz) return;
    if (!validateFormOnSubmit(event.currentTarget)) return;

    setSubmittingQuiz(true);
    setErrorKey(null);
    try {
      const response = await fetch(`/api/lms/quizzes/${lesson.quiz.id}/attempts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept-Language": locale === "it" ? "it" : "pt-BR",
        },
        body: JSON.stringify({ answers: quizAnswers }),
      });
      const data = (await response.json()) as {
        readonly result?: QuizGradeOutcome;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok || !data.result) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }
      setQuizOutcome(data.result);
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setSubmittingQuiz(false);
    }
  }

  async function handleAssignmentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lesson?.assignment) return;

    setSubmittingAssignment(true);
    setErrorKey(null);
    setAssignmentSentNow(false);
    try {
      const formData = new FormData();
      if (submissionText.trim().length > 0) {
        formData.set("submissionText", submissionText.trim());
      }
      if (submissionFile) {
        formData.set("file", submissionFile);
      }

      const response = await fetch(`/api/lms/assignments/${lesson.assignment.id}/submissions`, {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as {
        readonly submission?: AssignmentSubmissionView;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok || !data.submission) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }

      setLatestSubmission(data.submission);
      setAssignmentSentNow(true);
      setSubmissionText("");
      setSubmissionFile(null);
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setSubmittingAssignment(false);
    }
  }

  async function handleCommentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lesson) return;
    const form = event.currentTarget;
    if (!validation.validateSubmit(form)) return;

    setPostingComment(true);
    setErrorKey(null);
    setCommentPostedNow(false);
    try {
      const response = await fetch(`/api/lms/lessons/${lesson.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: commentBody.trim() }),
      });
      const data = (await response.json()) as {
        readonly comment?: LessonCommentView;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok || !data.comment) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }
      if (data.comment.status === "FLAGGED") {
        form.reset();
        setCommentBody("");
        setCommentFormKey((prev) => prev + 1);
        setCommentPostedNow(true);
        setCommentFlaggedNotice(true);
        return;
      }
      setComments((prev) => [...prev, data.comment!]);
      form.reset();
      setCommentBody("");
      setCommentFormKey((prev) => prev + 1);
      setCommentFlaggedNotice(false);
      setCommentPostedNow(true);
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setPostingComment(false);
    }
  }

  const durationMinutes = lesson ? Math.max(1, Math.round(lesson.durationSeconds / 60)) : 0;

  return (
    <div className="flex flex-col gap-8">
      {/* Topo do curso + barra de progresso */}
      <div className="flex flex-col gap-3 border-b border-[var(--color-hairline)] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/aluno"
            className="text-xs font-medium text-[var(--color-secondary)] hover:text-[var(--color-brand-primary)]"
          >
            ← {t("lms.backToDashboard")}
          </Link>
          <Link
            href={`/aluno/tutor?produto=${workspace.productId}`}
            className="rounded-[var(--radius-sm)] border border-[var(--color-brand-secondary)]/30 bg-[var(--color-brand-secondary)]/10 px-3 py-1.5 text-xs font-medium text-[var(--color-brand-secondary)] hover:bg-[var(--color-brand-secondary)]/15"
          >
            {t("aiTutor.askTutorFromLesson")} →
          </Link>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-[family-name:var(--font-serif)] text-3xl font-medium text-[var(--color-primary)]">
              {workspace.title}
            </h1>
            <p className="mt-1 text-xs text-[var(--color-secondary)] tabular-nums">
              {t("lms.progressLabel", {
                completed: completedLessons,
                total: totalLessons,
                pct: progressPct,
              })}
            </p>
          </div>
          <div className="w-full max-w-[260px]">
            <progress
              max={100}
              value={progressPct}
              aria-label={workspace.title}
              className="h-2.5 w-full overflow-hidden rounded-full accent-[var(--color-brand-primary)]"
            />
          </div>
        </div>

        {progressPct >= 100 && workspace.certificateEnabled ? (
          <EditorialCallout tone="success" role="status">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{t("lms.certificateReadyTitle")}</p>
                <p className="mt-0.5 text-xs">{t("lms.certificateReadyBody")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {certificate ? (
                  <>
                    <a
                      href={`/api/lms/certificates/${certificate.id}/pdf?locale=${locale}`}
                      className="rounded-[var(--radius-sm)] bg-[var(--color-brand-secondary)] px-3.5 py-2 text-xs font-medium text-[var(--color-onbrand)]"
                    >
                      {t("lms.downloadCertificatePdf")}
                    </a>
                    <Link
                      href={`/certificados/${certificate.verificationCode}`}
                      className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-3.5 py-2 text-xs font-medium text-[var(--color-primary)]"
                    >
                      {t("lms.verifyCertificateLink")}
                    </Link>
                  </>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    loading={issuingCert}
                    loadingText={t("lms.issuingCertificate")}
                    onClick={() => void handleIssueCertificate()}
                  >
                    {t("lms.issueCertificateCta")}
                  </Button>
                )}
              </div>
            </div>
          </EditorialCallout>
        ) : null}
      </div>

      {errorKey ? (
        <EditorialCallout tone="danger" role="alert">
          {translateKey(errorKey)}
        </EditorialCallout>
      ) : null}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Coluna principal de estudo */}
        <div className="flex flex-col gap-8 lg:col-span-8">
          {activeAssessmentItem && activeAssessmentItem.assessmentId ? (
            <section className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-hairline)] pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-brand-primary)]">
                    {activeAssessmentItem.itemType === "QUIZ"
                      ? "Quiz"
                      : locale === "it"
                        ? "Lista di esercizi"
                        : "Lista de exercícios"}
                  </p>
                  <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
                    {locale === "it" ? activeAssessmentItem.titleIt : activeAssessmentItem.titlePt}
                  </h2>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveAssessmentItem(null)}
                >
                  ← {locale === "it" ? "Torna alla lezione" : "Voltar para a aula"}
                </Button>
              </div>
              <AssessmentRunner
                assessmentId={activeAssessmentItem.assessmentId}
                courseId={workspace.courseId}
                locale={locale}
              />
            </section>
          ) : lesson ? (
            <>
              {lesson.videoExternalId ? (
                <VideoPlayerFrame
                  videoExternalId={lesson.videoExternalId}
                  title={lesson.title}
                  coverImagePath="/images/editorial/study-corner.jpg"
                  durationLabel={t("lms.durationMinutes", { minutes: durationMinutes })}
                />
              ) : null}

              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-hairline)] pb-6">
                <div>
                  <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
                    {lesson.title}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-[var(--color-secondary)]">
                    {lesson.summary}
                  </p>
                </div>

                <Button
                  type="button"
                  variant={completed ? "outline" : "primary"}
                  loading={togglingProgress}
                  loadingText={t("lms.updatingProgress")}
                  onClick={() => void handleToggleProgress()}
                >
                  {completed ? t("lms.markIncomplete") : t("lms.markComplete")}
                </Button>
              </div>

              {/* Notas de estudo */}
              <section className="flex flex-col gap-2">
                <h3 className="font-[family-name:var(--font-serif)] text-lg font-medium text-[var(--color-primary)]">
                  {t("lms.lessonNotesTitle")}
                </h3>
                <p className="text-sm leading-7 text-[var(--color-primary)]">
                  {lesson.contentNotes}
                </p>
              </section>

              {/* Materiais de apoio (PDFs personalizados) */}
              {lesson.attachments.length > 0 ? (
                <section className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
                  <h3 className="font-[family-name:var(--font-serif)] text-lg font-medium text-[var(--color-primary)]">
                    {t("lms.attachmentsTitle")}
                  </h3>
                  <ul className="divide-y divide-[var(--color-hairline)]">
                    {lesson.attachments.map((att) => (
                      <li
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div>
                          <p className="text-sm font-medium text-[var(--color-primary)]">
                            {att.title}
                          </p>
                          {att.applyWatermark ? (
                            <p className="text-xs text-[var(--color-secondary)]">
                              {t("lms.watermarkNotice")}
                            </p>
                          ) : null}
                        </div>
                        <a
                          href={`/api/lms/attachments/${att.id}/download?locale=${locale}`}
                          className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                        >
                          {t("lms.downloadAttachment")} ↓
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {/* Quiz interativo */}
              {lesson.quiz ? (
                <section className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
                      {lesson.quiz.title}
                    </h3>
                    <span className="text-xs text-[var(--color-secondary)]">
                      {t("lms.quizPassingHint", { pct: lesson.quiz.passingScorePct })}
                    </span>
                  </div>

                  {lesson.quiz.latestAttempt && !quizOutcome ? (
                    <p className="text-xs font-medium text-[var(--color-brand-secondary)] tabular-nums">
                      {t("lms.quizLastScore", { score: lesson.quiz.latestAttempt.scorePct })}
                    </p>
                  ) : null}

                  <form
                    noValidate
                    onSubmit={(e) => void handleQuizSubmit(e)}
                    className="flex flex-col gap-5"
                  >
                    {lesson.quiz.questions.map((q) => {
                      const feedback = quizOutcome?.breakdown.find((b) => b.questionId === q.id);
                      return (
                        <fieldset
                          key={q.id}
                          className="flex flex-col gap-2.5 border-b border-[var(--color-hairline)] pb-4 last:border-b-0"
                        >
                          <legend className="text-sm font-medium text-[var(--color-primary)]">
                            {q.position}. {q.prompt}
                          </legend>

                          {q.questionType === "MULTIPLE_CHOICE" ? (
                            <div className="flex flex-col gap-2 pt-1">
                              {q.options.map((opt) => (
                                <label
                                  key={opt.key}
                                  className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] px-3.5 py-2 text-sm text-[var(--color-primary)] has-[:checked]:border-[var(--color-brand-primary)]"
                                >
                                  <input
                                    type="radio"
                                    name={`q-${q.id}`}
                                    value={opt.key}
                                    required
                                    checked={quizAnswers[q.id] === opt.key}
                                    onChange={() =>
                                      setQuizAnswers((prev) => ({ ...prev, [q.id]: opt.key }))
                                    }
                                    className="h-4 w-4 accent-[var(--color-brand-primary)]"
                                  />
                                  <span>{opt.label}</span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <input
                              type="text"
                              name={`q-${q.id}`}
                              required
                              placeholder={t("lms.quizAnswerPlaceholder")}
                              value={quizAnswers[q.id] ?? ""}
                              onChange={(e) =>
                                setQuizAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              className="jp-input mt-1"
                            />
                          )}

                          {feedback ? (
                            <p
                              className={
                                feedback.correct
                                  ? "text-xs font-medium text-[var(--color-success-text)]"
                                  : "text-xs font-medium text-[var(--color-danger-text)]"
                              }
                            >
                              {feedback.correct ? "✓ " : "× "}
                              {feedback.explanation}
                            </p>
                          ) : null}
                        </fieldset>
                      );
                    })}

                    {quizOutcome ? (
                      <EditorialCallout
                        tone={quizOutcome.passed ? "success" : "warning"}
                        role="status"
                      >
                        <p className="font-semibold tabular-nums">
                          {t("lms.quizScoreResult", {
                            score: quizOutcome.scorePct,
                            correct: quizOutcome.correctCount,
                            total: quizOutcome.totalQuestions,
                          })}{" "}
                          ·{" "}
                          {quizOutcome.passed
                            ? t("lms.quizPassedBadge")
                            : t("lms.quizRetryBadge")}
                        </p>
                      </EditorialCallout>
                    ) : null}

                    <div>
                      <Button
                        type="submit"
                        loading={submittingQuiz}
                        loadingText={t("lms.quizSubmitting")}
                      >
                        {t("lms.quizSubmit")}
                      </Button>
                    </div>
                  </form>
                </section>
              ) : null}

              {/* Tarefa prática (redação / PDF / áudio) */}
              {lesson.assignment ? (
                <section className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
                  <h3 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
                    {lesson.assignment.title}
                  </h3>
                  <p className="text-sm leading-6 text-[var(--color-secondary)]">
                    {lesson.assignment.instructions}
                  </p>

                  {assignmentSentNow ? (
                    <EditorialCallout tone="success" role="status">
                      {t("lms.assignmentSentNotice")}
                    </EditorialCallout>
                  ) : null}

                  {latestSubmission ? (
                    <div className="flex flex-col gap-2 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4 text-sm">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-brand-secondary)]">
                        {assignmentStatusLabel(latestSubmission.status)}
                      </p>
                      {latestSubmission.submissionText ? (
                        <p className="whitespace-pre-wrap text-[var(--color-primary)]">
                          {latestSubmission.submissionText}
                        </p>
                      ) : null}
                      {latestSubmission.attachmentFileName ? (
                        <p className="text-xs text-[var(--color-secondary)]">
                          {latestSubmission.attachmentFileName}
                        </p>
                      ) : null}
                      {latestSubmission.teacherFeedbackText ? (
                        <div className="mt-2 border-t border-[var(--color-hairline)] pt-3">
                          <p className="text-xs font-semibold text-[var(--color-brand-primary)]">
                            {t("lms.teacherFeedbackTitle")}
                            {latestSubmission.grade ? ` · ${t("lms.gradeLabel")}: ${latestSubmission.grade}` : ""}
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--color-primary)]">
                            {latestSubmission.teacherFeedbackText}
                          </p>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <form
                    noValidate
                    onSubmit={(e) => void handleAssignmentSubmit(e)}
                    className="flex flex-col gap-4"
                  >
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="assignment-text"
                        className="text-sm font-medium text-[var(--color-primary)]"
                      >
                        {t("lms.assignmentTextLabel")}
                      </label>
                      <textarea
                        id="assignment-text"
                        name="submissionText"
                        rows={4}
                        placeholder={t("lms.assignmentTextPlaceholder")}
                        value={submissionText}
                        onChange={(e) => setSubmissionText(e.target.value)}
                        className="jp-input"
                      />
                    </div>

                    {lesson.assignment.allowPdfUpload || lesson.assignment.allowAudioUpload ? (
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="assignment-file"
                          className="text-xs font-medium text-[var(--color-secondary)]"
                        >
                          {t("lms.assignmentFileLabel")}
                        </label>
                        <input
                          id="assignment-file"
                          name="file"
                          type="file"
                          accept=".pdf,audio/*"
                          onChange={(e) => setSubmissionFile(e.target.files?.[0] ?? null)}
                          className="text-xs text-[var(--color-primary)]"
                        />
                      </div>
                    ) : null}

                    <div>
                      <Button
                        type="submit"
                        loading={submittingAssignment}
                        loadingText={t("lms.assignmentSubmitting")}
                      >
                        {t("lms.assignmentSubmit")}
                      </Button>
                    </div>
                  </form>
                </section>
              ) : null}

              {/* Dúvidas da aula (renderização em texto plano segura contra XSS) */}
              <section className="flex flex-col gap-4 border-t border-[var(--color-hairline)] pt-6">
                <h3 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
                  {t("lms.commentsTitle")}
                </h3>

                {commentPostedNow ? (
                  <EditorialCallout
                    tone={commentFlaggedNotice ? "info" : "success"}
                    role="status"
                  >
                    {commentFlaggedNotice ? t("lms.commentPendingReview") : t("lms.commentSuccess")}
                  </EditorialCallout>
                ) : null}

                <form
                  key={commentFormKey}
                  {...validation.formProps}
                  noValidate
                  onSubmit={(e) => void handleCommentSubmit(e)}
                  className="flex flex-col gap-3"
                >
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="lesson-comment-body"
                      className="text-sm font-medium text-[var(--color-primary)]"
                    >
                      {t("lms.commentLabel")}
                    </label>
                    <textarea
                      id="lesson-comment-body"
                      name="body"
                      rows={3}
                      required
                      minLength={2}
                      maxLength={2000}
                      placeholder={t("lms.commentPlaceholder")}
                      aria-invalid={validation.ariaInvalid("lesson-comment-body")}
                      aria-describedby={validation.describedBy(
                        "lesson-comment-body",
                        "lesson-comment-error",
                      )}
                      value={commentBody}
                      onChange={(e) => {
                        setCommentBody(e.target.value);
                        if (commentPostedNow) setCommentPostedNow(false);
                      }}
                      className="jp-input"
                    />
                    <FieldError
                      id="lesson-comment-error"
                      message={t("forms.validation.commentInvalid")}
                    />
                  </div>
                  <div>
                    <Button
                      type="submit"
                      variant="outline"
                      loading={postingComment}
                      loadingText={t("lms.commentSubmitting")}
                    >
                      {t("lms.commentSubmit")}
                    </Button>
                  </div>
                </form>

                {comments.length === 0 ? (
                  <p className="text-xs text-[var(--color-secondary)]">{t("lms.commentsEmpty")}</p>
                ) : (
                  <ul className="divide-y divide-[var(--color-hairline)] rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)]">
                    {comments.map((c) => (
                      <li key={c.id} className="flex flex-col gap-1 p-4">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-[var(--color-primary)]">
                            {c.authorName}
                          </span>
                          {c.authorRole === "ADMIN" || c.authorRole === "EDITOR" ? (
                            <span className="rounded-full bg-[var(--color-brand-primary)]/12 px-2 py-0.5 font-semibold text-[var(--color-brand-primary)]">
                              {t("lms.teacherBadge")}
                            </span>
                          ) : null}
                        </div>
                        <p className="whitespace-pre-wrap text-sm leading-6 text-[var(--color-primary)]">
                          {c.body}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </div>

        {/* Barra lateral de módulos e aulas */}
        <aside className="flex flex-col gap-4 lg:col-span-4">
          <div className="rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
            <h2 className="font-[family-name:var(--font-serif)] text-lg font-medium text-[var(--color-primary)]">
              {t("lms.modulesTitle")}
            </h2>

            <div className="mt-4 flex flex-col gap-5">
              {workspace.modules.map((mod) => (
                <div key={mod.id} className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
                    {mod.title}
                  </h3>
                  <ul className="flex flex-col gap-1">
                    {mod.lessons.map((item) => {
                      const isActive = !activeAssessmentItem && item.id === lesson?.id;
                      const isDone = isActive ? completed : item.completed;
                      return (
                        <li key={item.id}>
                          <Link
                            href={`/aluno/cursos/${workspace.courseId}?aula=${item.id}`}
                            onClick={() => setActiveAssessmentItem(null)}
                            aria-current={isActive ? "page" : undefined}
                            className={
                              isActive
                                ? "flex items-start justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--color-subtle)] px-3 py-2.5 text-xs font-semibold text-[var(--color-brand-primary)]"
                                : "flex items-start justify-between gap-2 rounded-[var(--radius-sm)] px-3 py-2.5 text-xs text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                            }
                          >
                            <span>{item.title}</span>
                            <span className="shrink-0 tabular-nums text-[var(--color-success-text)]">
                              {isDone ? "✓" : `${Math.max(1, Math.round(item.durationSeconds / 60))}m`}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                    {(moduleItems[mod.id] ?? [])
                      .filter((mi) => mi.itemType !== "LESSON")
                      .map((mi) => {
                        const title = locale === "it" ? mi.titleIt : mi.titlePt;
                        if (mi.itemType === "MATERIAL" && mi.materialId) {
                          return (
                            <li key={mi.id}>
                              <a
                                href={`/api/free-resources/${mi.materialId}/download?locale=${locale}`}
                                className="flex items-start justify-between gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                              >
                                <span>{title}</span>
                                <span className="shrink-0 rounded bg-[var(--color-subtle)] px-1.5 py-0.5 text-[10px] font-medium">
                                  {locale === "it" ? "Materiale" : "Material"}
                                </span>
                              </a>
                            </li>
                          );
                        }
                        const isSelected = activeAssessmentItem?.id === mi.id;
                        return (
                          <li key={mi.id}>
                            <button
                              type="button"
                              onClick={() => setActiveAssessmentItem(mi)}
                              className={
                                isSelected
                                  ? "flex w-full cursor-pointer items-start justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--color-subtle)] px-3 py-2 text-left text-xs font-semibold text-[var(--color-brand-primary)]"
                                  : "flex w-full cursor-pointer items-start justify-between gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-left text-xs text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                              }
                            >
                              <span>{title}</span>
                              <span className="shrink-0 rounded bg-[var(--color-info-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-brand-accent)]">
                                {mi.itemType === "QUIZ" ? "Quiz" : locale === "it" ? "Lista" : "Lista"}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
