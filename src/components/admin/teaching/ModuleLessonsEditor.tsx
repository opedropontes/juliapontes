"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { AdminActionButton } from "@/components/admin/ui";
import type { AdminSellableOption } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import {
  availableLessonsForModule,
  moduleLinkLabel,
  moduleTitle,
  type ModulePanelRecord,
} from "./modules-helpers";

/** Props do gerenciador de aulas de um Módulo (`module_lessons`). */
export interface ModuleLessonsEditorProps {
  /** Módulo cujas aulas são exibidas/editadas. */
  readonly module: ModulePanelRecord;
  /** Catálogo completo de aulas (`listSellableOptions().lessons`) para o seletor de vínculo. */
  readonly lessons: readonly AdminSellableOption[];
  /** Locale da interface (rótulos PT/IT das aulas). */
  readonly locale: SupportedLocale;
  /** `true` enquanto alguma ação do módulo está em andamento (desabilita controles). */
  readonly busy: boolean;
  /** Id da aula com ação em andamento, se houver. */
  readonly busyLessonId: string | null;
  /** Vincula uma aula ao módulo (`POST /api/admin/modules/[moduleId]/lessons`). */
  readonly onAdd: (lessonId: string) => void;
  /** Desvincula uma aula do módulo (`DELETE /api/admin/modules/[moduleId]/lessons?lessonId=…`). */
  readonly onRemove: (lessonId: string) => void;
}

/**
 * Editor de aulas do Módulo (`/admin/ensino/modulos`, Estúdio IA v2, Fase 6b — `juliapontes#117`):
 * lista ordenada das aulas vinculadas (`module_lessons`) com desvincular e seletor apenas com
 * aulas da biblioteca ainda não vinculadas.
 *
 * @param props Módulo, catálogo de aulas, locale, estado de ocupado e callbacks de ação.
 * @returns Seção com lista ordenada de aulas vinculadas e formulário de vínculo.
 * @throws Nunca lança — apenas dispara `onAdd`/`onRemove`.
 * @example
 * <ModuleLessonsEditor module={module} lessons={lessonOptions} locale="pt" busy={false} busyLessonId={null} onAdd={linkLesson} onRemove={unlinkLesson} />
 */
export function ModuleLessonsEditor({
  module,
  lessons,
  locale,
  busy,
  busyLessonId,
  onAdd,
  onRemove,
}: ModuleLessonsEditorProps) {
  const t = useTranslations();
  const [selectedLessonId, setSelectedLessonId] = useState("");

  const optionById = new Map(lessons.map((option) => [option.id, option]));
  const available = availableLessonsForModule(module, lessons);
  const linkedCount = module.lessons.length;

  function handleAdd(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (selectedLessonId === "") return;
    onAdd(selectedLessonId);
    setSelectedLessonId("");
  }

  return (
    <section
      aria-label={`${t("adminStudio.modules.lessonsTitle")}: ${moduleTitle(module, locale)}`}
      className="border-t border-[var(--admin-border)] px-4 py-4 sm:px-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-meta font-semibold tracking-[-0.01em] text-[var(--admin-text)]">
          {t("adminStudio.modules.lessonsTitle")}
        </h3>
        <span className="text-meta tabular-nums text-[var(--admin-text-muted)]">
          {t("adminStudio.modules.lessonsLinkedCount", { count: linkedCount })}
        </span>
      </div>

      {module.lessons.length === 0 ? (
        <p className="mt-3 text-meta text-[var(--admin-text-muted)]">
          {t("adminStudio.modules.lessonsEmpty")}
        </p>
      ) : (
        <ol className="mt-3 divide-y divide-[var(--admin-border)]/70 rounded-card border border-[var(--admin-border)]">
          {module.lessons.map((lesson, index) => {
            const label = moduleLinkLabel(lesson.lessonId, lesson.title, optionById, locale);
            const rowBusy = busy || busyLessonId === lesson.lessonId;
            return (
              <li
                key={lesson.lessonId}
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
                  label={t("adminStudio.modules.unlinkLessonCta")}
                  tooltip={`${t("adminStudio.modules.unlinkLessonCta")}: ${label}`}
                  variant="danger"
                  disabled={rowBusy}
                  onClick={() => onRemove(lesson.lessonId)}
                  className="min-h-control-sm px-2.5 text-meta"
                />
              </li>
            );
          })}
        </ol>
      )}

      {available.length === 0 ? (
        <p className="mt-3 text-meta text-[var(--admin-text-muted)]">
          {t("adminStudio.modules.noAvailableLessons")}
        </p>
      ) : (
        <form onSubmit={handleAdd} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-meta text-[var(--admin-text-muted)]">
            <span>{t("adminStudio.modules.addLessonLabel")}</span>
            <select
              aria-label={t("adminStudio.modules.addLessonLabel")}
              value={selectedLessonId}
              onChange={(event) => setSelectedLessonId(event.target.value)}
              disabled={busy}
              className="jp-input text-meta"
            >
              <option value="">{t("adminStudio.modules.addLessonPlaceholder")}</option>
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
            label={t("adminStudio.modules.linkLessonCta")}
            tooltip={t("adminStudio.modules.linkLessonCta")}
            variant="primary"
            disabled={busy || selectedLessonId === ""}
          />
        </form>
      )}
    </section>
  );
}
