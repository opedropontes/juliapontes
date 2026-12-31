"use client";

import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { AdminActionButton } from "@/components/admin/ui";
import type { AdminSellableOption } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import {
  availableCoursesForFormation,
  courseOptionLabel,
  formationTitle,
  needsMoreCoursesToPublish,
  type FormationPanelRecord,
} from "./formations-helpers";

/** Props do gerenciador de cursos de uma Formação (`formation_courses`). */
export interface FormationCoursesEditorProps {
  /** Formação cujos cursos são exibidos/editados. */
  readonly formation: FormationPanelRecord;
  /** Catálogo completo de cursos (`listSellableOptions`) para o seletor de vínculo. */
  readonly courses: readonly AdminSellableOption[];
  /** Locale da interface (rótulos PT/IT dos cursos). */
  readonly locale: SupportedLocale;
  /** `true` enquanto alguma ação da formação está em andamento (desabilita controles). */
  readonly busy: boolean;
  /** Id do curso com ação em andamento, se houver. */
  readonly busyCourseId: string | null;
  /** Vincula um curso à formação. */
  readonly onAdd: (courseId: string) => void;
  /** Desvincula um curso da formação. */
  readonly onRemove: (courseId: string) => void;
  /** Move um curso uma posição (`-1` sobe, `+1` desce). */
  readonly onMove: (courseId: string, direction: -1 | 1) => void;
}

/**
 * Editor de cursos da Formação (`/admin/ensino/formacoes`, Estúdio IA v2, Fase 6b — `juliapontes#117`):
 * lista ordenada com subir/descer/remover, seletor apenas com cursos ainda não vinculados e o aviso
 * de mínimo de cursos (`FORMATION_MIN_COURSES`) quando a formação ainda não pode ser publicada.
 *
 * @param props Formação, catálogo de cursos, locale, estado de ocupado e callbacks de ação.
 * @returns Seção com lista ordenada de cursos vinculados e formulário de vínculo.
 * @throws Nunca lança — apenas dispara `onAdd`/`onRemove`/`onMove`.
 * @example
 * <FormationCoursesEditor formation={formation} courses={courses} locale="pt" busy={false} busyCourseId={null} onAdd={add} onRemove={remove} onMove={move} />
 */
export function FormationCoursesEditor({
  formation,
  courses,
  locale,
  busy,
  busyCourseId,
  onAdd,
  onRemove,
  onMove,
}: FormationCoursesEditorProps) {
  const t = useTranslations();
  const [selectedCourseId, setSelectedCourseId] = useState("");

  const optionById = new Map(courses.map((option) => [option.id, option]));
  const available = availableCoursesForFormation(formation, courses);
  const linkedCount = formation.courses.length;

  const courseLabel = (courseId: string, title: string | null): string => {
    const trimmed = title?.trim();
    if (trimmed) return trimmed;
    const option = optionById.get(courseId);
    return option ? courseOptionLabel(option, locale) : courseId.slice(0, 8);
  };

  function handleAdd(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (selectedCourseId === "") return;
    onAdd(selectedCourseId);
    setSelectedCourseId("");
  }

  return (
    <section
      aria-label={`${t("adminStudio.formations.coursesTitle")}: ${formationTitle(formation, locale)}`}
      className="border-t border-[var(--admin-border)] px-4 py-4 sm:px-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-meta font-semibold tracking-[-0.01em] text-[var(--admin-text)]">
          {t("adminStudio.formations.coursesTitle")}
        </h3>
        <span className="text-meta tabular-nums text-[var(--admin-text-muted)]">
          {t("adminStudio.formations.coursesLinkedCount", { count: linkedCount })}
        </span>
      </div>

      {needsMoreCoursesToPublish(formation) ? (
        <p
          role="status"
          className="mt-2 rounded-control border border-[var(--admin-accent)]/30 bg-[var(--admin-accent-soft)] px-3 py-2 text-meta text-[var(--admin-accent)]"
        >
          {t("adminStudio.formations.minCoursesHint", { min: 2 })}
        </p>
      ) : null}

      {formation.courses.length === 0 ? (
        <p className="mt-3 text-meta text-[var(--admin-text-muted)]">
          {t("adminStudio.formations.coursesEmpty")}
        </p>
      ) : (
        <ol className="mt-3 divide-y divide-[var(--admin-border)]/70 rounded-card border border-[var(--admin-border)]">
          {formation.courses.map((course, index) => {
            const label = courseLabel(course.courseId, course.title);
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
                <span className="flex shrink-0 items-center gap-1.5">
                  <AdminActionButton
                    icon={<ChevronUp className="h-3.5 w-3.5" />}
                    label={t("adminStudio.moveUpCta")}
                    tooltip={`${t("adminStudio.moveUpCta")}: ${label}`}
                    disabled={rowBusy || index === 0}
                    onClick={() => onMove(course.courseId, -1)}
                    className="min-h-control-sm px-2.5 text-meta"
                  />
                  <AdminActionButton
                    icon={<ChevronDown className="h-3.5 w-3.5" />}
                    label={t("adminStudio.moveDownCta")}
                    tooltip={`${t("adminStudio.moveDownCta")}: ${label}`}
                    disabled={rowBusy || index === formation.courses.length - 1}
                    onClick={() => onMove(course.courseId, 1)}
                    className="min-h-control-sm px-2.5 text-meta"
                  />
                  <AdminActionButton
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    label={t("adminStudio.formations.removeCourseCta")}
                    tooltip={`${t("adminStudio.formations.removeCourseCta")}: ${label}`}
                    variant="danger"
                    disabled={rowBusy}
                    onClick={() => onRemove(course.courseId)}
                    className="min-h-control-sm px-2.5 text-meta"
                  />
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {available.length === 0 ? (
        <p className="mt-3 text-meta text-[var(--admin-text-muted)]">
          {t("adminStudio.formations.noAvailableCourses")}
        </p>
      ) : (
        <form onSubmit={handleAdd} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-meta text-[var(--admin-text-muted)]">
            <span>{t("adminStudio.formations.addCourseLabel")}</span>
            <select
              aria-label={t("adminStudio.formations.addCourseLabel")}
              value={selectedCourseId}
              onChange={(event) => setSelectedCourseId(event.target.value)}
              disabled={busy}
              className="jp-input text-meta"
            >
              <option value="">{t("adminStudio.formations.addCoursePlaceholder")}</option>
              {available.map((option) => (
                <option key={option.id} value={option.id}>
                  {courseOptionLabel(option, locale)}
                </option>
              ))}
            </select>
          </label>
          <AdminActionButton
            type="submit"
            icon={<Plus className="h-3.5 w-3.5" />}
            label={t("adminStudio.formations.addCourseCta")}
            tooltip={t("adminStudio.formations.addCourseCta")}
            variant="primary"
            disabled={busy || selectedCourseId === ""}
          />
        </form>
      )}
    </section>
  );
}
