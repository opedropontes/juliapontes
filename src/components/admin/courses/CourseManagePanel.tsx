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
 * formulários inline de criação de módulo e turma ao vivo (cohort). Aulas agora vivem na
 * biblioteca reutilizável (aba "Aulas") e são anexadas ao módulo pelo construtor do curso.
 *
 * @param props Produto em gestão + `refreshCoursesList` do orquestrador.
 * @returns Bloco com os formulários de módulo e turma.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CourseManagePanel product={product} refreshCoursesList={refreshCoursesList} />
 */
export function CourseManagePanel({ product, refreshCoursesList }: CourseManagePanelProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();

  const [modTitlePt, setModTitlePt] = useState("");
  const [modTitleIt, setModTitleIt] = useState("");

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
