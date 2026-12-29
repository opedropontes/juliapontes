"use client";

import { ClipboardList, ExternalLink, Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  AdminActionButton,
  AdminActionLink,
  AdminListToolbar,
  AdminPagination,
  AdminRestoreButton,
  AdminTitleEditButton,
  AdminTrashToggle,
  ConfirmInlineAction,
  EmptyStateCard,
  useAdminToast,
} from "@/components/admin/ui";
import type {
  AssessmentKind,
  AssessmentRecord,
  AssessmentSelectionMode,
  QuestionBankItemRecord,
} from "@/domain/assessments/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { ExercisesAssessmentForm } from "./ExercisesAssessmentForm";

export interface ExercisesListsPanelProps {
  readonly questions: readonly QuestionBankItemRecord[];
  readonly assessments: readonly AssessmentRecord[];
  readonly setAssessments: Dispatch<SetStateAction<readonly AssessmentRecord[]>>;
  readonly taxonomy: TaxonomySnapshot;
  readonly setTaxonomy: Dispatch<SetStateAction<TaxonomySnapshot>>;
  /** Quando definido (páginas de Listas ou Quizzes), restringe a listagem e o novo item a este tipo. */
  readonly fixedKind?: AssessmentKind;
}

/**
 * Aba "Listas & Quizzes" do Estúdio de Exercícios (`/admin/exercicios`).
 *
 * Mantém filtros, paginação, lixeira e a listagem; o formulário de criação/edição vive em
 * `ExercisesAssessmentForm`. Lê `questions` e `taxonomy` do orquestrador `AdminExercisesClient`
 * e persiste `assessments` nele.
 *
 * @param props Perguntas do banco (leitura), avaliações + setter, taxonomia + setter.
 * @returns Seção com toolbar, formulário inline (quando aberto) e listagem paginada de listas/quizzes.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <ExercisesListsPanel questions={questions} assessments={assessments} setAssessments={setAssessments} taxonomy={taxonomy} setTaxonomy={setTaxonomy} />
 */
export function ExercisesListsPanel({
  questions,
  assessments,
  setAssessments,
  taxonomy,
  setTaxonomy,
  fixedKind,
}: ExercisesListsPanelProps) {
  const t = useTranslations("adminStudio");
  const tEx = useTranslations("adminStudio.exercises");
  const { pushToast } = useAdminToast();

  const modeLabel = (m: AssessmentSelectionMode) => tEx(`selectionModes.${m}`);

  // Formulário de lista/quiz (o componente filho cuida do estado dos campos)
  const [aFormOpen, setAFormOpen] = useState(false);
  const [editingA, setEditingA] = useState<AssessmentRecord | null>(null);

  const [aSearch, setASearch] = useState("");
  const [aKindFilter, setAKindFilter] = useState<"ALL" | AssessmentKind>(fixedKind ?? "ALL");
  const [aPage, setAPage] = useState(1);
  const [aPageSize, setAPageSize] = useState(10);
  const [showTrashAssessments, setShowTrashAssessments] = useState(false);
  const [loadingTrashAssessments, setLoadingTrashAssessments] = useState(false);
  const [restoringAId, setRestoringAId] = useState<string | null>(null);

  const filteredAssessments = useMemo(() => {
    const term = aSearch.trim().toLowerCase();
    return assessments.filter((a) => {
      if (showTrashAssessments ? !a.deletedAt : Boolean(a.deletedAt)) return false;
      if (aKindFilter !== "ALL" && a.kind !== aKindFilter) return false;
      if (term) {
        const hay = `${a.titlePt ?? ""} ${a.titleIt ?? ""} ${a.slug}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [assessments, showTrashAssessments, aSearch, aKindFilter]);

  const pagedAssessments = useMemo(() => {
    const safePage = Math.min(aPage, Math.max(1, Math.ceil(filteredAssessments.length / aPageSize)));
    return filteredAssessments.slice((safePage - 1) * aPageSize, safePage * aPageSize);
  }, [filteredAssessments, aPage, aPageSize]);


  async function refreshAssessments(includeDeleted = showTrashAssessments) {
    const res = await fetch(
      includeDeleted ? "/api/admin/assessments?includeDeleted=1" : "/api/admin/assessments",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { assessments?: readonly AssessmentRecord[] };
      setAssessments(data.assessments ?? []);
    }
  }


  async function handleToggleAssessmentsTrash() {
    const next = !showTrashAssessments;
    setLoadingTrashAssessments(true);
    try {
      if (next) setAFormOpen(false);
      await refreshAssessments(next);
      setShowTrashAssessments(next);
      setAPage(1);
    } finally {
      setLoadingTrashAssessments(false);
    }
  }

  async function handleRestoreAssessment(id: string) {
    setRestoringAId(id);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "ASSESSMENT", id }),
      });
      if (res.ok) {
        await refreshAssessments(showTrashAssessments);
        pushToast({ tone: "success", title: t("trash.restoredSuccess") });
      }
    } finally {
      setRestoringAId(null);
    }
  }



  async function handleDeleteAssessment(id: string) {
    const res = await fetch(`/api/admin/assessments/${id}`, { method: "DELETE" });
    if (res.ok) {
      setAssessments((prev) => prev.filter((a) => a.id !== id));
      pushToast({ tone: "success", title: t("deletedSuccess") });
    }
  }
  function openNewAssessment() {
    setEditingA(null);
    setAFormOpen(true);
  }

  function openEditAssessment(a: AssessmentRecord) {
    setEditingA(a);
    setAFormOpen(true);
  }

  function closeAssessmentForm() {
    setAFormOpen(false);
    setEditingA(null);
  }

  async function handleAssessmentSaved() {
    await refreshAssessments(false);
    closeAssessmentForm();
  }

  return (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={aSearch}
            onSearchChange={(val) => {
              setASearch(val);
              setAPage(1);
            }}
            searchPlaceholder={t("toolbar.searchPlaceholder")}
            totalCount={filteredAssessments.length}
            filters={
              fixedKind ? undefined : (
                <select
                  aria-label={tEx("kindLabel")}
                  title={tEx("kindLabel")}
                  value={aKindFilter}
                  onChange={(e) => {
                    setAKindFilter(e.target.value as "ALL" | AssessmentKind);
                    setAPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                >
                  <option value="ALL">{tEx("allTypes")}</option>
                  <option value="EXERCISE_LIST">{tEx("kindExerciseList")}</option>
                  <option value="QUIZ">{tEx("kindQuiz")}</option>
                </select>
              )
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashAssessments}
                  loading={loadingTrashAssessments}
                  onToggle={() => void handleToggleAssessmentsTrash()}
                />
                {!showTrashAssessments && (!aFormOpen || editingA != null) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={tEx("newAssessmentCta")}
                    tooltip={tEx("newAssessmentCta")}
                    variant="primary"
                    onClick={openNewAssessment}
                  />
                ) : null}
              </div>
            }
          />
          {aFormOpen ? (
            <ExercisesAssessmentForm
              editingAssessment={editingA}
              questions={questions}
              taxonomy={taxonomy}
              setTaxonomy={setTaxonomy}
              defaultKind={fixedKind}
              onClose={closeAssessmentForm}
              onSaved={handleAssessmentSaved}
            />
          ) : null}

          {filteredAssessments.length === 0 ? (
            <EmptyStateCard
              icon={<ClipboardList className="h-5 w-5" aria-hidden="true" />}
              title={tEx("emptyLists")}
              description={tEx("subtitle")}
            />
          ) : (
            <>
              <ul className="divide-y divide-[var(--admin-border)]">
                {pagedAssessments.map((a) => (
                  <li key={a.id} className="flex flex-col justify-between gap-3 p-5 md:flex-row md:items-center">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-meta font-semibold uppercase tracking-[0.06em]">
                        <span className="rounded-pill bg-[var(--admin-accent-soft)] px-2 py-0.5 text-[var(--admin-accent)]">
                          {a.kind === "QUIZ" ? tEx("kindQuiz") : tEx("kindExerciseList")}
                        </span>
                        <span className="rounded-pill bg-[var(--admin-surface-muted)] px-2 py-0.5 text-[var(--admin-text-muted)]">
                          {modeLabel(a.selectionMode)}
                        </span>
                        {a.isFreeArea ? (
                          <span className="rounded-pill bg-[var(--admin-positive-soft)] px-2 py-0.5 text-[var(--admin-positive)]">
                            {t("freeAreaToggleLabel")}
                          </span>
                        ) : null}
                      </div>
                      <h2 className="text-block font-semibold text-[var(--admin-text)]">
                        <AdminTitleEditButton
                          label={a.titlePt ?? a.titleIt ?? a.slug}
                          editTooltipPrefix={t("editCta")}
                          disabled={Boolean(a.deletedAt)}
                          onClick={() => openEditAssessment(a)}
                        />
                      </h2>
                      <p className="text-meta text-[var(--admin-text-muted)] tabular-nums">
                        {a.selectionMode === "RANDOM_PER_ATTEMPT"
                          ? tEx("randomQuestionsPerAttempt", {
                              count: a.randomRules.reduce((s, r) => s + r.questionCount, 0),
                            })
                          : tEx("questionsCount", { count: a.items.length })}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-meta text-[var(--admin-text-muted)]">
                        <span className="font-medium">{t("materials.linkedInLabel")}</span>
                        {(a.linkedReferences ?? []).length === 0 ? (
                          <span>{t("materials.linkedEmpty")}</span>
                        ) : (
                          (a.linkedReferences ?? []).map((ref, refIdx) => (
                            <span
                              key={`${ref.id}-${refIdx}`}
                              className="rounded-pill border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2.5 py-0.5 font-medium text-[var(--admin-text)]"
                            >
                              {t("materials.linkedCoursePrefix")} {ref.title}
                              {ref.moduleTitle ? ` · ${ref.moduleTitle}` : ""}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {a.deletedAt ? (
                        <AdminRestoreButton
                          itemLabel={a.titlePt ?? a.titleIt ?? ""}
                          loading={restoringAId === a.id}
                          onRestore={() => void handleRestoreAssessment(a.id)}
                        />
                      ) : (
                        <>
                          {a.isFreeArea ? (
                            <AdminActionLink
                              href={`/pt/gratis/exercicios/${a.slug}`}
                              external
                              icon={<ExternalLink className="h-3.5 w-3.5" />}
                              label={t("viewPublicCta")}
                              tooltip={`${t("viewPublicCta")}: ${a.titlePt ?? a.titleIt ?? ""}`}
                            />
                          ) : null}
                          <AdminActionButton
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            label={t("editCta")}
                            tooltip={`${t("editCta")}: ${a.titlePt ?? a.titleIt ?? ""}`}
                            onClick={() => openEditAssessment(a)}
                          />
                          <ConfirmInlineAction
                            triggerLabel={t("deleteCta")}
                            confirmMessage={t("confirmDeleteTitle")}
                            confirmLabel={t("confirmDeleteCta")}
                            cancelLabel={t("cancelCta")}
                            onConfirm={() => handleDeleteAssessment(a.id)}
                          />
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <AdminPagination
                totalItems={filteredAssessments.length}
                page={aPage}
                pageSize={aPageSize}
                onPageChange={setAPage}
                onPageSizeChange={setAPageSize}
              />
            </>
          )}
        </section>
  );
}
