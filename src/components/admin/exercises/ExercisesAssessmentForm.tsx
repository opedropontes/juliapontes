"use client";

import { Plus, Shuffle, Sparkles, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { TaxonomyMultiPicker } from "@/components/admin/TaxonomyMultiPicker";
import { PrerequisitesEditor } from "@/components/admin/teaching/PrerequisitesEditor";
import {
  AdminInlineFormPanel,
  FreeAreaFields,
  handleIntegerKeyDown,
  sanitizeIntegerInput,
  useAdminToast,
} from "@/components/admin/ui";
import { freeAreaUpsertFields } from "@/components/admin/ui/free-area-fields";
import { Button } from "@/components/ui/Button";
import type {
  AssessmentKind,
  AssessmentRecord,
  AssessmentSelectionMode,
  BankQuestionType,
  QuestionBankItemRecord,
} from "@/domain/assessments/types";
import type { AccessGate, ContentStatus } from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { slugifyEditorialText } from "@/domain/media/media-security";
import type { CefrLevel, QuestionDifficulty, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { AssessmentBankPicker } from "./AssessmentBankPicker";
import { CEFR_LEVELS, DIFFICULTIES, QUESTION_TYPES } from "./options";

interface DraftRule {
  readonly disciplineId: string | null;
  readonly cefrLevels: readonly CefrLevel[];
  readonly difficulties: readonly QuestionDifficulty[];
  readonly questionTypes: readonly BankQuestionType[];
  readonly categoryIds: readonly string[];
  readonly tagIds: readonly string[];
  readonly questionCount: number;
}

export interface ExercisesAssessmentFormProps {
  /** Lista/quiz em edição (ou `null` para criar um novo). */
  readonly editingAssessment: AssessmentRecord | null;
  readonly questions: readonly QuestionBankItemRecord[];
  readonly taxonomy: TaxonomySnapshot;
  readonly setTaxonomy: Dispatch<SetStateAction<TaxonomySnapshot>>;
  /** Fecha o formulário (botão Cancelar). */
  readonly onClose: () => void;
  /** Persiste no servidor: o pai recarrega a lista e fecha o formulário antes do toast de sucesso. */
  readonly onSaved: () => Promise<void> | void;
  /** Tipo pré-selecionado ao criar um novo item (listas = EXERCISE_LIST; quizzes = QUIZ). */
  readonly defaultKind?: AssessmentKind;
}

/**
 * Formulário inline de criação/edição de Lista ou Quiz (`/admin/ensino/{listas,quizzes}`).
 *
 * Cobre os 3 modos de seleção (manual, sorteio fixo revisável e dinâmico por tentativa), as
 * regras de sorteio, o buscador do banco de perguntas e a ordenação da lista selecionada.
 * O estado inicial deriva de `editingAssessment`; fechar desmonta o componente e limpa o formulário
 * (mesmo efeito do antigo `resetAssessmentForm()`). Quando `defaultKind` é informado (páginas
 * fixas de Listas/Quizzes), o tipo fica travado; não há exigência de Aula (Quiz novo =
 * `assessments.kind = 'QUIZ'`, Lista = `EXERCISE_LIST`). Inclui taxonomia N-N (categorias em
 * árvore, disciplinas e palavras-chave) e o bloco de Pré-requisitos.
 *
 * @param props Lista/quiz alvo, banco de perguntas (leitura), taxonomia compartilhada e callbacks.
 * @returns `AdminInlineFormPanel` com todos os campos + ações de sorteio/salvar.
 * @throws Nunca lança — erro de API vira toast (`saveAssessmentError`).
 * @example
 * <ExercisesAssessmentForm editingAssessment={editingA} questions={questions} taxonomy={taxonomy}
 *   setTaxonomy={setTaxonomy} defaultKind="QUIZ" onClose={closeAssessmentForm} onSaved={handleAssessmentSaved} />
 */
export function ExercisesAssessmentForm({
  editingAssessment,
  questions,
  taxonomy,
  onClose,
  onSaved,
  defaultKind,
}: ExercisesAssessmentFormProps) {
  const t = useTranslations("adminStudio");
  const tEx = useTranslations("adminStudio.exercises");
  const rawLocale = useLocale();
  const taxonomyLocale: SupportedLocale = rawLocale === "it" ? "it" : "pt";
  const { pushToast } = useAdminToast();

  const typeLabel = (qt: BankQuestionType) => tEx(`questionTypes.${qt}`);
  const diffLabel = (d: QuestionDifficulty) => tEx(`difficulties.${d}`);

  const [aLocale, setALocale] = useState<"pt" | "it">(() =>
    editingAssessment ? (editingAssessment.titlePt ? "pt" : "it") : "pt",
  );
  const [aKind, setAKind] = useState<AssessmentKind>(
    () => editingAssessment?.kind ?? defaultKind ?? "EXERCISE_LIST",
  );
  const [aMode, setAMode] = useState<AssessmentSelectionMode>(
    () => editingAssessment?.selectionMode ?? "MANUAL",
  );
  const [aDiscIds, setADiscIds] = useState<readonly string[]>(() => {
    if (editingAssessment) {
      if (editingAssessment.disciplineIds.length > 0) return [...editingAssessment.disciplineIds];
      return editingAssessment.disciplineId ? [editingAssessment.disciplineId] : [];
    }
    const first = taxonomy.disciplines[0]?.id;
    return first ? [first] : [];
  });
  const [aCefr, setACefr] = useState<CefrLevel | "">(() =>
    editingAssessment ? (editingAssessment.cefrLevel ?? "") : "A1",
  );
  const [aTitlePt, setATitlePt] = useState(() => editingAssessment?.titlePt ?? "");
  const [aTitleIt, setATitleIt] = useState(() => editingAssessment?.titleIt ?? "");
  const [aDescPt, setADescPt] = useState(() => editingAssessment?.descriptionPt ?? "");
  const [aDescIt, setADescIt] = useState(() => editingAssessment?.descriptionIt ?? "");
  const [aSlug, setASlug] = useState(() => editingAssessment?.slug ?? "");
  const [aPassing, setAPassing] = useState(() =>
    editingAssessment ? String(editingAssessment.passingScorePct) : "70",
  );
  const [aIsFree, setAIsFree] = useState(() => editingAssessment?.isFreeArea ?? false);
  const [aFreeUntil, setAFreeUntil] = useState(() => editingAssessment?.freeAreaUntil ?? "");
  const [aGate, setAGate] = useState<AccessGate>(
    () => editingAssessment?.freeAccessGate ?? "PUBLIC",
  );
  const [aStatus] = useState<ContentStatus>(
    () => editingAssessment?.status ?? "PUBLISHED",
  );
  const [aCatIds, setACatIds] = useState<readonly string[]>(
    () => editingAssessment?.categoryIds ?? [],
  );
  const [aTagIds, setATagIds] = useState<readonly string[]>(
    () => editingAssessment?.tagIds ?? [],
  );
  const [aSelectedQIds, setASelectedQIds] = useState<readonly string[]>(() =>
    editingAssessment ? editingAssessment.items.map((i) => i.questionId) : [],
  );
  const [aRules, setARules] = useState<readonly DraftRule[]>(() => {
    if (!editingAssessment) {
      return [
        {
          disciplineId: taxonomy.disciplines[0]?.id ?? null,
          cefrLevels: ["A1"],
          difficulties: ["EASY"],
          questionTypes: [],
          categoryIds: [],
          tagIds: [],
          questionCount: 5,
        },
      ];
    }
    if (editingAssessment.randomRules.length > 0) {
      return editingAssessment.randomRules.map((r) => ({
        disciplineId: r.disciplineId,
        cefrLevels: r.cefrLevels,
        difficulties: r.difficulties,
        questionTypes: r.questionTypes,
        categoryIds: r.categoryIds,
        tagIds: r.tagIds,
        questionCount: r.questionCount,
      }));
    }
    return [
      {
        disciplineId: editingAssessment.disciplineId,
        cefrLevels: ["A1"],
        difficulties: ["EASY"],
        questionTypes: [],
        categoryIds: [],
        tagIds: [],
        questionCount: 5,
      },
    ];
  });
  const [drawing, setDrawing] = useState(false);
  const [drawWarnings, setDrawWarnings] = useState<readonly string[]>([]);
  const [savingA, setSavingA] = useState(false);


  async function handleDrawQuestions() {
    setDrawing(true);
    try {
      const res = await fetch("/api/admin/assessments/draw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: aRules }),
      });
      const data = (await res.json()) as {
        questions?: readonly QuestionBankItemRecord[];
        warnings?: readonly string[];
      };
      if (res.ok && data.questions) {
        setASelectedQIds(data.questions.map((q) => q.id));
        setDrawWarnings(data.warnings ?? []);
        pushToast({
          tone: "info",
          title: tEx("drawSuccess", { count: data.questions.length }),
        });
      }
    } finally {
      setDrawing(false);
    }
  }

  async function handleSaveAssessment(e: FormEvent) {
    e.preventDefault();
    setSavingA(true);
    try {
      const baseTitle = aTitlePt.trim() || aTitleIt.trim();
      const payload = {
        ...(editingAssessment ? { id: editingAssessment.id } : {}),
        kind: defaultKind ?? aKind,
        selectionMode: aMode,
        disciplineId: aDiscIds[0] ?? null,
        disciplineIds: aDiscIds,
        cefrLevel: aCefr || null,
        slug: aSlug.trim() || slugifyEditorialText(baseTitle) || undefined,
        titlePt: aTitlePt.trim() || null,
        titleIt: aTitleIt.trim() || null,
        descriptionPt: aDescPt.trim() || null,
        descriptionIt: aDescIt.trim() || null,
        passingScorePct: Number(aPassing) || 70,
        showModelAnswerImmediately: true,
        ...freeAreaUpsertFields({ isFreeArea: aIsFree, freeAreaUntil: aFreeUntil }),
        freeAccessGate: aGate,
        status: aStatus,
        categoryIds: aCatIds,
        tagIds: aTagIds,
        items:
          aMode === "RANDOM_PER_ATTEMPT"
            ? []
            : aSelectedQIds.map((qId, idx) => ({
                questionId: qId,
                position: idx + 1,
                points: 1,
              })),
        randomRules: aMode === "MANUAL" ? [] : aRules,
      };

      const url = editingAssessment
        ? `/api/admin/assessments/${editingAssessment.id}`
        : "/api/admin/assessments";
      const res = await fetch(url, {
        method: editingAssessment ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        pushToast({ tone: "error", title: tEx("saveAssessmentError") });
        return;
      }
      await onSaved();
      pushToast({ tone: "success", title: t("savedSuccess") });
    } finally {
      setSavingA(false);
    }
  }



  return (
            <AdminInlineFormPanel
              title={editingAssessment ? tEx("editAssessmentTitle") : tEx("newAssessmentCta")}
              onSubmit={(e) => void handleSaveAssessment(e)}
              onCancel={onClose}
              cancelLabel={t("cancelCta")}
              submitLabel={t("saveCta")}
              savingLabel={t("savingCta")}
              saving={savingA}
            >
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setALocale("pt")}
                    className={`min-h-control-sm cursor-pointer rounded-pill border px-3 text-meta font-medium ${
                      aLocale === "pt"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                    }`}
                  >
                    {t("versionPtTab")} {aTitlePt.trim() ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setALocale("it")}
                    className={`min-h-control-sm cursor-pointer rounded-pill border px-3 text-meta font-medium ${
                      aLocale === "it"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                    }`}
                  >
                    {t("versionItTab")} {aTitleIt.trim() ? "✓" : ""}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="a-kind" className="text-meta font-medium">
                      {tEx("kindLabel")}
                    </label>
                    <select
                      id="a-kind"
                      value={defaultKind ?? aKind}
                      disabled={defaultKind !== undefined}
                      onChange={(e) => setAKind(e.target.value as AssessmentKind)}
                      className="jp-input text-meta"
                    >
                      <option value="EXERCISE_LIST">{tEx("kindExerciseList")}</option>
                      <option value="QUIZ">{tEx("kindQuiz")}</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="a-mode" className="text-meta font-medium">
                      {tEx("modeLabel")}
                    </label>
                    <select
                      id="a-mode"
                      value={aMode}
                      onChange={(e) => setAMode(e.target.value as AssessmentSelectionMode)}
                      className="jp-input text-meta"
                    >
                      <option value="MANUAL">{tEx("selectionModes.MANUAL")}</option>
                      <option value="RANDOM_FIXED">{tEx("selectionModes.RANDOM_FIXED")}</option>
                      <option value="RANDOM_PER_ATTEMPT">
                        {tEx("selectionModes.RANDOM_PER_ATTEMPT")}
                      </option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="a-cefr" className="text-meta font-medium">
                      {tEx("cefrLabel")}
                    </label>
                    <select
                      id="a-cefr"
                      value={aCefr}
                      onChange={(e) => setACefr(e.target.value as CefrLevel | "")}
                      className="jp-input text-meta"
                    >
                      <option value="">{tEx("allLevels")}</option>
                      {CEFR_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="a-title" className="text-meta font-medium">
                    {t("titleLabel")} ({aLocale.toUpperCase()})
                  </label>
                  <input
                    id="a-title"
                    type="text"
                    value={aLocale === "pt" ? aTitlePt : aTitleIt}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (aLocale === "pt") setATitlePt(val);
                      else setATitleIt(val);
                    }}
                    className="jp-input text-body"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 text-meta text-[var(--admin-text-muted)]">
                  <span>/gratis/exercicios/</span>
                  <input
                    type="text"
                    aria-label={t("slugLabel")}
                    value={aSlug}
                    onChange={(e) => setASlug(e.target.value)}
                    className="min-w-[160px] flex-1 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 py-1 text-meta text-[var(--admin-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setASlug(slugifyEditorialText(aTitlePt || aTitleIt))}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>{t("generateSlugAutoCta")}</span>
                  </button>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="a-desc" className="text-meta font-medium">
                    {t("excerptLabel")} ({aLocale.toUpperCase()})
                  </label>
                  <textarea
                    id="a-desc"
                    rows={2}
                    value={aLocale === "pt" ? aDescPt : aDescIt}
                    onChange={(e) =>
                      aLocale === "pt" ? setADescPt(e.target.value) : setADescIt(e.target.value)
                    }
                    className="jp-input text-meta"
                  />
                </div>

                {/* Regras de sorteio (modos automático fixo e dinâmico) */}
                {aMode !== "MANUAL" ? (
                  <div className="space-y-3 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-meta font-semibold">{tEx("rulesTitle")}</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setARules((prev) => [
                            ...prev,
                            {
                              disciplineId: aDiscIds[0] ?? null,
                              cefrLevels: ["A2"],
                              difficulties: ["MEDIUM"],
                              questionTypes: [],
                              categoryIds: [],
                              tagIds: [],
                              questionCount: 3,
                            },
                          ])
                        }
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tEx("addRuleCta")}</span>
                      </Button>
                    </div>

                    {aRules.map((rule, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center gap-2 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-2.5 text-meta"
                      >
                        <select
                          aria-label={tEx("cefrLabel")}
                          value={rule.cefrLevels[0] ?? ""}
                          onChange={(e) =>
                            setARules((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      cefrLevels: e.target.value ? [e.target.value as CefrLevel] : [],
                                    }
                                  : r,
                              ),
                            )
                          }
                          className="jp-input w-auto py-1 text-meta"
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
                          value={rule.difficulties[0] ?? ""}
                          onChange={(e) =>
                            setARules((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      difficulties: e.target.value
                                        ? [e.target.value as QuestionDifficulty]
                                        : [],
                                    }
                                  : r,
                              ),
                            )
                          }
                          className="jp-input w-auto py-1 text-meta"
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
                          value={rule.questionTypes[0] ?? ""}
                          onChange={(e) =>
                            setARules((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      questionTypes: e.target.value
                                        ? [e.target.value as BankQuestionType]
                                        : [],
                                    }
                                  : r,
                              ),
                            )
                          }
                          className="jp-input w-auto py-1 text-meta"
                        >
                          <option value="">{tEx("allTypes")}</option>
                          {QUESTION_TYPES.map((qt) => (
                            <option key={qt} value={qt}>
                              {typeLabel(qt)}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          aria-label={tEx("rulesQuantityLabel")}
                          value={String(rule.questionCount)}
                          onKeyDown={handleIntegerKeyDown}
                          onChange={(e) => {
                            const clean = sanitizeIntegerInput(e.target.value);
                            setARules((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, questionCount: Number.parseInt(clean, 10) || 1 }
                                  : r,
                              ),
                            );
                          }}
                          className="jp-input w-[72px] py-1 text-meta tabular-nums"
                        />
                        <span className="text-[var(--admin-text-muted)]">{tEx("rulesQuantityUnit")}</span>
                        {aRules.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => setARules((prev) => prev.filter((_, i) => i !== idx))}
                            className="ms-auto cursor-pointer p-1 text-[var(--admin-alert)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    ))}

                    {aMode === "RANDOM_FIXED" ? (
                      <div className="space-y-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={drawing}
                          onClick={() => void handleDrawQuestions()}
                        >
                          <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{tEx("drawNowCta")}</span>
                        </Button>
                        {drawWarnings.map((w, i) => (
                          <p key={i} className="text-meta text-[var(--color-warning-text)]">
                            {w}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {/* Lista selecionada / revisável + Buscador robusto do Banco (MANUAL ou RANDOM_FIXED) */}
                {aMode !== "RANDOM_PER_ATTEMPT" ? (
                  <AssessmentBankPicker
                    taxonomy={taxonomy}
                    selectedQIds={aSelectedQIds}
                    setSelectedQIds={setASelectedQIds}
                    questions={questions}
                    initiallyOpen={
                      editingAssessment ? editingAssessment.items.length === 0 : true
                    }
                  />
                ) : null}
              </div>

              <div className="space-y-4">
                {aKind === "QUIZ" ? (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="a-passing" className="text-meta font-medium">
                      {tEx("passingScoreLabel")}
                    </label>
                    <input
                      id="a-passing"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={aPassing}
                      onKeyDown={handleIntegerKeyDown}
                      onChange={(e) => setAPassing(sanitizeIntegerInput(e.target.value))}
                      className="jp-input text-meta tabular-nums"
                    />
                  </div>
                ) : null}

                <div className="space-y-2 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3">
                  <FreeAreaFields
                    idPrefix="assessment"
                    isFreeArea={aIsFree}
                    freeAreaUntil={aFreeUntil}
                    onIsFreeAreaChange={setAIsFree}
                    onFreeAreaUntilChange={setAFreeUntil}
                    disabled={savingA}
                  />
                  {aIsFree ? (
                    <select
                      aria-label={t("freeAreaToggleLabel")}
                      value={aGate}
                      onChange={(e) => setAGate(e.target.value as AccessGate)}
                      className="jp-input text-meta"
                    >
                      <option value="PUBLIC">{t("accessGatePublic")}</option>
                      <option value="FREE_ACCOUNT">{t("accessGateAccount")}</option>
                    </select>
                  ) : null}
                </div>

                <fieldset className="space-y-2">
                  <legend className="text-meta font-semibold text-[var(--admin-text)]">
                    {t("taxonomy.classificationLegend")}
                  </legend>
                  <TaxonomyMultiPicker
                    idPrefix="assessment-taxonomy"
                    locale={taxonomyLocale}
                    taxonomy={taxonomy}
                    selectedCategoryIds={aCatIds}
                    selectedDisciplineIds={aDiscIds}
                    selectedTagIds={aTagIds}
                    onCategoryIdsChange={setACatIds}
                    onDisciplineIdsChange={setADiscIds}
                    onTagIdsChange={setATagIds}
                    disabled={savingA}
                  />
                </fieldset>

                <PrerequisitesEditor
                  entityType="ASSESSMENT"
                  entityId={editingAssessment?.id ?? null}
                  locale={taxonomyLocale}
                  disabled={savingA}
                />
              </div>
              </div>
            </AdminInlineFormPanel>
  );
}

