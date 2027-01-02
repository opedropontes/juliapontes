"use client";

import { ImagePlus, Plus, Trash2, Video } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { MediaLibraryModal } from "@/components/admin/MediaLibraryModal";
import { TaxonomyMultiPicker } from "@/components/admin/TaxonomyMultiPicker";
import { PrerequisitesEditor } from "@/components/admin/teaching/PrerequisitesEditor";
import { AdminActionButton, AdminInlineFormPanel, useAdminToast } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import type { MediaAssetRecord } from "@/domain/admin/types";
import type {
  BankQuestionType,
  QuestionBankItemRecord,
  QuestionMediaKind,
  QuestionOptionItem,
} from "@/domain/assessments/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { parseYouTubeVideoInput } from "@/domain/media/media-embed";
import type { CefrLevel, QuestionDifficulty, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { CEFR_LEVELS, DIFFICULTIES, QUESTION_TYPES } from "./options";

interface DraftMedia {
  readonly mediaKind: QuestionMediaKind;
  readonly mediaAssetId: string | null;
  readonly publicUrl: string | null;
  readonly videoExternalId: string | null;
  readonly label: string;
}

const DEFAULT_OPTIONS: readonly QuestionOptionItem[] = [
  { key: "A", labelPt: "", labelIt: "" },
  { key: "B", labelPt: "", labelIt: "" },
  { key: "C", labelPt: "", labelIt: "" },
  { key: "D", labelPt: "", labelIt: "" },
];

function optionKeyAt(index: number): string {
  return String.fromCharCode(65 + index);
}

export interface ExercisesQuestionFormProps {
  /** Pergunta em edição (ou `null` para criar uma nova). */
  readonly editingQuestion: QuestionBankItemRecord | null;
  readonly taxonomy: TaxonomySnapshot;
  readonly setTaxonomy: Dispatch<SetStateAction<TaxonomySnapshot>>;
  /** Fecha o formulário (botão Cancelar). */
  readonly onClose: () => void;
  /** Persiste no servidor: o pai recarrega a lista e fecha o formulário antes do toast de sucesso. */
  readonly onSaved: () => Promise<void> | void;
}

/**
 * Formulário inline de criação/edição de pergunta do Banco de Perguntas.
 *
 * O estado inicial vem de `editingQuestion` (edição) ou dos defaults (nova pergunta); como o pai
 * desmonta o componente ao fechar, reabrir sempre recria o formulário limpo — mesmo efeito do
 * antigo `resetQuestionForm()`. Inclui abas PT/IT, CEFR, dificuldade, opções, taxonomia N-N
 * (categorias em árvore, disciplinas e palavras-chave), bloco de Pré-requisitos e mídia
 * (áudio/imagem/vídeo, biblioteca ou YouTube).
 *
 * @param props Pergunta alvo, taxonomia compartilhada e callbacks de fechar/salvar.
 * @returns `AdminInlineFormPanel` com os campos da pergunta + `MediaLibraryModal`.
 * @throws Nunca lança — erro de API vira toast (`saveQuestionError`).
 * @example
 * <ExercisesQuestionForm editingQuestion={editingQ} taxonomy={taxonomy} setTaxonomy={setTaxonomy}
 *   onClose={closeQuestionForm} onSaved={async () => { await refreshQuestions(); closeQuestionForm(); }} />
 */
export function ExercisesQuestionForm({
  editingQuestion,
  taxonomy,
  onClose,
  onSaved,
}: ExercisesQuestionFormProps) {
  const t = useTranslations("adminStudio");
  const tEx = useTranslations("adminStudio.exercises");
  const rawLocale = useLocale();
  const taxonomyLocale: SupportedLocale = rawLocale === "it" ? "it" : "pt";
  const { pushToast } = useAdminToast();

  const typeLabel = (qt: BankQuestionType) => tEx(`questionTypes.${qt}`);
  const diffLabel = (d: QuestionDifficulty) => tEx(`difficulties.${d}`);

  const [qLocale, setQLocale] = useState<"pt" | "it">(() =>
    editingQuestion ? (editingQuestion.promptPt ? "pt" : "it") : "pt",
  );
  const [qDiscIds, setQDiscIds] = useState<readonly string[]>(() => {
    if (editingQuestion) {
      if (editingQuestion.disciplineIds.length > 0) return [...editingQuestion.disciplineIds];
      return editingQuestion.disciplineId ? [editingQuestion.disciplineId] : [];
    }
    const first = taxonomy.disciplines[0]?.id;
    return first ? [first] : [];
  });
  const [qType, setQType] = useState<BankQuestionType>(
    () => editingQuestion?.questionType ?? "MULTIPLE_CHOICE",
  );
  const [qCefr, setQCefr] = useState<CefrLevel>(() => editingQuestion?.cefrLevel ?? "A1");
  const [qDiff, setQDiff] = useState<QuestionDifficulty>(
    () => editingQuestion?.difficulty ?? "MEDIUM",
  );
  const [qPromptPt, setQPromptPt] = useState(() => editingQuestion?.promptPt ?? "");
  const [qPromptIt, setQPromptIt] = useState(() => editingQuestion?.promptIt ?? "");
  const [qOptions, setQOptions] = useState<readonly QuestionOptionItem[]>(() =>
    editingQuestion && editingQuestion.options.length > 0 ? editingQuestion.options : DEFAULT_OPTIONS,
  );
  const [qCorrect, setQCorrect] = useState(() =>
    editingQuestion
      ? (editingQuestion.correctAnswer ??
        (editingQuestion.questionType === "TRUE_FALSE" ? "TRUE" : "A"))
      : "A",
  );
  const [qExplPt, setQExplPt] = useState(() => editingQuestion?.explanationPt ?? "");
  const [qExplIt, setQExplIt] = useState(() => editingQuestion?.explanationIt ?? "");
  const [qCatIds, setQCatIds] = useState<readonly string[]>(
    () => editingQuestion?.categoryIds ?? [],
  );
  const [qTagIds, setQTagIds] = useState<readonly string[]>(() => editingQuestion?.tagIds ?? []);
  const [qMedia, setQMedia] = useState<readonly DraftMedia[]>(() =>
    editingQuestion
      ? editingQuestion.media.map((m) => ({
          mediaKind: m.mediaKind,
          mediaAssetId: m.mediaAssetId,
          publicUrl: m.publicUrl,
          videoExternalId: m.videoExternalId,
          label: m.captionPt ?? m.videoExternalId ?? m.mediaKind,
        }))
      : [],
  );
  const [qYoutubeId, setQYoutubeId] = useState("");
  const [savingQ, setSavingQ] = useState(false);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);

  function handleAddOption() {
    setQOptions((prev) => {
      if (prev.length >= 26) return prev;
      return [...prev, { key: optionKeyAt(prev.length), labelPt: "", labelIt: "" }];
    });
  }

  function handleRemoveOption(removeIdx: number) {
    setQOptions((prev) => {
      if (prev.length <= 2) return prev;
      const removedKey = prev[removeIdx]?.key;
      const next = prev
        .filter((_, idx) => idx !== removeIdx)
        .map((item, idx) => ({ ...item, key: optionKeyAt(idx) }));

      setQCorrect((curr) => {
        if (!removedKey || curr === removedKey) return next[0]?.key ?? "A";
        const oldIdx = prev.findIndex((o) => o.key === curr);
        if (oldIdx === -1) return next[0]?.key ?? "A";
        const shiftedIdx = oldIdx > removeIdx ? oldIdx - 1 : oldIdx;
        return optionKeyAt(shiftedIdx);
      });

      return next;
    });
  }


  async function handleSaveQuestion(e: FormEvent) {
    e.preventDefault();
    setSavingQ(true);
    try {
      const filteredOptions =
        qType === "MULTIPLE_CHOICE"
          ? qOptions.filter((o) => o.labelPt?.trim() || o.labelIt?.trim())
          : [];
      const payload = {
        ...(editingQuestion ? { id: editingQuestion.id } : {}),
        disciplineId: qDiscIds[0] ?? null,
        disciplineIds: qDiscIds,
        questionType: qType,
        cefrLevel: qCefr,
        difficulty: qDiff,
        promptPt: qPromptPt.trim() || null,
        promptIt: qPromptIt.trim() || null,
        options: filteredOptions,
        correctAnswer: qType === "ESSAY" ? (qCorrect.trim() || null) : qCorrect.trim(),
        explanationPt: qExplPt.trim() || null,
        explanationIt: qExplIt.trim() || null,
        isActive: true,
        categoryIds: qCatIds,
        tagIds: qTagIds,
        media: qMedia.map((m, idx) => ({
          mediaKind: m.mediaKind,
          mediaAssetId: m.mediaAssetId,
          videoProvider: m.videoExternalId ? "YOUTUBE" : null,
          videoExternalId: m.videoExternalId,
          captionPt: m.label,
          position: idx + 1,
        })),
      };

      const url = editingQuestion
        ? `/api/admin/questions/${editingQuestion.id}`
        : "/api/admin/questions";
      const res = await fetch(url, {
        method: editingQuestion ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        pushToast({ tone: "error", title: tEx("saveQuestionError") });
        return;
      }
      await onSaved();
      pushToast({ tone: "success", title: t("savedSuccess") });
    } finally {
      setSavingQ(false);
    }
  }


  return (
    <>
            <AdminInlineFormPanel
              title={editingQuestion ? tEx("editQuestionTitle") : tEx("newQuestionCta")}
              onSubmit={(e) => void handleSaveQuestion(e)}
              onCancel={onClose}
              cancelLabel={t("cancelCta")}
              submitLabel={t("saveCta")}
              savingLabel={t("savingCta")}
              saving={savingQ}
            >
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQLocale("pt")}
                    className={`min-h-control-sm cursor-pointer rounded-pill border px-3 text-meta font-medium ${
                      qLocale === "pt"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                    }`}
                  >
                    {t("versionPtTab")} {qPromptPt.trim() ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQLocale("it")}
                    className={`min-h-control-sm cursor-pointer rounded-pill border px-3 text-meta font-medium ${
                      qLocale === "it"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                    }`}
                  >
                    {t("versionItTab")} {qPromptIt.trim() ? "✓" : ""}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="q-type" className="text-meta font-medium">
                      {tEx("questionTypeLabel")}
                    </label>
                    <select
                      id="q-type"
                      value={qType}
                      onChange={(e) => {
                        const next = e.target.value as BankQuestionType;
                        setQType(next);
                        if (next === "TRUE_FALSE") setQCorrect("TRUE");
                        else if (next === "MULTIPLE_CHOICE") setQCorrect("A");
                        else setQCorrect("");
                      }}
                      className="jp-input text-meta"
                    >
                      {QUESTION_TYPES.map((qt) => (
                        <option key={qt} value={qt}>
                          {typeLabel(qt)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="q-cefr" className="text-meta font-medium">
                      {tEx("cefrLabel")}
                    </label>
                    <select
                      id="q-cefr"
                      value={qCefr}
                      onChange={(e) => setQCefr(e.target.value as CefrLevel)}
                      className="jp-input text-meta"
                    >
                      {CEFR_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="q-diff" className="text-meta font-medium">
                      {tEx("difficultyLabel")}
                    </label>
                    <select
                      id="q-diff"
                      value={qDiff}
                      onChange={(e) => setQDiff(e.target.value as QuestionDifficulty)}
                      className="jp-input text-meta"
                    >
                      {DIFFICULTIES.map((d) => (
                        <option key={d} value={d}>
                          {diffLabel(d)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="q-prompt" className="text-meta font-medium">
                    {tEx("promptLabel")} ({qLocale.toUpperCase()})
                  </label>
                  <textarea
                    id="q-prompt"
                    rows={3}
                    value={qLocale === "pt" ? qPromptPt : qPromptIt}
                    onChange={(e) =>
                      qLocale === "pt" ? setQPromptPt(e.target.value) : setQPromptIt(e.target.value)
                    }
                    className="jp-input text-body"
                  />
                </div>

                {qType === "MULTIPLE_CHOICE" ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-meta font-medium">
                        {tEx("optionsLabel")} ({qOptions.length})
                      </p>
                      <AdminActionButton
                        icon={<Plus className="h-3.5 w-3.5" />}
                        label={tEx("addOptionCta")}
                        tooltip={tEx("addOptionCta")}
                        disabled={qOptions.length >= 26}
                        onClick={handleAddOption}
                        className="min-h-control-sm px-3 text-meta"
                      />
                    </div>
                    {qOptions.map((opt, idx) => (
                      <div key={opt.key} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="q-correct-mc"
                          checked={qCorrect === opt.key}
                          onChange={() => setQCorrect(opt.key)}
                          aria-label={`${opt.key}`}
                          title={`${tEx("markCorrectOptionTooltip")}: ${opt.key}`}
                          className="h-6 w-6 accent-[var(--admin-positive)]"
                        />
                        <span className="w-6 text-meta font-semibold">{opt.key}</span>
                        <input
                          type="text"
                          placeholder={`${tEx("optionPlaceholder")} ${opt.key}`}
                          value={qLocale === "pt" ? (opt.labelPt ?? "") : (opt.labelIt ?? "")}
                          onChange={(e) => {
                            const val = e.target.value;
                            setQOptions((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? qLocale === "pt"
                                    ? { ...item, labelPt: val }
                                    : { ...item, labelIt: val }
                                  : item,
                              ),
                            );
                          }}
                          className="jp-input flex-1 text-meta"
                        />
                        {qOptions.length > 2 ? (
                          <button
                            type="button"
                            title={`${tEx("removeOptionCta")} ${opt.key}`}
                            aria-label={`${tEx("removeOptionCta")} ${opt.key}`}
                            onClick={() => handleRemoveOption(idx)}
                            className="cursor-pointer rounded-control p-1.5 text-[var(--admin-alert)] hover:bg-[var(--admin-alert-soft)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : qType === "TRUE_FALSE" ? (
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-meta font-medium">
                      <input
                        type="radio"
                        name="q-tf"
                        checked={qCorrect === "TRUE"}
                        onChange={() => setQCorrect("TRUE")}
                        className="h-6 w-6 accent-[var(--admin-accent)]"
                      />
                      {tEx("trueLabel")}
                    </label>
                    <label className="inline-flex items-center gap-2 text-meta font-medium">
                      <input
                        type="radio"
                        name="q-tf"
                        checked={qCorrect === "FALSE"}
                        onChange={() => setQCorrect("FALSE")}
                        className="h-6 w-6 accent-[var(--admin-accent)]"
                      />
                      {tEx("falseLabel")}
                    </label>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="q-correct-text" className="text-meta font-medium">
                      {qType === "FILL_BLANK"
                        ? tEx("fillBlankAnswerLabel")
                        : tEx("essayModelAnswerLabel")}
                    </label>
                    <input
                      id="q-correct-text"
                      type="text"
                      value={qCorrect}
                      onChange={(e) => setQCorrect(e.target.value)}
                      className="jp-input text-meta"
                    />
                  </div>
                )}

                <div className="flex flex-col gap-1">
                  <label htmlFor="q-expl" className="text-meta font-medium">
                    {tEx("explanationLabel")} ({qLocale.toUpperCase()})
                  </label>
                  <textarea
                    id="q-expl"
                    rows={2}
                    value={qLocale === "pt" ? qExplPt : qExplIt}
                    onChange={(e) =>
                      qLocale === "pt" ? setQExplPt(e.target.value) : setQExplIt(e.target.value)
                    }
                    className="jp-input text-meta"
                  />
                </div>

                {/* Mídia vinculada */}
                <div className="space-y-2 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-meta font-semibold">{tEx("attachedMediaLabel")}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-control-sm"
                      onClick={() => setMediaModalOpen(true)}
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tEx("attachMediaCta")}</span>
                    </Button>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="url"
                      aria-label={t("materials.videoUrlLabel")}
                      placeholder={t("materials.videoUrlPlaceholder")}
                      value={qYoutubeId}
                      onChange={(e) => setQYoutubeId(e.target.value)}
                      className="jp-input text-meta"
                    />
                    <AdminActionButton
                      icon={<Video className="h-3.5 w-3.5" />}
                      label={t("materials.typeVideo")}
                      tooltip={t("materials.videoUrlLabel")}
                      disabled={!qYoutubeId.trim()}
                      onClick={() => {
                        const vid = parseYouTubeVideoInput(qYoutubeId);
                        if (!vid) {
                          pushToast({ tone: "error", title: t("materials.videoUrlInvalid") });
                          return;
                        }
                        setQMedia((prev) => [
                          ...prev,
                          {
                            mediaKind: "VIDEO",
                            mediaAssetId: null,
                            publicUrl: null,
                            videoExternalId: vid,
                            label: `YouTube: https://youtu.be/${vid}`,
                          },
                        ]);
                        setQYoutubeId("");
                      }}
                    />
                  </div>

                  {qMedia.length > 0 ? (
                    <ul className="space-y-2">
                      {qMedia.map((m, idx) => (
                        <li
                          key={`${m.mediaAssetId ?? m.videoExternalId}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 px-3 py-2 text-meta"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-medium">{m.mediaKind} · {m.label}</p>
                            {m.mediaKind === "AUDIO" && m.publicUrl ? (
                              <audio controls preload="metadata" src={m.publicUrl} className="mt-1 h-8 w-full max-w-[320px]" />
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() => setQMedia((prev) => prev.filter((_, i) => i !== idx))}
                            className="cursor-pointer rounded-control p-1 text-[var(--admin-alert)] hover:bg-[var(--admin-alert-soft)]"
                            aria-label={t("deleteCta")}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>

              <div className="space-y-4">
                <fieldset className="space-y-2">
                  <legend className="text-meta font-semibold text-[var(--admin-text)]">
                    {t("taxonomy.classificationLegend")}
                  </legend>
                  <TaxonomyMultiPicker
                    idPrefix="question-taxonomy"
                    locale={taxonomyLocale}
                    taxonomy={taxonomy}
                    selectedCategoryIds={qCatIds}
                    selectedDisciplineIds={qDiscIds}
                    selectedTagIds={qTagIds}
                    onCategoryIdsChange={setQCatIds}
                    onDisciplineIdsChange={setQDiscIds}
                    onTagIdsChange={setQTagIds}
                    disabled={savingQ}
                  />
                </fieldset>

                <PrerequisitesEditor
                  entityType="QUESTION"
                  entityId={editingQuestion?.id ?? null}
                  locale={taxonomyLocale}
                  disabled={savingQ}
                />
              </div>
              </div>
            </AdminInlineFormPanel>

      <MediaLibraryModal
        open={mediaModalOpen}
        onClose={() => setMediaModalOpen(false)}
        onSelectAsset={(asset: MediaAssetRecord) => {
          const mediaKind: QuestionMediaKind =
            asset.kind === "AUDIO_CLIP"
              ? "AUDIO"
              : asset.kind === "VIDEO_CLIP"
                ? "VIDEO"
                : "IMAGE";
          setQMedia((prev) => [
            ...prev,
            {
              mediaKind,
              mediaAssetId: asset.id.startsWith("local-") ? null : asset.id,
              publicUrl: asset.publicUrl,
              videoExternalId: null,
              label: asset.altPt,
            },
          ]);
        }}
      />
    </>
  );
}
