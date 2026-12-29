"use client";

import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { TaxonomyMultiPicker } from "@/components/admin/TaxonomyMultiPicker";
import { PrerequisitesEditor } from "@/components/admin/teaching/PrerequisitesEditor";
import {
  AdminInlineFormPanel,
  handleIntegerKeyDown,
  sanitizeIntegerInput,
  useAdminToast,
} from "@/components/admin/ui";
import type { AdminLibraryLessonRecord } from "@/domain/admin/types";
import type { VideoProvider } from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { useTranslateKey } from "@/i18n/translate-key";

export interface CoursesLessonFormProps {
  /** Aula em edição; `null` cria uma nova aula na biblioteca. */
  readonly lesson: AdminLibraryLessonRecord | null;
  /** Snapshot de taxonomia para os seletores N-N (categorias em árvore, disciplinas, palavras-chave). */
  readonly taxonomy: TaxonomySnapshot;
  /** Idioma da interface (`pt` | `it`). */
  readonly locale: SupportedLocale;
  readonly onCancel: () => void;
  readonly onSaved: () => void;
}

const VIDEO_PROVIDERS: readonly VideoProvider[] = ["YOUTUBE", "BUNNY_STREAM", "CLOUDFLARE_STREAM"];

/**
 * Formulário inline de criação/edição de aula da biblioteca (`/admin/ensino/aulas`):
 * títulos/resumos/notas PT+IT, provedor e ID do vídeo, duração em segundos, prévia gratuita,
 * inclusão na base do Tutor de Idiomas, classificação N-N (categoria em árvore, disciplinas e
 * palavras-chave via `TaxonomyMultiPicker`) e bloco de Pré-requisitos (`PrerequisitesEditor`).
 * `POST /api/admin/lessons` (nova) ou `PATCH /api/admin/lessons/:id` (edição) — nunca altera
 * vínculos com cursos.
 *
 * @param props Aula em edição (ou `null`), taxonomia, locale + callbacks de cancelar/salvo.
 * @returns Painel `AdminInlineFormPanel` com os campos da aula.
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
}: CoursesLessonFormProps) {
  const t = useTranslations("adminStudio.lessons");
  const tTax = useTranslations("adminStudio.taxonomy");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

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
              className="h-4 w-4 accent-[var(--admin-accent)]"
            />
            <span>{t("freePreviewLabel")}</span>
          </label>
          <label className="inline-flex items-center gap-2 text-meta text-[var(--admin-text)]">
            <input
              id="lesson-form-index-tutor"
              type="checkbox"
              checked={indexInTutor}
              onChange={(e) => setIndexInTutor(e.target.checked)}
              className="h-4 w-4 accent-[var(--admin-accent)]"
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

      <PrerequisitesEditor
        entityType="LESSON"
        entityId={lesson?.id ?? null}
        locale={locale}
        disabled={saving}
      />
    </AdminInlineFormPanel>
  );
}
