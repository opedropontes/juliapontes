"use client";

import {
  AdminSearchableEntityPicker,
  handleIntegerKeyDown,
  sanitizeIntegerInput,
  type AdminPickerItem,
} from "@/components/admin/ui";
import { EditorialTiptapEditor } from "@/components/admin/EditorialTiptapEditor";
import { Button } from "@/components/ui/Button";
import { BookOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import type { AdminModuleSummary } from "@/domain/admin/types";
import type { AssessmentKind } from "@/domain/assessments/types";
import type { EditorialBlock } from "@/domain/content/types";
import { richTextDocToPlainText, type RichTextDoc } from "@/domain/content/rich-doc";
import { CEFR_ORDER } from "@/domain/shared/soft-delete";
import type { CefrLevel, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { Link } from "@/i18n/navigation";
import type { EditorKind, MaterialFilterType } from "./types";

export interface CourseBuilderContextPanelModel {
  readonly taxonomy: TaxonomySnapshot;
  readonly editorKind: EditorKind;
  readonly setEditorKind: Dispatch<SetStateAction<EditorKind>>;
  readonly selectedModule: AdminModuleSummary | null;
  readonly lessonLocale: "pt" | "it";
  readonly setLessonLocale: Dispatch<SetStateAction<"pt" | "it">>;
  readonly lessonTitlePt: string;
  readonly setLessonTitlePt: Dispatch<SetStateAction<string>>;
  readonly lessonTitleIt: string;
  readonly setLessonTitleIt: Dispatch<SetStateAction<string>>;
  readonly lessonSumPt: string;
  readonly setLessonSumPt: Dispatch<SetStateAction<string>>;
  readonly lessonSumIt: string;
  readonly setLessonSumIt: Dispatch<SetStateAction<string>>;
  readonly setLessonNotesPt: Dispatch<SetStateAction<string>>;
  readonly setLessonNotesIt: Dispatch<SetStateAction<string>>;
  readonly lessonVideoId: string;
  readonly setLessonVideoId: Dispatch<SetStateAction<string>>;
  readonly lessonDuration: string;
  readonly setLessonDuration: Dispatch<SetStateAction<string>>;
  readonly lessonFreePreview: boolean;
  readonly setLessonFreePreview: Dispatch<SetStateAction<boolean>>;
  readonly lessonIndexTutor: boolean;
  readonly setLessonIndexTutor: Dispatch<SetStateAction<boolean>>;
  readonly savingLesson: boolean;
  readonly handleCreateLesson: (e: FormEvent) => Promise<void>;
  readonly attachingId: string | null;
  readonly assessSearch: string;
  readonly setAssessSearch: Dispatch<SetStateAction<string>>;
  readonly assessKindFilter: "ALL" | AssessmentKind;
  readonly setAssessKindFilter: Dispatch<SetStateAction<"ALL" | AssessmentKind>>;
  readonly assessDiscFilter: string;
  readonly setAssessDiscFilter: Dispatch<SetStateAction<string>>;
  readonly assessCefrFilter: "" | CefrLevel;
  readonly setAssessCefrFilter: Dispatch<SetStateAction<"" | CefrLevel>>;
  readonly filteredAssessmentPickerItems: readonly AdminPickerItem[];
  readonly handleAttachAssessmentById: (assessmentId: string) => Promise<void>;
  readonly matSearch: string;
  readonly setMatSearch: Dispatch<SetStateAction<string>>;
  readonly matTypeFilter: MaterialFilterType;
  readonly setMatTypeFilter: Dispatch<SetStateAction<MaterialFilterType>>;
  readonly matDiscFilter: string;
  readonly setMatDiscFilter: Dispatch<SetStateAction<string>>;
  readonly matCefrFilter: "" | CefrLevel;
  readonly setMatCefrFilter: Dispatch<SetStateAction<"" | CefrLevel>>;
  readonly filteredMaterialPickerItems: readonly AdminPickerItem[];
  readonly handleAttachMaterialById: (materialId: string) => Promise<void>;
}

export interface CourseBuilderContextPanelProps {
  readonly model: CourseBuilderContextPanelModel;
}

/**
 * Painel contextual à direita da aba Currículo do Construtor de Cursos: formulário de nova aula
 * (Tiptap bilíngue PT/IT, vídeo YouTube, duração, flag gratuita e indexação no tutor), picker de
 * avaliações do banco e picker de materiais de apoio.
 *
 * @param props `model` com estado/setters/handlers mantidos por `CourseBuilderCurriculumTab`.
 * @returns Bloco do editor contextual (aula, avaliação ou material).
 * @throws Nunca lança.
 * @example
 * <CourseBuilderContextPanel model={contextPanel} />
 */
export function CourseBuilderContextPanel({ model }: CourseBuilderContextPanelProps) {
  const t = useTranslations("adminStudio");
  const tCb = useTranslations("adminStudio.courseBuilder");
  const {
    taxonomy,
    editorKind,
    setEditorKind,
    selectedModule,
    lessonLocale,
    setLessonLocale,
    lessonTitlePt,
    setLessonTitlePt,
    lessonTitleIt,
    setLessonTitleIt,
    lessonSumPt,
    setLessonSumPt,
    lessonSumIt,
    setLessonSumIt,
    setLessonNotesPt,
    setLessonNotesIt,
    lessonVideoId,
    setLessonVideoId,
    lessonDuration,
    setLessonDuration,
    lessonFreePreview,
    setLessonFreePreview,
    lessonIndexTutor,
    setLessonIndexTutor,
    savingLesson,
    handleCreateLesson,
    attachingId,
    assessSearch,
    setAssessSearch,
    assessKindFilter,
    setAssessKindFilter,
    assessDiscFilter,
    setAssessDiscFilter,
    assessCefrFilter,
    setAssessCefrFilter,
    filteredAssessmentPickerItems,
    handleAttachAssessmentById,
    matSearch,
    setMatSearch,
    matTypeFilter,
    setMatTypeFilter,
    matDiscFilter,
    setMatDiscFilter,
    matCefrFilter,
    setMatCefrFilter,
    filteredMaterialPickerItems,
    handleAttachMaterialById,
  } = model;

  return (
          <div className="p-5 sm:p-6">
            {editorKind === "lesson" ? (
              <form onSubmit={(e) => void handleCreateLesson(e)} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-block font-semibold text-[var(--admin-text)]">
                      {t("addLessonCta")}
                    </h2>
                    {selectedModule ? (
                      <p className="text-meta text-[var(--admin-text-muted)]">
                        {selectedModule.titlePt}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setLessonLocale("pt")}
                      className={`min-h-control-sm cursor-pointer rounded-pill border px-3 text-meta font-medium ${
                        lessonLocale === "pt"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                      }`}
                    >
                      {t("versionPtTab")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLessonLocale("it")}
                      className={`min-h-control-sm cursor-pointer rounded-pill border px-3 text-meta font-medium ${
                        lessonLocale === "it"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                      }`}
                    >
                      {t("versionItTab")}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder={`${t("titleLabel")} (${lessonLocale.toUpperCase()})`}
                    value={lessonLocale === "pt" ? lessonTitlePt : lessonTitleIt}
                    onChange={(e) =>
                      lessonLocale === "pt"
                        ? setLessonTitlePt(e.target.value)
                        : setLessonTitleIt(e.target.value)
                    }
                    className="jp-input text-body"
                  />
                  <input
                    type="url"
                    aria-label={t("materials.videoUrlLabel")}
                    placeholder={t("materials.videoUrlPlaceholder")}
                    value={lessonVideoId}
                    onChange={(e) => setLessonVideoId(e.target.value)}
                    className="jp-input text-meta"
                  />
                </div>

                <input
                  type="text"
                  placeholder={`${t("excerptLabel")} (${lessonLocale.toUpperCase()})`}
                  value={lessonLocale === "pt" ? lessonSumPt : lessonSumIt}
                  onChange={(e) =>
                    lessonLocale === "pt"
                      ? setLessonSumPt(e.target.value)
                      : setLessonSumIt(e.target.value)
                  }
                  className="jp-input text-meta"
                />

                <EditorialTiptapEditor
                  key={`cb-lesson-${lessonLocale}`}
                  initialBlocks={[]}
                  minHeightClass="min-h-[260px]"
                  onChange={(_blocks: readonly EditorialBlock[], richDoc?: RichTextDoc) => {
                    const plain = richDoc ? richTextDocToPlainText(richDoc) : "";
                    if (lessonLocale === "pt") setLessonNotesPt(plain);
                    else setLessonNotesIt(plain);
                  }}
                />

                <div className="flex flex-wrap items-center gap-4 text-meta">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={lessonDuration}
                      onKeyDown={handleIntegerKeyDown}
                      onChange={(e) => setLessonDuration(sanitizeIntegerInput(e.target.value))}
                      className="jp-input w-[100px] py-1 text-meta tabular-nums"
                    />
                    <span>{tCb("durationSecondsLabel")}</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={lessonFreePreview}
                      onChange={(e) => setLessonFreePreview(e.target.checked)}
                      className="h-6 w-6 accent-[var(--admin-accent)]"
                    />
                    <span>{t("freeAreaToggleLabel")}</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={lessonIndexTutor}
                      onChange={(e) => setLessonIndexTutor(e.target.checked)}
                      className="h-6 w-6 accent-[var(--admin-accent)]"
                    />
                    <span>{t("indexInTutorLabel")}</span>
                  </label>
                </div>

                <div className="flex gap-2">
                  <Button type="submit" disabled={savingLesson} className="min-h-control-md">
                    {savingLesson ? t("savingCta") : t("addLessonCta")}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setEditorKind(null)}>
                    {t("cancelCta")}
                  </Button>
                </div>
              </form>
            ) : editorKind === "assessment" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-block font-semibold text-[var(--admin-text)]">
                      {tCb("attachAssessmentTitle")}
                    </h2>
                    {selectedModule ? (
                      <p className="text-meta text-[var(--admin-text-muted)]">
                        {selectedModule.titlePt}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href="/admin/ensino/perguntas"
                      className="inline-flex min-h-control-md items-center rounded-control border border-[var(--admin-border-strong)] px-3 text-meta font-medium hover:bg-[var(--admin-surface-muted)]"
                    >
                      {tCb("manageExercisesLink")} ↗
                    </Link>
                    <Button type="button" variant="outline" size="sm" onClick={() => setEditorKind(null)}>
                      {t("cancelCta")}
                    </Button>
                  </div>
                </div>

                <AdminSearchableEntityPicker
                  searchValue={assessSearch}
                  onSearchChange={setAssessSearch}
                  searchPlaceholder={tCb("searchAssessmentsPlaceholder")}
                  clearSearchLabel={t("toolbar.clearSearch")}
                  loadMoreLabel={t("loadMoreCta")}
                  resultsCountLabel={t("toolbar.resultsCount", {
                    count: filteredAssessmentPickerItems.length,
                  })}
                  selectLabel={tCb("attachToModuleCta")}
                  alreadyLinkedLabel={tCb("alreadyInModuleBadge")}
                  emptyLabel={tCb("emptyAssessmentsPicker")}
                  busyId={attachingId}
                  onSelect={(id) => void handleAttachAssessmentById(id)}
                  filters={
                    <>
                      <select
                        aria-label={t("exercises.kindLabel")}
                        title={t("exercises.kindLabel")}
                        value={assessKindFilter}
                        onChange={(e) => setAssessKindFilter(e.target.value as "ALL" | AssessmentKind)}
                        className="jp-input jp-toolbar-select py-1.5 text-meta"
                      >
                        <option value="ALL">{t("exercises.allTypes")}</option>
                        <option value="QUIZ">{tCb("itemQuiz")}</option>
                        <option value="EXERCISE_LIST">{tCb("itemExerciseList")}</option>
                      </select>
                      <select
                        aria-label={t("taxonomy.disciplineLabel")}
                        title={t("taxonomy.disciplineLabel")}
                        value={assessDiscFilter}
                        onChange={(e) => setAssessDiscFilter(e.target.value)}
                        className="jp-input jp-toolbar-select py-1.5 text-meta"
                      >
                        <option value="">{t("exercises.allDisciplines")}</option>
                        {taxonomy.disciplines.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.namePt}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={t("exercises.cefrLabel")}
                        title={t("exercises.cefrLabel")}
                        value={assessCefrFilter}
                        onChange={(e) => setAssessCefrFilter(e.target.value as "" | CefrLevel)}
                        className="jp-input jp-toolbar-select py-1.5 text-meta"
                      >
                        <option value="">{t("exercises.allLevels")}</option>
                        {CEFR_ORDER.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </>
                  }
                  items={filteredAssessmentPickerItems}
                />
              </div>
            ) : editorKind === "material" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-block font-semibold text-[var(--admin-text)]">
                      {tCb("attachMaterialTitle")}
                    </h2>
                    {selectedModule ? (
                      <p className="text-meta text-[var(--admin-text-muted)]">
                        {selectedModule.titlePt}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href="/admin/site/artigos"
                      className="inline-flex min-h-control-md items-center rounded-control border border-[var(--admin-border-strong)] px-3 text-meta font-medium hover:bg-[var(--admin-surface-muted)]"
                    >
                      {tCb("manageMaterialsLink")} ↗
                    </Link>
                    <Button type="button" variant="outline" size="sm" onClick={() => setEditorKind(null)}>
                      {t("cancelCta")}
                    </Button>
                  </div>
                </div>

                <AdminSearchableEntityPicker
                  searchValue={matSearch}
                  onSearchChange={setMatSearch}
                  searchPlaceholder={tCb("searchMaterialsPlaceholder")}
                  clearSearchLabel={t("toolbar.clearSearch")}
                  loadMoreLabel={t("loadMoreCta")}
                  resultsCountLabel={t("toolbar.resultsCount", {
                    count: filteredMaterialPickerItems.length,
                  })}
                  selectLabel={tCb("attachToModuleCta")}
                  alreadyLinkedLabel={tCb("alreadyInModuleBadge")}
                  emptyLabel={tCb("emptyMaterialsPicker")}
                  busyId={attachingId}
                  onSelect={(id) => void handleAttachMaterialById(id)}
                  filters={
                    <>
                      <select
                        aria-label={t("table.type")}
                        title={t("table.type")}
                        value={matTypeFilter}
                        onChange={(e) => setMatTypeFilter(e.target.value as MaterialFilterType)}
                        className="jp-input jp-toolbar-select py-1.5 text-meta"
                      >
                        <option value="ALL">{t("exercises.allTypes")}</option>
                        <option value="PDF_GUIDE">{t("materials.typeFile")}</option>
                        <option value="VIDEO_LESSON">{t("materials.typeVideo")}</option>
                        <option value="AUDIO">{t("materials.typeAudio")}</option>
                        <option value="EXTERNAL_LINK">{t("materials.typeExternalLink")}</option>
                      </select>
                      <select
                        aria-label={t("taxonomy.disciplineLabel")}
                        title={t("taxonomy.disciplineLabel")}
                        value={matDiscFilter}
                        onChange={(e) => setMatDiscFilter(e.target.value)}
                        className="jp-input jp-toolbar-select py-1.5 text-meta"
                      >
                        <option value="">{t("exercises.allDisciplines")}</option>
                        {taxonomy.disciplines.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.namePt}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={t("exercises.cefrLabel")}
                        title={t("exercises.cefrLabel")}
                        value={matCefrFilter}
                        onChange={(e) => setMatCefrFilter(e.target.value as "" | CefrLevel)}
                        className="jp-input jp-toolbar-select py-1.5 text-meta"
                      >
                        <option value="">{t("exercises.allLevels")}</option>
                        {CEFR_ORDER.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </>
                  }
                  items={filteredMaterialPickerItems}
                />
              </div>
            ) : (
              <div className="flex min-h-[280px] flex-col items-center justify-center rounded-card border border-dashed border-[var(--admin-border)] p-8 text-center">
                <BookOpen className="mb-2 h-6 w-6 text-[var(--admin-text-muted)]" aria-hidden="true" />
                <p className="text-body font-semibold text-[var(--admin-text)]">{tCb("emptySelectionTitle")}</p>
                <p className="mt-1 max-w-[42ch] text-meta text-[var(--admin-text-muted)]">
                  {tCb("emptySelectionBody")}
                </p>
              </div>
            )}
          </div>
  );
}
