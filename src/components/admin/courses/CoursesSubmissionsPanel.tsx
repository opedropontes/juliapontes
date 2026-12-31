"use client";

import { useTranslations } from "next-intl";
import { useTranslateKey } from "@/i18n/translate-key";
import { useState, type Dispatch, type SetStateAction } from "react";
import { EmptyStateCard, useAdminToast } from "@/components/admin/ui";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { AdminSubmissionQueueItem } from "@/domain/admin/types";
import type { AdminEssayQueueItem } from "@/domain/assessments/types";
import type { SupportedLocale } from "@/domain/identity/types";

export interface CoursesSubmissionsPanelProps {
  readonly locale: SupportedLocale;
  readonly submissions: readonly AdminSubmissionQueueItem[];
  readonly setSubmissions: Dispatch<SetStateAction<readonly AdminSubmissionQueueItem[]>>;
  readonly essays: readonly AdminEssayQueueItem[];
  readonly setEssays: Dispatch<SetStateAction<readonly AdminEssayQueueItem[]>>;
}

/**
 * Aba "Fila de Correções" de `/admin/cursos` (ADMIN): fila de entregas de disciplinas
 * (nota + feedback) e redações (nota + feedback), com recarga da fila após salvar.
 *
 * @param props Entregas e redações + setters e locale.
 * @returns Seção com a fila de correções.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CoursesSubmissionsPanel locale={locale} submissions={submissions} setSubmissions={setSubmissions} essays={essays} setEssays={setEssays} />
 */
export function CoursesSubmissionsPanel({
  locale,
  submissions,
  setSubmissions,
  essays,
  setEssays,
}: CoursesSubmissionsPanelProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [gradeMap, setGradeMap] = useState<Record<string, string>>({});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [essayGradeMap, setEssayGradeMap] = useState<Record<string, string>>({});
  const [essayFeedbackMap, setEssayFeedbackMap] = useState<Record<string, string>>({});

  function submissionStatusLabel(status: string): string {
    switch (status) {
      case "SUBMITTED":
        return t("adminStudio.enums.submissionStatus.SUBMITTED");
      case "GRADED":
        return t("adminStudio.enums.submissionStatus.GRADED");
      case "RESUBMISSION_REQUESTED":
        return t("adminStudio.enums.submissionStatus.RESUBMISSION_REQUESTED");
      default:
        return status;
    }
  }

  async function handleGradeSubmission(
    submissionId: string,
    status: "GRADED" | "RESUBMISSION_REQUESTED",
  ) {
    const teacherFeedbackText = (feedbackMap[submissionId] ?? "").trim();
    if (teacherFeedbackText.length < 2) {
      pushToast({ tone: "error", title: t("adminStudio.submissionFeedbackLabel") });
      return;
    }

    const res = await fetch(`/api/lms/submissions/${submissionId}/grade`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        teacherFeedbackText,
        grade: (gradeMap[submissionId] ?? "").trim() || null,
      }),
    });
    const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
    if (!res.ok) {
      pushToast({
        tone: "error",
        title: translateKey(data.error?.messageKey ?? "errors.generic"),
      });
      return;
    }
    const listRes = await fetch(`/api/admin/submissions?locale=${locale}`, { cache: "no-store" });
    if (listRes.ok) {
      const listData = (await listRes.json()) as {
        readonly submissions?: readonly AdminSubmissionQueueItem[];
      };
      setSubmissions(listData.submissions ?? []);
    }
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  async function handleGradeEssay(answerId: string) {
    const teacherFeedbackText = (essayFeedbackMap[answerId] ?? "").trim();
    if (teacherFeedbackText.length < 2) {
      pushToast({ tone: "error", title: t("adminStudio.submissionFeedbackLabel") });
      return;
    }
    const res = await fetch(`/api/admin/essays/${answerId}/grade`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grade: (essayGradeMap[answerId] ?? "").trim() || null,
        teacherFeedbackText,
      }),
    });
    if (!res.ok) {
      pushToast({ tone: "error", title: t("errors.generic") });
      return;
    }
    setEssays((prev) =>
      prev.map((item) =>
        item.id === answerId
          ? {
              ...item,
              status: "GRADED" as const,
              grade: (essayGradeMap[answerId] ?? "").trim() || null,
              teacherFeedbackText,
            }
          : item,
      ),
    );
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  return (
        <section className="jp-bento-card overflow-hidden">
          {submissions.length === 0 ? (
            <EmptyStateCard
              icon={<CheckCircle2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.submissionsEmpty")}
              description={t("adminStudio.dashboard.attentionSubmissionsZero")}
            />
          ) : (
            <ul className="divide-y divide-[var(--color-hairline)]">
              {submissions.map((sub) => (
                <li key={sub.id} className="flex flex-col gap-4 p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-meta font-semibold uppercase tracking-[0.07em] text-[var(--color-brand-secondary)]">
                        {sub.courseTitle}
                      </p>
                      <h2 className="text-block font-semibold text-[var(--color-primary)]">
                        {sub.studentName} · {sub.assignmentTitle}
                      </h2>
                      <p className="text-meta text-[var(--color-secondary)]">{sub.studentEmail}</p>
                    </div>
                    <span
                      className={`rounded-pill px-2.5 py-0.5 text-meta font-semibold ${
                        sub.status === "GRADED"
                          ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                          : sub.status === "RESUBMISSION_REQUESTED"
                            ? "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
                            : "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]"
                      }`}
                    >
                      {submissionStatusLabel(sub.status)}
                    </span>
                  </div>

                  {sub.submissionText ? (
                    <blockquote className="max-w-[70ch] border-l-2 border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 py-2 pl-4 pr-3 text-body leading-relaxed text-[var(--admin-text)]">
                      {sub.submissionText}
                    </blockquote>
                  ) : null}

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-[180px_minmax(0,1fr)]">
                    <div className="flex flex-col gap-1">
                      <label htmlFor={`grade-${sub.id}`} className="text-meta font-medium text-[var(--color-secondary)]">
                        {t("adminStudio.submissionGradeLabel")}
                      </label>
                      <input
                        id={`grade-${sub.id}`}
                        type="text"
                        value={gradeMap[sub.id] ?? sub.grade ?? ""}
                        onChange={(e) => setGradeMap((p) => ({ ...p, [sub.id]: e.target.value }))}
                        className="jp-input"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor={`fb-${sub.id}`} className="text-meta font-medium text-[var(--color-secondary)]">
                        {t("adminStudio.submissionFeedbackLabel")}
                      </label>
                      <input
                        id={`fb-${sub.id}`}
                        type="text"
                        value={feedbackMap[sub.id] ?? sub.teacherFeedbackText ?? ""}
                        onChange={(e) => setFeedbackMap((p) => ({ ...p, [sub.id]: e.target.value }))}
                        className="jp-input"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-control-lg"
                      onClick={() => void handleGradeSubmission(sub.id, "GRADED")}
                    >
                      {t("adminStudio.submissionApproveCta")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-control-lg"
                      onClick={() => void handleGradeSubmission(sub.id, "RESUBMISSION_REQUESTED")}
                    >
                      {t("adminStudio.submissionResubmitCta")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {essays.length > 0 ? (
            <div className="border-t border-[var(--admin-border)]">
              <div className="border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 px-5 py-3">
                <h2 className="text-body font-semibold text-[var(--admin-text)]">
                  {t("adminStudio.essayQueue.title")} ({essays.length})
                </h2>
              </div>
              <ul className="divide-y divide-[var(--admin-border)]">
                {essays.map((item) => (
                  <li key={item.id} className="flex flex-col gap-3 p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-meta font-semibold uppercase tracking-[0.06em] text-[var(--admin-positive)]">
                          {item.assessmentTitle}
                        </p>
                        <p className="text-body font-semibold text-[var(--admin-text)]">
                          {item.studentName} · {item.questionPrompt}
                        </p>
                        <p className="text-meta text-[var(--admin-text-muted)]">{item.studentEmail}</p>
                      </div>
                      <span
                        className={`rounded-pill px-2.5 py-0.5 text-meta font-semibold ${
                          item.status === "GRADED"
                            ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                            : "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]"
                        }`}
                      >
                        {item.status === "GRADED"
                          ? t("adminStudio.enums.submissionStatus.GRADED")
                          : t("adminStudio.enums.submissionStatus.SUBMITTED")}
                      </span>
                    </div>

                    <blockquote className="max-w-[70ch] border-l-2 border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 py-2 pl-4 pr-3 text-body leading-relaxed text-[var(--admin-text)]">
                      {item.answerText}
                    </blockquote>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-[180px_minmax(0,1fr)]">
                      <input
                        type="text"
                        placeholder={t("adminStudio.submissionGradeLabel")}
                        value={essayGradeMap[item.id] ?? item.grade ?? ""}
                        onChange={(e) =>
                          setEssayGradeMap((p) => ({ ...p, [item.id]: e.target.value }))
                        }
                        className="jp-input"
                      />
                      <input
                        type="text"
                        placeholder={t("adminStudio.submissionFeedbackLabel")}
                        value={essayFeedbackMap[item.id] ?? item.teacherFeedbackText ?? ""}
                        onChange={(e) =>
                          setEssayFeedbackMap((p) => ({ ...p, [item.id]: e.target.value }))
                        }
                        className="jp-input"
                      />
                    </div>

                    <div>
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-control-md"
                        onClick={() => void handleGradeEssay(item.id)}
                      >
                        {t("adminStudio.submissionApproveCta")}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
  );
}
