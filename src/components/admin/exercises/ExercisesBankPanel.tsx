"use client";

import { ClipboardList, Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  AdminActionButton,
  AdminListToolbar,
  AdminPagination,
  AdminRestoreButton,
  AdminTitleEditButton,
  AdminTrashToggle,
  ConfirmInlineAction,
  EmptyStateCard,
  useAdminToast,
} from "@/components/admin/ui";
import type { BankQuestionType, QuestionBankItemRecord } from "@/domain/assessments/types";
import type { QuestionDifficulty, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { ExercisesQuestionForm } from "./ExercisesQuestionForm";
import { CEFR_LEVELS, DIFFICULTIES, QUESTION_TYPES } from "./options";

export interface ExercisesBankPanelProps {
  readonly questions: readonly QuestionBankItemRecord[];
  readonly setQuestions: Dispatch<SetStateAction<readonly QuestionBankItemRecord[]>>;
  readonly taxonomy: TaxonomySnapshot;
  readonly setTaxonomy: Dispatch<SetStateAction<TaxonomySnapshot>>;
}

/**
 * Aba "Banco de Perguntas" do Estúdio de Exercícios (`/admin/exercicios`).
 *
 * Mantém filtros, paginação, lixeira e a listagem; a criação/edição da pergunta vive em
 * `ExercisesQuestionForm`. As listas `questions` e `taxonomy` vivem no orquestrador
 * `AdminExercisesClient` para persistirem ao alternar de aba.
 *
 * @param props Lista de perguntas + setter, e snapshot de taxonomia + setter (compartilhados com a aba de listas).
 * @returns Seção com toolbar, formulário inline (quando aberto) e listagem paginada de perguntas.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <ExercisesBankPanel questions={questions} setQuestions={setQuestions} taxonomy={taxonomy} setTaxonomy={setTaxonomy} />
 */
export function ExercisesBankPanel({
  questions,
  setQuestions,
  taxonomy,
  setTaxonomy,
}: ExercisesBankPanelProps) {
  const t = useTranslations("adminStudio");
  const tEx = useTranslations("adminStudio.exercises");
  const { pushToast } = useAdminToast();

  const typeLabel = (qt: BankQuestionType) => tEx(`questionTypes.${qt}`);
  const diffLabel = (d: QuestionDifficulty) => tEx(`difficulties.${d}`);

  // Filtros do Banco
  const [filterDisc, setFilterDisc] = useState("");
  const [filterCefr, setFilterCefr] = useState("");
  const [filterDiff, setFilterDiff] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterSearch, setFilterSearch] = useState("");

  const [qPage, setQPage] = useState(1);
  const [qPageSize, setQPageSize] = useState(10);
  const [showTrashQuestions, setShowTrashQuestions] = useState(false);
  const [loadingTrashQuestions, setLoadingTrashQuestions] = useState(false);
  const [restoringQId, setRestoringQId] = useState<string | null>(null);

  // Formulário de pergunta (o componente filho cuida do estado dos campos)
  const [qFormOpen, setQFormOpen] = useState(false);
  const [editingQ, setEditingQ] = useState<QuestionBankItemRecord | null>(null);

  const filteredQuestions = useMemo(() => {
    const term = filterSearch.trim().toLowerCase();
    return questions.filter((q) => {
      if (showTrashQuestions ? !q.deletedAt : Boolean(q.deletedAt)) return false;
      if (filterDisc && q.disciplineId !== filterDisc) return false;
      if (filterCefr && q.cefrLevel !== filterCefr) return false;
      if (filterDiff && q.difficulty !== filterDiff) return false;
      if (filterType && q.questionType !== filterType) return false;
      if (term) {
        const hay = `${q.promptPt ?? ""} ${q.promptIt ?? ""}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [questions, showTrashQuestions, filterDisc, filterCefr, filterDiff, filterType, filterSearch]);

  const pagedQuestions = useMemo(() => {
    const safePage = Math.min(qPage, Math.max(1, Math.ceil(filteredQuestions.length / qPageSize)));
    return filteredQuestions.slice((safePage - 1) * qPageSize, safePage * qPageSize);
  }, [filteredQuestions, qPage, qPageSize]);



  async function refreshQuestions(includeDeleted = showTrashQuestions) {
    const res = await fetch(
      includeDeleted ? "/api/admin/questions?includeDeleted=1" : "/api/admin/questions",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { questions?: readonly QuestionBankItemRecord[] };
      setQuestions(data.questions ?? []);
    }
  }


  async function handleToggleQuestionsTrash() {
    const next = !showTrashQuestions;
    setLoadingTrashQuestions(true);
    try {
      if (next) setQFormOpen(false);
      await refreshQuestions(next);
      setShowTrashQuestions(next);
      setQPage(1);
    } finally {
      setLoadingTrashQuestions(false);
    }
  }

  async function handleRestoreQuestion(id: string) {
    setRestoringQId(id);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "QUESTION", id }),
      });
      if (res.ok) {
        await refreshQuestions(showTrashQuestions);
        pushToast({ tone: "success", title: t("trash.restoredSuccess") });
      }
    } finally {
      setRestoringQId(null);
    }
  }



  async function handleDeleteQuestion(id: string) {
    const res = await fetch(`/api/admin/questions/${id}`, { method: "DELETE" });
    if (res.ok) {
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      pushToast({ tone: "success", title: t("deletedSuccess") });
    }
  }

  function openNewQuestion() {
    setEditingQ(null);
    setQFormOpen(true);
  }

  function openEditQuestion(q: QuestionBankItemRecord) {
    setEditingQ(q);
    setQFormOpen(true);
  }

  function closeQuestionForm() {
    setQFormOpen(false);
    setEditingQ(null);
  }

  return (
    <>
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={filterSearch}
            onSearchChange={(val) => {
              setFilterSearch(val);
              setQPage(1);
            }}
            searchPlaceholder={tEx("searchPlaceholder")}
            totalCount={filteredQuestions.length}
            filters={
              <>
                <select
                  value={filterDisc}
                  onChange={(e) => {
                    setFilterDisc(e.target.value);
                    setQPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                  aria-label={t("taxonomy.disciplineLabel")}
                  title={t("taxonomy.disciplineLabel")}
                >
                  <option value="">{tEx("allDisciplines")}</option>
                  {taxonomy.disciplines.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.namePt}
                    </option>
                  ))}
                </select>
                <select
                  value={filterCefr}
                  onChange={(e) => {
                    setFilterCefr(e.target.value);
                    setQPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                  aria-label={tEx("cefrLabel")}
                  title={tEx("cefrLabel")}
                >
                  <option value="">{tEx("allLevels")}</option>
                  {CEFR_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <select
                  value={filterDiff}
                  onChange={(e) => {
                    setFilterDiff(e.target.value);
                    setQPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                  aria-label={tEx("difficultyLabel")}
                  title={tEx("difficultyLabel")}
                >
                  <option value="">{tEx("allDifficulties")}</option>
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {diffLabel(d)}
                    </option>
                  ))}
                </select>
                <select
                  value={filterType}
                  onChange={(e) => {
                    setFilterType(e.target.value);
                    setQPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                  aria-label={tEx("questionTypeLabel")}
                  title={tEx("questionTypeLabel")}
                >
                  <option value="">{tEx("allTypes")}</option>
                  {QUESTION_TYPES.map((qt) => (
                    <option key={qt} value={qt}>
                      {typeLabel(qt)}
                    </option>
                  ))}
                </select>
              </>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashQuestions}
                  loading={loadingTrashQuestions}
                  onToggle={() => void handleToggleQuestionsTrash()}
                />
                {!showTrashQuestions && (!qFormOpen || editingQ != null) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={tEx("newQuestionCta")}
                    tooltip={tEx("newQuestionCta")}
                    variant="primary"
                    onClick={openNewQuestion}
                  />
                ) : null}
              </div>
            }
          />
          {qFormOpen ? (
            <ExercisesQuestionForm
              editingQuestion={editingQ}
              taxonomy={taxonomy}
              setTaxonomy={setTaxonomy}
              onClose={closeQuestionForm}
              onSaved={async () => {
                await refreshQuestions();
                closeQuestionForm();
              }}
            />
          ) : null}

          {filteredQuestions.length === 0 ? (
            <EmptyStateCard
              icon={<ClipboardList className="h-5 w-5" aria-hidden="true" />}
              title={tEx("emptyBank")}
              description={tEx("subtitle")}
            />
          ) : (
            <>
              <ul className="divide-y divide-[var(--admin-border)]">
                {pagedQuestions.map((q) => (
                  <li key={q.id} className="flex flex-col justify-between gap-3 p-5 md:flex-row md:items-center">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-meta font-semibold uppercase tracking-[0.06em]">
                        <span className="rounded-pill bg-[var(--admin-accent-soft)] px-2 py-0.5 text-[var(--admin-accent)]">
                          {typeLabel(q.questionType)}
                        </span>
                        <span className="rounded-pill border border-[var(--admin-border)] px-2 py-0.5 text-[var(--admin-text)]">
                          {q.cefrLevel}
                        </span>
                        <span className="rounded-pill bg-[var(--admin-surface-muted)] px-2 py-0.5 text-[var(--admin-text-muted)]">
                          {diffLabel(q.difficulty)}
                        </span>
                        {q.media.length > 0 ? (
                          <span className="rounded-pill bg-[var(--admin-positive-soft)] px-2 py-0.5 text-[var(--admin-positive)]">
                            {tEx("mediaCount", { count: q.media.length })}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-body font-semibold text-[var(--admin-text)]">
                        <AdminTitleEditButton
                          label={q.promptPt ?? q.promptIt ?? q.id}
                          editTooltipPrefix={t("editCta")}
                          disabled={Boolean(q.deletedAt)}
                          onClick={() => openEditQuestion(q)}
                        />
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-meta text-[var(--admin-text-muted)]">
                        <span className="font-medium">{t("materials.linkedInLabel")}</span>
                        {(q.linkedReferences ?? []).length === 0 ? (
                          <span>{tEx("linkedQuestionEmpty")}</span>
                        ) : (
                          (q.linkedReferences ?? []).map((ref) => (
                            <span
                              key={ref.id}
                              className="rounded-pill border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2.5 py-0.5 font-medium text-[var(--admin-text)]"
                            >
                              {ref.kind === "QUIZ" ? tEx("kindQuiz") : tEx("kindExerciseList")}:{" "}
                              {ref.title}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {q.deletedAt ? (
                        <AdminRestoreButton
                          itemLabel={q.promptPt ?? q.promptIt ?? ""}
                          loading={restoringQId === q.id}
                          onRestore={() => void handleRestoreQuestion(q.id)}
                        />
                      ) : (
                        <>
                          <AdminActionButton
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            label={t("editCta")}
                            tooltip={`${t("editCta")}: ${q.promptPt ?? q.promptIt ?? ""}`}
                            onClick={() => openEditQuestion(q)}
                          />
                          <ConfirmInlineAction
                            triggerLabel={t("deleteCta")}
                            confirmMessage={t("confirmDeleteTitle")}
                            confirmLabel={t("confirmDeleteCta")}
                            cancelLabel={t("cancelCta")}
                            onConfirm={() => handleDeleteQuestion(q.id)}
                          />
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <AdminPagination
                totalItems={filteredQuestions.length}
                page={qPage}
                pageSize={qPageSize}
                onPageChange={setQPage}
                onPageSizeChange={setQPageSize}
              />
            </>
          )}
        </section>
    </>
  );
}
