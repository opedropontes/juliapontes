"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { AdminActionButton } from "@/components/admin/ui";
import type { AdminSellableOption } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import {
  availableCoursesForModule,
  moduleLinkLabel,
  moduleTitle,
  type ModulePanelRecord,
} from "./modules-helpers";

/** Props do gerenciador de cursos que reutilizam um Módulo (`course_modules`). */
export interface ModuleCoursesEditorProps {
  /** Módulo cujos cursos são exibidos/editados. */
  readonly module: ModulePanelRecord;
  /** Catálogo completo de cursos (`listSellableOptions().courses`) para o seletor de vínculo. */
  readonly courses: readonly AdminSellableOption[];
  /** Locale da interface (rótulos PT/IT dos cursos). */
  readonly locale: SupportedLocale;
  /** `true` enquanto alguma ação do módulo está em andamento (desabilita controles). */
  readonly busy: boolean;
  /** Id do curso com ação em andamento, se houver. */
  readonly busyCourseId: string | null;
  /** Vincula o módulo a um curso (`PATCH /api/admin/modules/[moduleId]` → `link_course`). */
  readonly onAdd: (courseId: string) => void;
  /** Desvincula o módulo de um curso (`PATCH /api/admin/modules/[moduleId]` → `unlink_course`). */
  readonly onRemove: (courseId: string) => void;
}

/**
 * Editor de cursos do Módulo (`/admin/ensino/modulos`, Estúdio IA v2, Fase 6b — `juliapontes#117`):
 * lista os cursos que reutilizam o módulo (`course_modules`) com desvincular, o aviso de
 * reutilização e o seletor apenas com cursos ainda não vinculados.
 *
 * @param props Módulo, catálogo de cursos, locale, estado de ocupado e callbacks de ação.
 * @returns Seção com lista de cursos vinculados e formulário de vínculo.
 * @throws Nunca lança — apenas dispara `onAdd`/`onRemove`.
 * @example
 * <ModuleCoursesEditor module={module} courses={courseOptions} locale="pt" busy={false} busyCourseId={null} onAdd={linkCourse} onRemove={unlinkCourse} />
 */
export function ModuleCoursesEditor({
  module,
  courses,
  locale,
  busy,
  busyCourseId,
  onAdd,
  onRemove,
}: ModuleCoursesEditorProps) {
  const t = useTranslations();
  const [selectedCourseId, setSelectedCourseId] = useState("");

  const optionById = new Map(courses.map((option) => [option.id, option]));
  const available = availableCoursesForModule(module, courses);
  const linkedCount = module.courses.length;

  function handleAdd(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (selectedCourseId === "") return;
    onAdd(selectedCourseId);
    setSelectedCourseId("");
  }

  return (
    <section
      aria-label={`${t("adminStudio.modules.coursesTitle")}: ${moduleTitle(module, locale)}`}
      className="border-t border-[var(--admin-border)] px-4 py-4 sm:px-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-meta font-semibold tracking-[-0.01em] text-[var(--admin-text)]">
          {t("adminStudio.modules.coursesTitle")}
        </h3>
        <span className="text-meta tabular-nums text-[var(--admin-text-muted)]">
          {t("adminStudio.modules.coursesLinkedCount", { count: linkedCount })}
        </span>
      </div>
      <p className="mt-1 text-meta text-[var(--admin-text-muted)]">
        {t("adminStudio.modules.coursesHint")}
      </p>

      {module.courses.length === 0 ? (
        <p className="mt-3 text-meta text-[var(--admin-text-muted)]">
          {t("adminStudio.modules.coursesEmpty")}
        </p>
      ) : (
        <ol className="mt-3 divide-y divide-[var(--admin-border)]/70 rounded-card border border-[var(--admin-border)]">
          {module.courses.map((course, index) => {
            const label = moduleLinkLabel(course.courseId, course.title, optionById, locale);
            const rowBusy = busy || busyCourseId === course.courseId;
            return (
              <li
                key={course.courseId}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-meta"
              >
                <span className="min-w-0 truncate font-medium text-[var(--admin-text)]">
                  <span aria-hidden="true" className="mr-1.5 tabular-nums text-[var(--admin-text-muted)]">
                    {index + 1}.
                  </span>
                  {label}
                </span>
                <AdminActionButton
                  icon={<Trash2 className="h-3.5 w-3.5" />}
                  label={t("adminStudio.modules.unlinkCourseCta")}
                  tooltip={`${t("adminStudio.modules.unlinkCourseCta")}: ${label}`}
                  variant="danger"
                  disabled={rowBusy}
                  onClick={() => onRemove(course.courseId)}
                  className="min-h-control-sm px-2.5 text-meta"
                />
              </li>
            );
          })}
        </ol>
      )}

      {available.length === 0 ? (
        <p className="mt-3 text-meta text-[var(--admin-text-muted)]">
          {t("adminStudio.modules.noAvailableCourses")}
        </p>
      ) : (
        <form onSubmit={handleAdd} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-meta text-[var(--admin-text-muted)]">
            <span>{t("adminStudio.modules.addCourseLabel")}</span>
            <select
              aria-label={t("adminStudio.modules.addCourseLabel")}
              value={selectedCourseId}
              onChange={(event) => setSelectedCourseId(event.target.value)}
              disabled={busy}
              className="jp-input text-meta"
            >
              <option value="">{t("adminStudio.modules.addCoursePlaceholder")}</option>
              {available.map((option) => (
                <option key={option.id} value={option.id}>
                  {moduleLinkLabel(option.id, null, optionById, locale)}
                </option>
              ))}
            </select>
          </label>
          <AdminActionButton
            type="submit"
            icon={<Plus className="h-3.5 w-3.5" />}
            label={t("adminStudio.modules.linkCourseCta")}
            tooltip={t("adminStudio.modules.linkCourseCta")}
            variant="primary"
            disabled={busy || selectedCourseId === ""}
          />
        </form>
      )}
    </section>
  );
}
