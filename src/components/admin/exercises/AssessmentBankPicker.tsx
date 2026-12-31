"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  AdminActionButton,
  AdminSearchableEntityPicker,
  type AdminPickerItem,
} from "@/components/admin/ui";
import type { BankQuestionType, QuestionBankItemRecord } from "@/domain/assessments/types";
import type { CefrLevel, QuestionDifficulty, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { CEFR_LEVELS, DIFFICULTIES, QUESTION_TYPES } from "./options";

export interface AssessmentBankPickerProps {
  readonly taxonomy: TaxonomySnapshot;
  readonly selectedQIds: readonly string[];
  readonly setSelectedQIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly questions: readonly QuestionBankItemRecord[];
  /** Abre o buscador já expandido (ex.: lista nova sem questões selecionadas). */
  readonly initiallyOpen: boolean;
}

/**
 * Bloco "Lista selecionada / revisável + Buscador robusto do Banco" do formulário de
 * Lista/Quiz (`/admin/exercicios`).
 *
 * Mantém o estado local do buscador (aberto/fechado, termo e filtros de disciplina, CEFR,
 * dificuldade, tipo e categoria), a lista ordenável das questões selecionadas e a inclusão/
 * remoção/reordenação delas.
 *
 * @param props Taxonomia (filtros), questões do banco, seleção + setter e estado inicial do buscador.
 * @returns Bloco com botão de exibir/ocultar buscador, `AdminSearchableEntityPicker` e lista ordenável.
 * @throws Nunca lança.
 * @example
 * <AssessmentBankPicker taxonomy={taxonomy} selectedQIds={selectedQIds} setSelectedQIds={setSelectedQIds}
 *   questions={questions} initiallyOpen={editingAssessment ? editingAssessment.items.length === 0 : true} />
 */
export function AssessmentBankPicker({
  taxonomy,
  selectedQIds,
  setSelectedQIds,
  questions,
  initiallyOpen,
}: AssessmentBankPickerProps) {
  const t = useTranslations("adminStudio");
  const tEx = useTranslations("adminStudio.exercises");

  const typeLabel = (qt: BankQuestionType) => tEx(`questionTypes.${qt}`);
  const diffLabel = (d: QuestionDifficulty) => tEx(`difficulties.${d}`);

  const [bankPickerOpen, setBankPickerOpen] = useState(initiallyOpen);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerDisc, setPickerDisc] = useState("");
  const [pickerCefr, setPickerCefr] = useState<"" | CefrLevel>("");
  const [pickerDiff, setPickerDiff] = useState<"" | QuestionDifficulty>("");
  const [pickerType, setPickerType] = useState<"" | BankQuestionType>("");
  const [pickerCat, setPickerCat] = useState("");

  function moveQuestion(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= selectedQIds.length) return;
    const next = [...selectedQIds];
    const tmp = next[idx]!;
    next[idx] = next[target]!;
    next[target] = tmp;
    setSelectedQIds(next);
  }

  const questionById = useMemo(
    () => new Map(questions.map((q) => [q.id, q])),
    [questions],
  );

  const filteredBankPickerItems = useMemo<readonly AdminPickerItem[]>(() => {
    const qTerm = pickerSearch.trim().toLowerCase();
    return questions
      .filter((q) => {
        if (q.deletedAt) return false;
        if (pickerDisc && q.disciplineId !== pickerDisc) return false;
        if (pickerCefr && q.cefrLevel !== pickerCefr) return false;
        if (pickerDiff && q.difficulty !== pickerDiff) return false;
        if (pickerType && q.questionType !== pickerType) return false;
        if (pickerCat && !q.categoryIds.includes(pickerCat)) return false;
        if (qTerm) {
          const hay = `${q.promptPt ?? ""} ${q.promptIt ?? ""} ${q.explanationPt ?? ""} ${q.explanationIt ?? ""}`.toLowerCase();
          if (!hay.includes(qTerm)) return false;
        }
        return true;
      })
      .map((q) => {
        const discName = taxonomy.disciplines.find((d) => d.id === q.disciplineId)?.namePt;
        return {
          id: q.id,
          title: q.promptPt ?? q.promptIt ?? q.id,
          subtitle: q.explanationPt ?? q.explanationIt ?? null,
          alreadyLinked: selectedQIds.includes(q.id),
          badges: [
            { label: tEx(`questionTypes.${q.questionType}`), tone: "accent" },
            ...(discName ? [{ label: discName, tone: "positive" as const }] : []),
            { label: q.cefrLevel, tone: "neutral" },
            { label: tEx(`difficulties.${q.difficulty}`), tone: "neutral" },
            ...(q.media.length > 0
              ? [{ label: tEx("mediaCount", { count: q.media.length }), tone: "positive" as const }]
              : []),
          ],
        };
      });
  }, [
    questions,
    pickerSearch,
    pickerDisc,
    pickerCefr,
    pickerDiff,
    pickerType,
    pickerCat,
    selectedQIds,
    taxonomy.disciplines,
    tEx,
  ]);

  return (
                  <div className="space-y-3 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-meta font-semibold">
                        {tEx("selectedQuestionsTitle")} ({selectedQIds.length})
                      </p>
                      <AdminActionButton
                        icon={<Plus className="h-3.5 w-3.5" />}
                        label={
                          bankPickerOpen
                            ? tEx("hideBankSearchCta")
                            : tEx("openBankSearchCta")
                        }
                        tooltip={tEx("openBankSearchCta")}
                        variant={bankPickerOpen ? "outline" : "primary"}
                        onClick={() => setBankPickerOpen((prev) => !prev)}
                        className="min-h-control-sm px-3 text-meta"
                      />
                    </div>

                    {bankPickerOpen ? (
                      <AdminSearchableEntityPicker
                        searchValue={pickerSearch}
                        onSearchChange={setPickerSearch}
                        searchPlaceholder={tEx("searchBankPickerPlaceholder")}
                        clearSearchLabel={t("toolbar.clearSearch")}
                        loadMoreLabel={t("loadMoreCta")}
                        resultsCountLabel={t("toolbar.resultsCount", {
                          count: filteredBankPickerItems.length,
                        })}
                        selectLabel={tEx("includeQuestionCta")}
                        alreadyLinkedLabel={tEx("alreadyInListBadge")}
                        emptyLabel={tEx("emptyBankPicker")}
                        onSelect={(qId) => {
                          if (!selectedQIds.includes(qId)) {
                            setSelectedQIds((prev) => [...prev, qId]);
                          }
                        }}
                        filters={
                          <>
                            <select
                              aria-label={t("taxonomy.disciplineLabel")}
                              title={t("taxonomy.disciplineLabel")}
                              value={pickerDisc}
                              onChange={(e) => setPickerDisc(e.target.value)}
                              className="jp-input jp-toolbar-select py-1.5 text-meta"
                            >
                              <option value="">{tEx("allDisciplines")}</option>
                              {taxonomy.disciplines.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.namePt}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={tEx("cefrLabel")}
                              title={tEx("cefrLabel")}
                              value={pickerCefr}
                              onChange={(e) => setPickerCefr(e.target.value as "" | CefrLevel)}
                              className="jp-input jp-toolbar-select py-1.5 text-meta"
                            >
                              <option value="">{tEx("allLevels")}</option>
                              {CEFR_LEVELS.map((l) => (
                                <option key={l} value={l}>
                                  {l}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={tEx("difficultyLabel")}
                              title={tEx("difficultyLabel")}
                              value={pickerDiff}
                              onChange={(e) =>
                                setPickerDiff(e.target.value as "" | QuestionDifficulty)
                              }
                              className="jp-input jp-toolbar-select py-1.5 text-meta"
                            >
                              <option value="">{tEx("allDifficulties")}</option>
                              {DIFFICULTIES.map((d) => (
                                <option key={d} value={d}>
                                  {diffLabel(d)}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={tEx("questionTypeLabel")}
                              title={tEx("questionTypeLabel")}
                              value={pickerType}
                              onChange={(e) =>
                                setPickerType(e.target.value as "" | BankQuestionType)
                              }
                              className="jp-input jp-toolbar-select py-1.5 text-meta"
                            >
                              <option value="">{tEx("allTypes")}</option>
                              {QUESTION_TYPES.map((qt) => (
                                <option key={qt} value={qt}>
                                  {typeLabel(qt)}
                                </option>
                              ))}
                            </select>
                            {taxonomy.categories.length > 0 ? (
                              <select
                                aria-label={t("taxonomy.categoriesLabel")}
                                title={t("taxonomy.categoriesLabel")}
                                value={pickerCat}
                                onChange={(e) => setPickerCat(e.target.value)}
                                className="jp-input jp-toolbar-select py-1.5 text-meta"
                              >
                                <option value="">{t("taxonomy.categoriesLabel")}</option>
                                {taxonomy.categories.map((cat) => (
                                  <option key={cat.id} value={cat.id}>
                                    {cat.namePt}
                                  </option>
                                ))}
                              </select>
                            ) : null}
                          </>
                        }
                        items={filteredBankPickerItems}
                      />
                    ) : null}

                    <ul className="divide-y divide-[var(--admin-border)]/70">
                      {selectedQIds.map((qId, idx) => {
                        const q = questionById.get(qId);
                        if (!q) return null;
                        return (
                          <li key={qId} className="flex items-center justify-between gap-2 py-2 text-meta">
                            <span className="min-w-0 flex-1 truncate">
                              <strong>{idx + 1}.</strong> [{q.cefrLevel} · {typeLabel(q.questionType)}]{" "}
                              {q.promptPt ?? q.promptIt}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => moveQuestion(idx, -1)}
                                className="cursor-pointer rounded-control p-1 hover:bg-[var(--admin-surface-muted)]"
                                aria-label={t("moveUpCta")}
                              >
                                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveQuestion(idx, 1)}
                                className="cursor-pointer rounded-control p-1 hover:bg-[var(--admin-surface-muted)]"
                                aria-label={t("moveDownCta")}
                              >
                                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedQIds((prev) => prev.filter((id) => id !== qId))}
                                className="cursor-pointer rounded-control p-1 text-[var(--admin-alert)]"
                                aria-label={t("deleteCta")}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
  );
}
