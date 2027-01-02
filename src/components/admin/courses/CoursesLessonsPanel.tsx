"use client";

import { BookOpen, Link2, Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  AdminActionButton,
  AdminListToolbar,
  AdminLoadingStatus,
  AdminPagination,
  ConfirmInlineAction,
  EmptyStateCard,
  FreeAreaBadge,
  buildPagedListUrl,
  useAdminPagedList,
  useAdminToast,
  useDebouncedValue,
} from "@/components/admin/ui";
import type {
  AdminLibraryLessonRecord,
  AdminPagedResult,
  AdminProductCourseSummary,
} from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { useTranslateKey } from "@/i18n/translate-key";
import { CoursesLessonAttachForm } from "./CoursesLessonAttachForm";
import { CoursesLessonForm } from "./CoursesLessonForm";
import { lessonTitle } from "./courses-helpers";

export interface CoursesLessonsPanelProps {
  readonly initialData: AdminPagedResult<AdminLibraryLessonRecord>;
  readonly products: readonly AdminProductCourseSummary[];
  /** Snapshot de taxonomia para os seletores N-N do formulário de aula. */
  readonly taxonomy: TaxonomySnapshot;
  readonly locale: SupportedLocale;
  /** Notifica o orquestrador quando o total da biblioteca muda (badge da aba). */
  readonly onTotalChange?: (total: number) => void;
  /** Id de aula a abrir já em edição (SSR/deep-link); ignorado se não existir na página inicial. */
  readonly initialEditingId?: string | null;
}

/**
 * Aba "Aulas" de `/admin/ensino/aulas`: biblioteca única de aulas reutilizáveis entre cursos
 * (item 9 do PO / ADR-0013). Lista paginada com busca por título/resumo, contagem de uso
 * (`module_items`) e cursos onde cada aula aparece; criação/edição inline (com taxonomia N-N na
 * aba Dados e, na edição, abas de Pré-requisitos, Materiais de Apoio, Listas de Exercícios e
 * Quizzes via `EntityDetailTabs`); exclusão confirmada (bloqueada pelo servidor com
 * `409 LESSON_IN_USE` quando há progresso); e "Anexar a módulo"
 * (curso → módulo → `POST /api/admin/courses/[courseId]/items`).
 *
 * @param props Página inicial (Server Component), catálogo de cursos/módulos, taxonomia, locale e id opcional a abrir em edição.
 * @returns Toolbar de busca + formulários inline + lista de aulas da biblioteca + paginação.
 * @throws Nunca lança — erros de API viram toasts ou alerta inline.
 * @example
 * <CoursesLessonsPanel initialData={{ items: [], total: 0, page: 1, pageSize: 10 }} products={products} taxonomy={taxonomy} locale="pt" />
 */
export function CoursesLessonsPanel({
  initialData,
  products,
  taxonomy,
  locale,
  onTotalChange,
  initialEditingId = null,
}: CoursesLessonsPanelProps) {
  const t = useTranslations("adminStudio.lessons");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const initialEditingLesson =
    initialEditingId === null
      ? null
      : (initialData.items.find((lesson) => lesson.id === initialEditingId) ?? null);

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [page, setPage] = useState(initialData.page);
  const [pageSize, setPageSize] = useState(initialData.pageSize);
  const [formLesson, setFormLesson] = useState<AdminLibraryLessonRecord | "new" | null>(
    initialEditingLesson,
  );
  const [attachingLesson, setAttachingLesson] = useState<AdminLibraryLessonRecord | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const url = buildPagedListUrl("/api/admin/lessons", {
    q: debouncedSearch,
    page,
    pageSize,
  });
  const list = useAdminPagedList<AdminLibraryLessonRecord>(initialData, url);

  useEffect(() => {
    onTotalChange?.(list.data.total);
  }, [list.data.total, onTotalChange]);

  function closeForms() {
    setFormLesson(null);
    setAttachingLesson(null);
  }

  async function handleDelete(lesson: AdminLibraryLessonRecord) {
    setDeletingId(lesson.id);
    try {
      const res = await fetch(`/api/admin/lessons/${lesson.id}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title:
            data.error?.messageKey !== undefined
              ? translateKey(data.error.messageKey)
              : t("deleteFailed"),
        });
        return;
      }
      pushToast({ tone: "success", title: t("deletedToast") });
      list.reload();
    } finally {
      setDeletingId(null);
    }
  }

  const displayTitle = (lesson: AdminLibraryLessonRecord): string => lessonTitle(lesson, locale);
  const altTitle = (lesson: AdminLibraryLessonRecord): string =>
    locale === "it" ? lesson.titlePt : lesson.titleIt;

  return (
    <section className="flex flex-col gap-4">
      <h2 className="visually-hidden">{t("sectionTitle")}</h2>
      <section className="jp-bento-card overflow-hidden">
        <AdminListToolbar
          searchValue={search}
          onSearchChange={(next) => {
            setSearch(next);
            setPage(1);
          }}
          searchPlaceholder={t("searchPlaceholder")}
          searchAriaLabel={t("searchPlaceholder")}
          totalCount={list.data.total}
          actions={
            <AdminActionButton
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              label={t("newCta")}
              tooltip={t("newTooltip")}
              variant="primary"
              onClick={() => {
                setAttachingLesson(null);
                setFormLesson("new");
              }}
            />
          }
        />

        {formLesson !== null ? (
          <CoursesLessonForm
            key={formLesson === "new" ? "new" : formLesson.id}
            lesson={formLesson === "new" ? null : formLesson}
            taxonomy={taxonomy}
            locale={locale}
            onCancel={closeForms}
            onSaved={() => {
              closeForms();
              list.reload();
            }}
          />
        ) : null}

        {attachingLesson ? (
          <CoursesLessonAttachForm
            key={attachingLesson.id}
            lesson={attachingLesson}
            products={products}
            locale={locale}
            onCancel={closeForms}
            onAttached={() => {
              closeForms();
              list.reload();
            }}
          />
        ) : null}

        {list.error ? (
          <p
            role="alert"
            className="border-b border-[var(--admin-border)] px-4 py-2 text-meta text-[var(--admin-alert)]"
          >
            {t("loadError")}
          </p>
        ) : null}

        {list.data.items.length === 0 ? (
          <EmptyStateCard
            icon={<BookOpen className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
            title={t("emptyTitle")}
            description={t("emptyDescription")}
          />
        ) : (
          <>
            <AdminLoadingStatus loading={list.loading} />
            <ul
              aria-label={t("sectionTitle")}
              aria-busy={list.loading}
              className="divide-y divide-[var(--admin-border)]"
            >
              {list.data.items.map((lesson) => {
                const minutes = Math.max(1, Math.round(lesson.durationSeconds / 60));
                const title = displayTitle(lesson);
                return (
                  <li key={lesson.id} className="flex flex-col gap-3 p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-body font-semibold text-[var(--admin-text)]">{title}</h3>
                        <p className="mt-0.5 text-meta text-[var(--admin-text-muted)]">
                          {altTitle(lesson)}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center whitespace-nowrap rounded-pill border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2 py-1 text-meta font-medium text-[var(--admin-text-muted)] tabular-nums">
                            {t("durationMinutes", { minutes })}
                          </span>
                          {lesson.isFreePreview ? (
                            <span className="inline-flex items-center whitespace-nowrap rounded-pill border border-[var(--admin-positive)]/40 bg-[var(--admin-positive-soft)] px-2 py-1 text-meta font-medium text-[var(--admin-positive)]">
                              {t("freePreviewBadge")}
                            </span>
                          ) : null}
                          <FreeAreaBadge
                            isFreeArea={lesson.isFreeArea}
                            freeAreaUntil={lesson.freeAreaUntil}
                          />
                          {lesson.indexInTutor ? (
                            <span className="inline-flex items-center whitespace-nowrap rounded-pill border border-[var(--admin-accent)]/40 bg-[var(--admin-accent-soft)] px-2 py-1 text-meta font-medium text-[var(--admin-accent)]">
                              {t("tutorBadge")}
                            </span>
                          ) : null}
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-pill border px-2 py-1 text-meta font-medium ${
                              lesson.usageCount > 0
                                ? "border-[var(--admin-positive)]/40 bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                                : "border-[var(--admin-border)] bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
                            }`}
                          >
                            {lesson.usageCount === 0
                              ? t("usageNone")
                              : t("usageCount", { count: lesson.usageCount })}
                          </span>
                        </div>
                        {lesson.courses.length > 0 ? (
                          <p className="mt-1.5 text-meta text-[var(--admin-text-muted)]">
                            {t("coursesLabel")}{" "}
                            {lesson.courses
                              .map((course) =>
                                locale === "it"
                                  ? course.titleIt || course.titlePt
                                  : course.titlePt || course.titleIt,
                              )
                              .join(" · ")}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <AdminActionButton
                          icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                          label={t("editAction")}
                          tooltip={`${t("editAction")}: ${title}`}
                          onClick={() => {
                            setAttachingLesson(null);
                            setFormLesson(lesson);
                          }}
                        />
                        <AdminActionButton
                          icon={<Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          label={t("attachAction")}
                          tooltip={`${t("attachAction")}: ${title}`}
                          onClick={() => {
                            setFormLesson(null);
                            setAttachingLesson(lesson);
                          }}
                        />
                        <ConfirmInlineAction
                          triggerLabel={t("deleteAction")}
                          triggerTooltip={`${t("deleteAction")}: ${title}`}
                          confirmMessage={t("deleteConfirmMessage")}
                          confirmLabel={t("deleteConfirmCta")}
                          cancelLabel={t("cancelCta")}
                          loading={deletingId === lesson.id}
                          onConfirm={() => handleDelete(lesson)}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <AdminPagination
              totalItems={list.data.total}
              page={list.data.page}
              pageSize={list.data.pageSize}
              onPageChange={setPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
            />
          </>
        )}
      </section>
    </section>
  );
}
