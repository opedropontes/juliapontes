"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { handleIntegerKeyDown, sanitizeIntegerInput, useAdminToast } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import type { AdminProductCourseSummary } from "@/domain/admin/types";

export interface CourseManagePanelProps {
  readonly product: AdminProductCourseSummary;
  /** Recarrega o catálogo (lista `products`) após criar módulo/aula/turma. */
  readonly refreshCoursesList: (includeDeleted?: boolean) => Promise<void>;
}

/**
 * Painel contextual de currículo de um curso (expandido dentro da lista de `/admin/cursos`):
 * formulários inline de criação de módulo, aula (YouTube) e turma ao vivo (cohort).
 *
 * @param props Produto em gestão + `refreshCoursesList` do orquestrador.
 * @returns Bloco com os formulários de módulo, aula e turma.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CourseManagePanel product={product} refreshCoursesList={refreshCoursesList} />
 */
export function CourseManagePanel({ product, refreshCoursesList }: CourseManagePanelProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();

  const [modTitlePt, setModTitlePt] = useState("");
  const [modTitleIt, setModTitleIt] = useState("");
  const [lessonModuleId, setLessonModuleId] = useState(() => product.modules[0]?.id ?? "");
  const [lessonTitlePt, setLessonTitlePt] = useState("");
  const [lessonTitleIt, setLessonTitleIt] = useState("");
  const [lessonSummaryPt, setLessonSummaryPt] = useState("");
  const [lessonNotesPt, setLessonNotesPt] = useState("");
  const [lessonVideoId, setLessonVideoId] = useState("");
  const [lessonIndexInTutor, setLessonIndexInTutor] = useState(true);

  const [cohortName, setCohortName] = useState("");
  const [cohortMaxSeats, setCohortMaxSeats] = useState("12");
  const [cohortStartsAt, setCohortStartsAt] = useState("2027-02-01T22:00");
  const [cohortEndsAt, setCohortEndsAt] = useState("2027-04-30T23:30");
  const [cohortSchedulePt, setCohortSchedulePt] = useState("");
  const [cohortScheduleIt, setCohortScheduleIt] = useState("");

  async function handleCreateModule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!product?.courseId || !modTitlePt.trim()) return;
    const res = await fetch(`/api/admin/courses/${product.courseId}/modules`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        titlePt: modTitlePt.trim(),
        titleIt: modTitleIt.trim() || modTitlePt.trim(),
        position: product.modules.length + 1,
      }),
    });
    if (!res.ok) {
      pushToast({ tone: "error", title: t("errors.generic") });
      return;
    }
    await refreshCoursesList();
    setModTitlePt("");
    setModTitleIt("");
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  async function handleCreateLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const activeModId = lessonModuleId || product?.modules[0]?.id || "";
    if (!activeModId || !lessonTitlePt.trim() || !lessonNotesPt.trim()) return;
    const res = await fetch("/api/admin/courses/lessons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        moduleId: activeModId,
        position: 1,
        videoProvider: lessonVideoId.trim() ? "YOUTUBE" : null,
        videoExternalId: lessonVideoId.trim() || null,
        durationSeconds: 600,
        isFreePreview: false,
        titlePt: lessonTitlePt.trim(),
        titleIt: lessonTitleIt.trim() || lessonTitlePt.trim(),
        summaryPt: lessonSummaryPt.trim() || lessonTitlePt.trim(),
        summaryIt: lessonSummaryPt.trim() || lessonTitlePt.trim(),
        contentNotesPt: lessonNotesPt.trim(),
        contentNotesIt: lessonNotesPt.trim(),
        indexInTutor: lessonIndexInTutor,
      }),
    });
    if (!res.ok) {
      pushToast({ tone: "error", title: t("errors.generic") });
      return;
    }
    await refreshCoursesList();
    setLessonTitlePt("");
    setLessonTitleIt("");
    setLessonSummaryPt("");
    setLessonNotesPt("");
    setLessonVideoId("");
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  async function handleCreateCohort(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!product || !cohortName.trim() || !cohortSchedulePt.trim()) return;
    const res = await fetch("/api/admin/cohorts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: product.id,
        name: cohortName.trim(),
        maxSeats: Number(cohortMaxSeats) || 12,
        startsAt: new Date(cohortStartsAt).toISOString(),
        endsAt: new Date(cohortEndsAt).toISOString(),
        meetingProvider: "ZOOM",
        scheduleDescriptionPt: cohortSchedulePt.trim(),
        scheduleDescriptionIt: cohortScheduleIt.trim() || cohortSchedulePt.trim(),
      }),
    });
    if (!res.ok) {
      pushToast({ tone: "error", title: t("errors.generic") });
      return;
    }
    await refreshCoursesList();
    setCohortName("");
    setCohortSchedulePt("");
    setCohortScheduleIt("");
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  return (
                    <div className="mt-5 flex flex-col gap-5 border-t border-[var(--color-hairline)] pt-5">
                      {product.courseId ? (
                        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                          <form
                            onSubmit={(e) => void handleCreateModule(e)}
                            className="flex flex-col gap-3 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-4"
                          >
                            <h2 className="text-body font-semibold text-[var(--color-primary)]">
                              {t("adminStudio.addModuleCta")}
                            </h2>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`mod-pt-${product.id}`} className="text-meta font-medium">
                                {t("adminStudio.titleLabel")} (PT)
                              </label>
                              <input
                                id={`mod-pt-${product.id}`}
                                type="text"
                                required
                                value={modTitlePt}
                                onChange={(e) => setModTitlePt(e.target.value)}
                                className="jp-input"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`mod-it-${product.id}`} className="text-meta font-medium">
                                {t("adminStudio.titleLabel")} (IT)
                              </label>
                              <input
                                id={`mod-it-${product.id}`}
                                type="text"
                                value={modTitleIt}
                                onChange={(e) => setModTitleIt(e.target.value)}
                                className="jp-input"
                              />
                            </div>
                            <Button type="submit" size="sm" className="min-h-[40px] w-fit">
                              {t("adminStudio.addModuleCta")}
                            </Button>
                          </form>

                          <form
                            onSubmit={(e) => void handleCreateLesson(e)}
                            className="flex flex-col gap-3 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-4"
                          >
                            <h2 className="text-body font-semibold text-[var(--color-primary)]">
                              {t("adminStudio.addLessonCta")}
                            </h2>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`les-mod-${product.id}`} className="text-meta font-medium">
                                {t("adminStudio.courseForms.moduleLabel")}
                              </label>
                              <select
                                id={`les-mod-${product.id}`}
                                value={lessonModuleId}
                                onChange={(e) => setLessonModuleId(e.target.value)}
                                className="jp-input"
                              >
                                {product.modules.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.titlePt}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div className="flex flex-col gap-1">
                                <label htmlFor={`les-pt-${product.id}`} className="text-meta font-medium">
                                  {t("adminStudio.titleLabel")} (PT)
                                </label>
                                <input
                                  id={`les-pt-${product.id}`}
                                  type="text"
                                  required
                                  value={lessonTitlePt}
                                  onChange={(e) => setLessonTitlePt(e.target.value)}
                                  className="jp-input"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label htmlFor={`les-it-${product.id}`} className="text-meta font-medium">
                                  {t("adminStudio.titleLabel")} (IT)
                                </label>
                                <input
                                  id={`les-it-${product.id}`}
                                  type="text"
                                  value={lessonTitleIt}
                                  onChange={(e) => setLessonTitleIt(e.target.value)}
                                  className="jp-input"
                                />
                              </div>
                            </div>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`les-sum-${product.id}`} className="text-meta font-medium">
                                {t("adminStudio.excerptLabel")}
                              </label>
                              <input
                                id={`les-sum-${product.id}`}
                                type="text"
                                value={lessonSummaryPt}
                                onChange={(e) => setLessonSummaryPt(e.target.value)}
                                className="jp-input"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`les-vid-${product.id}`} className="text-meta font-medium">
                                {t("adminStudio.courseForms.lessonVideoIdLabel")}
                              </label>
                              <input
                                id={`les-vid-${product.id}`}
                                type="text"
                                value={lessonVideoId}
                                onChange={(e) => setLessonVideoId(e.target.value)}
                                className="jp-input"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`les-notes-${product.id}`} className="text-meta font-medium">
                                {t("adminStudio.courseForms.lessonNotesLabel")}
                              </label>
                              <textarea
                                id={`les-notes-${product.id}`}
                                required
                                rows={3}
                                value={lessonNotesPt}
                                onChange={(e) => setLessonNotesPt(e.target.value)}
                                className="jp-input"
                              />
                            </div>
                            <label className="flex items-center gap-2 text-meta text-[var(--color-primary)]">
                              <input
                                type="checkbox"
                                checked={lessonIndexInTutor}
                                onChange={(e) => setLessonIndexInTutor(e.target.checked)}
                                className="h-4 w-4 accent-[var(--color-brand-primary)]"
                              />
                              {t("adminStudio.indexInTutorLabel")}
                            </label>
                            <Button type="submit" size="sm" className="min-h-[40px] w-fit">
                              {t("adminStudio.addLessonCta")}
                            </Button>
                          </form>
                        </div>
                      ) : null}

                      <form
                        onSubmit={(e) => void handleCreateCohort(e)}
                        className="grid grid-cols-1 gap-3 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-4 md:grid-cols-3"
                      >
                        <h2 className="text-body font-semibold text-[var(--color-primary)] md:col-span-3">
                          {t("adminStudio.addCohortCta")}
                        </h2>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-name-${product.id}`} className="text-meta font-medium">
                            {t("adminStudio.courseForms.cohortNameLabel")}
                          </label>
                          <input
                            id={`coh-name-${product.id}`}
                            type="text"
                            required
                            placeholder={t("adminStudio.courseForms.cohortNamePlaceholder")}
                            value={cohortName}
                            onChange={(e) => setCohortName(e.target.value)}
                            className="jp-input"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-seats-${product.id}`} className="text-meta font-medium">
                            {t("adminStudio.courseForms.cohortMaxSeatsLabel")}
                          </label>
                          <input
                            id={`coh-seats-${product.id}`}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            required
                            value={cohortMaxSeats}
                            onKeyDown={handleIntegerKeyDown}
                            onChange={(e) => setCohortMaxSeats(sanitizeIntegerInput(e.target.value))}
                            className="jp-input tabular-nums"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-start-${product.id}`} className="text-meta font-medium">
                            {t("adminStudio.courseForms.cohortStartsAtLabel")}
                          </label>
                          <input
                            id={`coh-start-${product.id}`}
                            type="datetime-local"
                            required
                            value={cohortStartsAt}
                            onChange={(e) => setCohortStartsAt(e.target.value)}
                            className="jp-input tabular-nums"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-end-${product.id}`} className="text-meta font-medium">
                            {t("adminStudio.courseForms.cohortEndsAtLabel")}
                          </label>
                          <input
                            id={`coh-end-${product.id}`}
                            type="datetime-local"
                            required
                            value={cohortEndsAt}
                            onChange={(e) => setCohortEndsAt(e.target.value)}
                            className="jp-input tabular-nums"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-sch-pt-${product.id}`} className="text-meta font-medium">
                            {t("adminStudio.courseForms.cohortSchedulePtLabel")}
                          </label>
                          <input
                            id={`coh-sch-pt-${product.id}`}
                            type="text"
                            required
                            value={cohortSchedulePt}
                            onChange={(e) => setCohortSchedulePt(e.target.value)}
                            className="jp-input"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-sch-it-${product.id}`} className="text-meta font-medium">
                            {t("adminStudio.courseForms.cohortScheduleItLabel")}
                          </label>
                          <input
                            id={`coh-sch-it-${product.id}`}
                            type="text"
                            value={cohortScheduleIt}
                            onChange={(e) => setCohortScheduleIt(e.target.value)}
                            className="jp-input"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <Button type="submit" size="sm" className="min-h-[40px]">
                            {t("adminStudio.addCohortCta")}
                          </Button>
                        </div>
                      </form>
                    </div>
  );
}
