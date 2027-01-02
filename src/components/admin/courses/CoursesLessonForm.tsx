"use client";

import { Save, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { TaxonomyMultiPicker } from "@/components/admin/TaxonomyMultiPicker";
import { ContentLinksEditor } from "@/components/admin/teaching/ContentLinksEditor";
import {
  EntityDetailTabs,
  type EntityDetailTab,
} from "@/components/admin/teaching/EntityDetailTabs";
import { PrerequisitesEditor } from "@/components/admin/teaching/PrerequisitesEditor";
import {
  AdminActionButton,
  AdminInlineFormPanel,
  FreeAreaFields,
  handleIntegerKeyDown,
  sanitizeIntegerInput,
  useAdminToast,
} from "@/components/admin/ui";
import { freeAreaUpsertFields } from "@/components/admin/ui/free-area-fields";
import type { AdminLibraryLessonRecord } from "@/domain/admin/types";
import type { VideoProvider } from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { useTranslateKey } from "@/i18n/translate-key";
import {
  isLessonDetailTabId,
  lessonDetailTabs,
  lessonTitle,
  type LessonDetailTabId,
} from "./courses-helpers";

export interface CoursesLessonFormProps {
  /** Aula em edição; `null` cria uma nova aula na biblioteca. */
  readonly lesson: AdminLibraryLessonRecord | null;
  /** Snapshot de taxonomia para os seletores N-N (categorias em árvore, disciplinas, palavras-chave). */
  readonly taxonomy: TaxonomySnapshot;
  /** Idioma da interface (`pt` | `it`). */
  readonly locale: SupportedLocale;
  readonly onCancel: () => void;
  readonly onSaved: () => void;
  /** Aba inicial (padrão `data`; útil em testes/deep-link). */
  readonly initialTab?: LessonDetailTabId;
}

const VIDEO_PROVIDERS: readonly VideoProvider[] = ["YOUTUBE", "BUNNY_STREAM", "CLOUDFLARE_STREAM"];

/**
 * Formulário inline de criação/edição de aula da biblioteca (`/admin/ensino/aulas`, Estúdio IA v2
 * 6b — `juliapontes#117` — e v3 Fase E5 — `juliapontes#125`): ao editar, usa `EntityDetailTabs`
 * com as abas `Dados` (títulos/resumos/notas PT+IT, provedor e ID do vídeo, duração, prévia
 * gratuita, base do Tutor de Idiomas e classificação N-N via `TaxonomyMultiPicker`),
 * `Pré-requisitos` (`PrerequisitesEditor entityType="LESSON"`), `Materiais de Apoio`, `Listas de
 * Exercícios` e `Quizzes` (`ContentLinksEditor parentType="LESSON"`). Ao criar, só a aba `Dados`
 * fica ativa e as abas de relação ficam desabilitadas com a dica de salvar o item. `POST
 * /api/admin/lessons` (nova) ou `PATCH /api/admin/lessons/:id` (edição) — nunca altera vínculos
 * com cursos.
 *
 * @param props Aula em edição (ou `null`), taxonomia, locale, aba inicial + callbacks de cancelar/salvo.
 * @returns Abas de detalhe + `AdminInlineFormPanel` com os campos da aula na aba Dados.
 * @throws Nunca lança — falhas de API viram toast com a `messageKey` retornada.
 * @example
 * <CoursesLessonForm lesson={editing} taxonomy={taxonomy} locale="pt" onCancel={close} onSaved={() => { close(); list.reload(); }} />
 */
export function CoursesLessonForm({
  lesson,
  taxonomy,
  locale,
  onCancel,
  onSaved,
  initialTab = "data",
}: CoursesLessonFormProps) {
  const t = useTranslations("adminStudio.lessons");
  const tStudio = useTranslations();
  const tTax = useTranslations("adminStudio.taxonomy");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [activeTab, setActiveTab] = useState<LessonDetailTabId>(initialTab);
  const saveFirstHint = tStudio("adminStudio.entityTabs.saveFirstHint");
  const tabs: readonly EntityDetailTab[] = lessonDetailTabs({
    editing: lesson !== null,
    labelFor: (id) => tStudio(`adminStudio.entityTabs.${id}`),
    saveFirstHint,
  });
  const editingExisting = lesson !== null && activeTab !== "data";

  const [titlePt, setTitlePt] = useState(lesson?.titlePt ?? "");
  const [titleIt, setTitleIt] = useState(lesson?.titleIt ?? "");
  const [summaryPt, setSummaryPt] = useState(lesson?.summaryPt ?? "");
  const [summaryIt, setSummaryIt] = useState(lesson?.summaryIt ?? "");
  const [contentNotesPt, setContentNotesPt] = useState(lesson?.contentNotesPt ?? "");
  const [contentNotesIt, setContentNotesIt] = useState(lesson?.contentNotesIt ?? "");
  const [videoProvider, setVideoProvider] = useState<VideoProvider | "">(
    lesson?.videoProvider ?? "",
  );
  const [videoExternalId, setVideoExternalId] = useState(lesson?.videoExternalId ?? "");
  const [durationSeconds, setDurationSeconds] = useState(String(lesson?.durationSeconds ?? 600));
  const [isFreePreview, setIsFreePreview] = useState(lesson?.isFreePreview ?? false);
  const [isFreeArea, setIsFreeArea] = useState(lesson?.isFreeArea ?? false);
  const [freeAreaUntil, setFreeAreaUntil] = useState(lesson?.freeAreaUntil ?? "");
  const [indexInTutor, setIndexInTutor] = useState(lesson?.indexInTutor ?? false);
  const [categoryIds, setCategoryIds] = useState<readonly string[]>(lesson?.categoryIds ?? []);
  const [disciplineIds, setDisciplineIds] = useState<readonly string[]>(
    lesson?.disciplineIds ?? [],
  );
  const [tagIds, setTagIds] = useState<readonly string[]>(lesson?.tagIds ?? []);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedDuration = Number(durationSeconds);
    if (!Number.isInteger(parsedDuration) || parsedDuration < 0 || parsedDuration > 36_000) {
      pushToast({ tone: "error", title: t("durationSecondsInvalid") });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        titlePt: titlePt.trim(),
        titleIt: titleIt.trim(),
        summaryPt: summaryPt.trim(),
        summaryIt: summaryIt.trim(),
        contentNotesPt: contentNotesPt.trim(),
        contentNotesIt: contentNotesIt.trim(),
        videoProvider: videoProvider || null,
        videoExternalId: videoExternalId.trim() || null,
        durationSeconds: parsedDuration,
        isFreePreview,
        ...freeAreaUpsertFields({ isFreeArea, freeAreaUntil }),
        indexInTutor,
        categoryIds,
        disciplineIds,
        tagIds,
      };
      const res = lesson
        ? await fetch(`/api/admin/lessons/${lesson.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/admin/lessons", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
      const data = (await res.json().catch(() => ({}))) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title:
            data.error?.messageKey !== undefined
              ? translateKey(data.error.messageKey)
              : t("saveFailed"),
        });
        return;
      }
      pushToast({ tone: "success", title: t("savedToast") });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <EntityDetailTabs
      tabs={tabs}
      active={activeTab}
      onChange={(id) => {
        if (isLessonDetailTabId(id)) setActiveTab(id);
      }}
      hint={lesson === null ? saveFirstHint : undefined}
    >
      {lesson === null || activeTab === "data" ? (
        <AdminInlineFormPanel
          title={lesson ? t("formTitleEdit") : t("formTitleNew")}
          submitIcon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          onCancel={onCancel}
          cancelLabel={t("cancelCta")}
          submitLabel={t("saveCta")}
          saving={saving}
          savingLabel={t("savingCta")}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="lesson-form-title-pt" className="text-meta font-medium">
                {t("titlePtLabel")}
              </label>
              <input
                id="lesson-form-title-pt"
                type="text"
                required
                minLength={2}
                maxLength={180}
                value={titlePt}
                onChange={(e) => setTitlePt(e.target.value)}
                className="jp-input"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="lesson-form-title-it" className="text-meta font-medium">
                {t("titleItLabel")}
              </label>
              <input
                id="lesson-form-title-it"
                type="text"
                required
                minLength={2}
                maxLength={180}
                value={titleIt}
                onChange={(e) => setTitleIt(e.target.value)}
                className="jp-input"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="lesson-form-summary-pt" className="text-meta font-medium">
                {t("summaryPtLabel")}
              </label>
              <input
                id="lesson-form-summary-pt"
                type="text"
                required
                minLength={2}
                maxLength={600}
                value={summaryPt}
                onChange={(e) => setSummaryPt(e.target.value)}
                className="jp-input"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="lesson-form-summary-it" className="text-meta font-medium">
                {t("summaryItLabel")}
              </label>
              <input
                id="lesson-form-summary-it"
                type="text"
                required
                minLength={2}
                maxLength={600}
                value={summaryIt}
                onChange={(e) => setSummaryIt(e.target.value)}
                className="jp-input"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="lesson-form-notes-pt" className="text-meta font-medium">
                {t("notesPtLabel")}
              </label>
              <textarea
                id="lesson-form-notes-pt"
                required
                minLength={2}
                maxLength={8000}
                rows={4}
                value={contentNotesPt}
                onChange={(e) => setContentNotesPt(e.target.value)}
                className="jp-input"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="lesson-form-notes-it" className="text-meta font-medium">
                {t("notesItLabel")}
              </label>
              <textarea
                id="lesson-form-notes-it"
                required
                minLength={2}
                maxLength={8000}
                rows={4}
                value={contentNotesIt}
                onChange={(e) => setContentNotesIt(e.target.value)}
                className="jp-input"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="lesson-form-video-provider" className="text-meta font-medium">
                {t("videoProviderLabel")}
              </label>
              <select
                id="lesson-form-video-provider"
                value={videoProvider}
                onChange={(e) => setVideoProvider(e.target.value as VideoProvider | "")}
                className="jp-input"
              >
                <option value="">{t("videoProviderNone")}</option>
                {VIDEO_PROVIDERS.map((provider) => (
                  <option key={provider} value={provider}>
                    {provider}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="lesson-form-video-id" className="text-meta font-medium">
                {t("videoExternalIdLabel")}
              </label>
              <input
                id="lesson-form-video-id"
                type="text"
                maxLength={120}
                value={videoExternalId}
                onChange={(e) => setVideoExternalId(e.target.value)}
                className="jp-input"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="lesson-form-duration" className="text-meta font-medium">
                {t("durationSecondsLabel")}
              </label>
              <input
                id="lesson-form-duration"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                value={durationSeconds}
                onKeyDown={handleIntegerKeyDown}
                onChange={(e) => setDurationSeconds(sanitizeIntegerInput(e.target.value))}
                className="jp-input tabular-nums"
              />
            </div>
            <div className="flex flex-col justify-end gap-2">
              <label className="inline-flex items-center gap-2 text-meta text-[var(--admin-text)]">
                <input
                  id="lesson-form-free-preview"
                  type="checkbox"
                  checked={isFreePreview}
                  onChange={(e) => setIsFreePreview(e.target.checked)}
                  className="h-6 w-6 accent-[var(--admin-accent)]"
                />
                <span>{t("freePreviewLabel")}</span>
              </label>
              <label className="inline-flex items-center gap-2 text-meta text-[var(--admin-text)]">
                <input
                  id="lesson-form-index-tutor"
                  type="checkbox"
                  checked={indexInTutor}
                  onChange={(e) => setIndexInTutor(e.target.checked)}
                  className="h-6 w-6 accent-[var(--admin-accent)]"
                />
                <span>{t("indexInTutorLabel")}</span>
              </label>
            </div>
          </div>

          <fieldset className="space-y-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
            <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
              {tTax("classificationLegend")}
            </legend>
            <TaxonomyMultiPicker
              idPrefix="lesson-taxonomy"
              locale={locale}
              taxonomy={taxonomy}
              selectedCategoryIds={categoryIds}
              selectedDisciplineIds={disciplineIds}
              selectedTagIds={tagIds}
              onCategoryIdsChange={setCategoryIds}
              onDisciplineIdsChange={setDisciplineIds}
              onTagIdsChange={setTagIds}
              disabled={saving}
            />
          </fieldset>

          <fieldset className="space-y-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
            <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
              {tStudio("adminStudio.freeAreaLegend")}
            </legend>
            <FreeAreaFields
              idPrefix="lesson"
              isFreeArea={isFreeArea}
              freeAreaUntil={freeAreaUntil}
              onIsFreeAreaChange={setIsFreeArea}
              onFreeAreaUntilChange={setFreeAreaUntil}
              disabled={saving}
            />
          </fieldset>
        </AdminInlineFormPanel>
      ) : editingExisting ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--admin-border)] px-4 py-3 sm:px-6">
            <p className="min-w-0 truncate text-meta text-[var(--admin-text-muted)]">
              {t("formTitleEdit")}:{" "}
              <span className="font-medium text-[var(--admin-text)]">
                {lessonTitle(lesson, locale)}
              </span>
            </p>
            <AdminActionButton
              icon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
              label={tStudio("adminStudio.entityTabs.closeCta")}
              tooltip={tStudio("adminStudio.entityTabs.closeCta")}
              variant="outline"
              disabled={saving}
              onClick={onCancel}
              className="min-h-control-sm px-3 text-meta"
            />
          </div>
          {activeTab === "prerequisites" ? (
            <div className="p-4 sm:p-6">
              <PrerequisitesEditor
                entityType="LESSON"
                entityId={lesson.id}
                locale={locale}
                disabled={saving}
              />
            </div>
          ) : (
            <div className="p-4 sm:p-6">
              <ContentLinksEditor
                parentType="LESSON"
                parentId={lesson.id}
                kind={
                  activeTab === "materials"
                    ? "MATERIAL"
                    : activeTab === "lists"
                      ? "EXERCISE_LIST"
                      : "QUIZ"
                }
                locale={locale}
                disabled={saving}
              />
            </div>
          )}
        </>
      ) : null}
    </EntityDetailTabs>
  );
}
