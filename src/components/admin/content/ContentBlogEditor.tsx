"use client";

import { EditorialTiptapEditor } from "@/components/admin/EditorialTiptapEditor";
import { TaxonomyInlinePicker } from "@/components/admin/TaxonomyInlinePicker";
import {
  HelpTooltip,
  ModuleSwitch,
  SegmentedControl,
  handleIntegerKeyDown,
  sanitizeIntegerInput,
} from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { AlertCircle, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import type { MediaAssetRecord } from "@/domain/admin/types";
import type { AccessGate, ContentStatus } from "@/domain/content/types";
import { slugifyEditorialText } from "@/domain/media/media-security";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import {
  buildExcerptSuggestion,
  type BlogEditorDraft,
  type BlogPostFieldKey,
} from "./types";

export interface ContentBlogEditorModel {
  readonly draft: BlogEditorDraft;
  readonly setDraft: Dispatch<SetStateAction<BlogEditorDraft | null>>;
  readonly editorLocale: "pt" | "it";
  readonly setEditorLocale: Dispatch<SetStateAction<"pt" | "it">>;
  readonly inspectorOpen: boolean;
  readonly setInspectorOpen: Dispatch<SetStateAction<boolean>>;
  readonly editorVersionKey: number;
  readonly postErrors: Partial<Record<BlogPostFieldKey, string>>;
  readonly clearPostError: (key: BlogPostFieldKey) => void;
  readonly blogFieldLabel: (key: BlogPostFieldKey) => string;
  readonly focusBlogField: (key: BlogPostFieldKey) => void;
  readonly taxonomy: TaxonomySnapshot;
  readonly setTaxonomy: Dispatch<SetStateAction<TaxonomySnapshot>>;
  /** Abre o picker de mídia compartilhado; o callback recebe o asset escolhido. */
  readonly openMediaPicker: (onSelect?: (asset: MediaAssetRecord) => void) => void;
  readonly persistPost: (overrideStatus?: ContentStatus) => Promise<void>;
  readonly handleSavePost: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  readonly savingPost: boolean;
  readonly postErrorEntries: ReadonlyArray<[BlogPostFieldKey, string]>;
  readonly statusLabel: (status: ContentStatus) => string;
  readonly ptHasError: boolean;
  readonly itHasError: boolean;
  readonly ptReady: boolean;
  readonly itReady: boolean;
  readonly activeTitle: string;
  readonly activeSlug: string;
  readonly activeExcerpt: string;
  readonly activeTitleKey: BlogPostFieldKey;
  readonly activeSlugKey: BlogPostFieldKey;
  readonly activeExcerptKey: BlogPostFieldKey;
  readonly activeContentKey: BlogPostFieldKey;
}

export interface ContentBlogEditorProps {
  readonly editor: ContentBlogEditorModel;
}

/**
 * Estúdio editorial de duas colunas do blog (`/admin/conteudo`): topbar fixa (voltar, status
 * publicado/rascunho, salvar rascunho, publicar), coluna do editor Tiptap com abas PT/IT,
 * capa e métricas, e inspector lateral (taxonomia, flags da área gratuita, leitura e SEO).
 *
 * Componente apresentacional: todo o estado e as ações vêm do `editor` montado por `ContentBlogPanel`.
 *
 * @param props Modelo `editor` com draft, locale ativo, erros e handlers.
 * @returns Formulário do editor de artigo.
 * @throws Nunca lança.
 * @example
 * <ContentBlogEditor editor={{ draft, setDraft, editorLocale, ... }} />
 */
export function ContentBlogEditor({ editor }: ContentBlogEditorProps) {
  const t = useTranslations();
  const {
    draft,
    setDraft,
    editorLocale,
    setEditorLocale,
    inspectorOpen,
    setInspectorOpen,
    editorVersionKey,
    postErrors,
    clearPostError,
    blogFieldLabel,
    focusBlogField,
    taxonomy,
    setTaxonomy,
    openMediaPicker,
    persistPost,
    handleSavePost,
    savingPost,
    postErrorEntries,
    statusLabel,
    ptHasError,
    itHasError,
    ptReady,
    itReady,
    activeTitle,
    activeSlug,
    activeExcerpt,
    activeTitleKey,
    activeSlugKey,
    activeExcerptKey,
    activeContentKey,
  } = editor;

  return (
          <form
            onSubmit={(e) => void handleSavePost(e)}
            className="jp-bento-card overflow-hidden"
          >
            {/* Modo Estúdio Expandido oculta o <h1> do AdminStudioFrame; o editor mantém o título da página */}
            <h1 className="visually-hidden">{t("adminStudio.editorPageTitle")}</h1>
            <div className="sticky top-4 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--admin-border)] bg-[var(--admin-surface)]/95 px-4 py-3 backdrop-blur-sm sm:px-5">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-control-md"
                  disabled={savingPost}
                  onClick={() => setDraft(null)}
                >
                  ← {t("adminStudio.backToArticlesCta")}
                </Button>
                <span className="text-meta font-medium text-[var(--color-secondary)]">
                  ● {statusLabel(draft.postStatus)} · {t("adminStudio.localDraftSavedBadge")}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-control-md"
                  aria-pressed={inspectorOpen}
                  onClick={() => setInspectorOpen((prev) => !prev)}
                >
                  {inspectorOpen ? t("adminStudio.inspectorOnCta") : t("adminStudio.inspectorOffCta")}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-control-md"
                  disabled={savingPost}
                  onClick={() => void persistPost("DRAFT")}
                >
                  {t("adminStudio.saveDraftCta")}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  className="min-h-control-md"
                  disabled={savingPost}
                  onClick={() => void persistPost("PUBLISHED")}
                >
                  {savingPost
                    ? t("adminStudio.savingCta")
                    : draft.editingPostId && draft.postStatus === "PUBLISHED"
                      ? `${t("adminStudio.updatePublishedCta")} →`
                      : `${t("adminStudio.publishArticleCta")} →`}
                </Button>
              </div>
            </div>

            <div
              className={`grid grid-cols-1 ${
                inspectorOpen
                  ? "lg:grid-cols-[minmax(0,1fr)_340px] lg:divide-x lg:divide-[var(--color-hairline)]"
                  : ""
              }`}
            >
              {/* Coluna Principal: Canvas First */}
              <div className="flex min-w-0 flex-col gap-4 p-5 sm:p-8">
                {postErrorEntries.length > 0 ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center gap-2 rounded-control border border-[var(--admin-alert)]/40 bg-[var(--admin-alert-soft)] px-3.5 py-2.5 text-meta text-[var(--admin-alert)]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="font-semibold">
                      {t("adminStudio.validation.summaryBannerPrefix")}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {postErrorEntries.map(([key]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => focusBlogField(key)}
                          className="inline-flex min-h-6 cursor-pointer items-center rounded-pill border border-[var(--admin-alert)]/40 bg-[var(--admin-surface)] px-3 py-1 text-meta font-semibold text-[var(--admin-alert)] underline-offset-2 hover:underline"
                        >
                          {blogFieldLabel(key)}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-col gap-1">
                  <label htmlFor="editor-title-input" className="visually-hidden">
                    {t("adminStudio.titleLabel")} ({editorLocale.toUpperCase()})
                  </label>
                  <input
                    id="editor-title-input"
                    type="text"
                    aria-invalid={Boolean(postErrors[activeTitleKey])}
                    aria-describedby={postErrors[activeTitleKey] ? "editor-title-error" : undefined}
                    placeholder={t("adminStudio.blogTitlePlaceholder")}
                    value={activeTitle}
                    onChange={(e) => {
                      const val = e.target.value;
                      clearPostError(activeTitleKey);
                      clearPostError(activeSlugKey);
                      setDraft((prev) => {
                        if (!prev) return prev;
                        if (editorLocale === "pt") {
                          return {
                            ...prev,
                            ptTitle: val,
                            ptSlug: prev.editingPostId ? prev.ptSlug : slugifyEditorialText(val),
                          };
                        }
                        return {
                          ...prev,
                          itTitle: val,
                          itSlug: prev.editingPostId ? prev.itSlug : slugifyEditorialText(val),
                        };
                      });
                    }}
                    className={`w-full rounded-control border px-4 py-3 font-serif text-section font-medium text-[var(--color-primary)] ${
                      postErrors[activeTitleKey]
                        ? "border-[var(--admin-alert)] bg-[var(--admin-alert-soft)]/50 focus:border-[var(--admin-alert)]"
                        : "border-[var(--admin-border-strong)] bg-[var(--color-surface)] focus:border-[var(--color-brand-primary)]"
                    }`}
                  />
                  {postErrors[activeTitleKey] ? (
                    <p id="editor-title-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                      {postErrors[activeTitleKey]}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2 text-meta text-[var(--admin-text-muted)]">
                    <label htmlFor="editor-slug-input" className="shrink-0 font-medium">
                      /{editorLocale}/blog/
                    </label>
                    <input
                      id="editor-slug-input"
                      type="text"
                      aria-invalid={Boolean(postErrors[activeSlugKey])}
                      aria-describedby={postErrors[activeSlugKey] ? "editor-slug-error" : undefined}
                      value={activeSlug}
                      onChange={(e) => {
                        const val = e.target.value;
                        clearPostError(activeSlugKey);
                        setDraft((prev) => {
                          if (!prev) return prev;
                          return editorLocale === "pt"
                            ? { ...prev, ptSlug: val }
                            : { ...prev, itSlug: val };
                        });
                      }}
                      className={`min-w-[180px] flex-1 rounded-control border px-2 py-1 text-meta text-[var(--admin-text)] transition-colors ${
                        postErrors[activeSlugKey]
                          ? "border-[var(--admin-alert)] bg-[var(--admin-alert-soft)]/60"
                          : "border-transparent bg-[var(--admin-surface-muted)]/70 hover:border-[var(--admin-border-strong)] focus:border-[var(--admin-accent)] focus:bg-[var(--admin-surface)]"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const generated = slugifyEditorialText(activeTitle);
                        clearPostError(activeSlugKey);
                        setDraft((prev) => {
                          if (!prev) return prev;
                          return editorLocale === "pt"
                            ? { ...prev, ptSlug: generated }
                            : { ...prev, itSlug: generated };
                        });
                      }}
                      className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-medium text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
                    >
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      <span>{t("adminStudio.generateSlugAutoCta")}</span>
                    </button>
                    <HelpTooltip
                      label={t("adminStudio.slugLabel")}
                      content={t("adminStudio.tooltips.slug")}
                      align="end"
                    />
                  </div>
                  {postErrors[activeSlugKey] ? (
                    <p id="editor-slug-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                      {postErrors[activeSlugKey]}
                    </p>
                  ) : null}
                </div>

                {/* Abas PT / IT destacadas acima do editor */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--admin-border)] pb-2">
                  <div className="flex items-center gap-2" role="group" aria-label={t("adminStudio.inspectorBlockLanguages")}>
                    <button
                      type="button"
                      aria-pressed={editorLocale === "pt"}
                      onClick={() => setEditorLocale("pt")}
                      className={`inline-flex min-h-control-sm cursor-pointer items-center gap-2 rounded-pill border px-3 text-meta font-medium transition-colors ${
                        editorLocale === "pt"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                      }`}
                    >
                      <span>{t("adminStudio.versionPtTab")}</span>
                      {ptHasError ? (
                        <span className="h-2 w-2 rounded-pill bg-[var(--admin-alert)]" aria-hidden="true" />
                      ) : ptReady ? (
                        <span className="h-1.5 w-1.5 rounded-pill bg-[var(--admin-positive)]" aria-hidden="true" />
                      ) : null}
                    </button>
                    <button
                      type="button"
                      aria-pressed={editorLocale === "it"}
                      onClick={() => setEditorLocale("it")}
                      className={`inline-flex min-h-control-sm cursor-pointer items-center gap-2 rounded-pill border px-3 text-meta font-medium transition-colors ${
                        editorLocale === "it"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                      }`}
                    >
                      <span>{t("adminStudio.versionItTab")}</span>
                      {itHasError ? (
                        <span className="h-2 w-2 rounded-pill bg-[var(--admin-alert)]" aria-hidden="true" />
                      ) : itReady ? (
                        <span className="h-1.5 w-1.5 rounded-pill bg-[var(--admin-positive)]" aria-hidden="true" />
                      ) : null}
                    </button>
                  </div>
                </div>

                <div id="editor-body-wrap" className="flex flex-col gap-2">
                  <EditorialTiptapEditor
                    key={`${editorLocale}-${editorVersionKey}`}
                    invalid={Boolean(postErrors[activeContentKey])}
                    initialBlocks={editorLocale === "pt" ? draft.ptBlocks : draft.itBlocks}
                    initialRichDoc={
                      (editorLocale === "pt" ? draft.ptRichDoc : draft.itRichDoc) as unknown as Readonly<
                        Record<string, unknown>
                      > | null
                    }
                    minHeightClass="min-h-[calc(100dvh-290px)]"
                    onChange={(blocks, richDoc, metrics) => {
                      clearPostError(activeContentKey);
                      setDraft((prev) => {
                        if (!prev) return prev;
                        const readingMinutes = metrics
                          ? String(metrics.readingMinutes)
                          : prev.postReadingMinutes;
                        return editorLocale === "pt"
                          ? {
                              ...prev,
                              ptBlocks: blocks,
                              ptRichDoc: richDoc ?? prev.ptRichDoc,
                              postReadingMinutes: readingMinutes,
                            }
                          : {
                              ...prev,
                              itBlocks: blocks,
                              itRichDoc: richDoc ?? prev.itRichDoc,
                              postReadingMinutes: readingMinutes,
                            };
                      });
                    }}
                    onRequestMedia={(insertFn) => openMediaPicker((asset) => insertFn(asset))}
                  />
                  {postErrors[activeContentKey] ? (
                    <p id="editor-content-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                      {postErrors[activeContentKey]}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Sidebar Inspector: 3 blocos lógicos verticais */}
              {inspectorOpen ? (
                <aside
                  aria-label={t("adminStudio.inspectorLabel")}
                  className="divide-y divide-[var(--color-hairline)] border-t border-[var(--color-hairline)] bg-[var(--color-canvas)]/45 lg:border-t-0"
                >
                  {/* Bloco 01 */}
                  <div className="space-y-4 p-5">
                    <p className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--color-brand-primary)]">
                      {t("adminStudio.inspectorBlockPublish")}
                    </p>
                    <SegmentedControl<ContentStatus>
                      label={t("adminStudio.postStatusLabel")}
                      value={draft.postStatus}
                      onChange={(next) =>
                        setDraft((prev) => (prev ? { ...prev, postStatus: next } : prev))
                      }
                      options={[
                        { value: "DRAFT", label: t("adminStudio.statusDraft") },
                        {
                          value: "PUBLISHED",
                          label: t("adminStudio.statusPublished"),
                          accent: "secondary",
                        },
                        { value: "ARCHIVED", label: t("adminStudio.statusArchived") },
                      ]}
                    />

                    <TaxonomyInlinePicker
                      disciplines={taxonomy.disciplines}
                      categories={taxonomy.categories}
                      tags={taxonomy.tags}
                      selectedDisciplineId={draft.postDisciplineId}
                      selectedCategoryIds={draft.postCategoryIds}
                      selectedTagIds={draft.postTagIds}
                      onDisciplineChange={(discId) => {
                        const disc = taxonomy.disciplines.find((d) => d.id === discId);
                        setDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                postDisciplineId: discId,
                                postDiscipline:
                                  disc?.legacyCode === "PORTUGUESE"
                                    ? "PORTUGUESE"
                                    : disc?.legacyCode === "ITALIAN"
                                      ? "ITALIAN"
                                      : prev.postDiscipline,
                              }
                            : prev,
                        );
                      }}
                      onCategoryIdsChange={(ids) =>
                        setDraft((prev) => (prev ? { ...prev, postCategoryIds: ids } : prev))
                      }
                      onTagIdsChange={(ids) =>
                        setDraft((prev) => (prev ? { ...prev, postTagIds: ids } : prev))
                      }
                      onTagCreated={(tag) =>
                        setTaxonomy((prev) => ({
                          ...prev,
                          tags: prev.tags.some((tg) => tg.id === tag.id)
                            ? prev.tags
                            : [...prev.tags, tag],
                        }))
                      }
                      onCategoryCreated={(category) =>
                        setTaxonomy((prev) => ({
                          ...prev,
                          categories: [...prev.categories, category],
                        }))
                      }
                    />

                    <div className="space-y-2 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-meta font-medium text-[var(--admin-text)]">
                          {t("adminStudio.freeAreaToggleLabel")}
                        </span>
                        <ModuleSwitch
                          checked={draft.postIsFreeArea}
                          label={t("adminStudio.freeAreaToggleLabel")}
                          onChange={(checked) =>
                            setDraft((prev) =>
                              prev ? { ...prev, postIsFreeArea: checked } : prev,
                            )
                          }
                        />
                      </div>
                      <p className="text-meta text-[var(--admin-text-muted)]">
                        {t("adminStudio.freeAreaToggleHint")}
                      </p>
                      {draft.postIsFreeArea ? (
                        <select
                          aria-label={t("adminStudio.freeAreaToggleLabel")}
                          value={draft.postFreeAccessGate}
                          onChange={(e) =>
                            setDraft((prev) =>
                              prev
                                ? { ...prev, postFreeAccessGate: e.target.value as AccessGate }
                                : prev,
                            )
                          }
                          className="jp-input text-meta"
                        >
                          <option value="PUBLIC">{t("adminStudio.accessGatePublic")}</option>
                          <option value="FREE_ACCOUNT">{t("adminStudio.accessGateAccount")}</option>
                        </select>
                      ) : null}
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="post-minutes" className="text-meta font-medium text-[var(--admin-text)]">
                        {t("adminStudio.postReadingMinutesLabel")}
                      </label>
                      <input
                        id="post-minutes"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        aria-invalid={Boolean(postErrors.postReadingMinutes)}
                        aria-describedby={postErrors.postReadingMinutes ? "post-minutes-error" : undefined}
                        value={draft.postReadingMinutes}
                        onKeyDown={handleIntegerKeyDown}
                        onChange={(e) => {
                          const nextVal = sanitizeIntegerInput(e.target.value);
                          clearPostError("postReadingMinutes");
                          setDraft((prev) =>
                            prev ? { ...prev, postReadingMinutes: nextVal } : prev,
                          );
                        }}
                        className="jp-input tabular-nums"
                      />
                      {postErrors.postReadingMinutes ? (
                        <p id="post-minutes-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                          {postErrors.postReadingMinutes}
                        </p>
                      ) : null}
                    </div>

                    <label className="flex items-start gap-2.5 text-meta leading-relaxed text-[var(--admin-text)]">
                      <input
                        type="checkbox"
                        checked={draft.postIndexInTutor}
                        onChange={(e) =>
                          setDraft((prev) =>
                            prev ? { ...prev, postIndexInTutor: e.target.checked } : prev,
                          )
                        }
                        className="mt-0.5 h-6 w-6 accent-[var(--admin-accent)]"
                      />
                      <span className="flex-1">{t("adminStudio.indexInTutorLabel")}</span>
                      <HelpTooltip
                        label={t("adminStudio.indexInTutorLabel")}
                        content={t("adminStudio.tooltips.indexInTutor")}
                      />
                    </label>
                  </div>

                  {/* Bloco 02 */}
                  <div className="space-y-3 p-5">
                    <p className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--color-brand-primary)]">
                      {t("adminStudio.inspectorBlockCover")}
                    </p>
                    <div className="flex aspect-[16/9] items-center justify-center overflow-hidden rounded-card border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
                      {draft.postCover.trim() ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={draft.postCover}
                          alt={activeTitle || t("adminStudio.postCoverLabel")}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="px-3 text-center text-meta text-[var(--color-secondary)]">
                          {t("adminStudio.noCoverPlaceholder")}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-control-md flex-1"
                        onClick={() =>
                          openMediaPicker((asset) =>
                            setDraft((prev) => (prev ? { ...prev, postCover: asset.publicUrl } : prev)),
                          )
                        }
                      >
                        {t("adminStudio.chooseMediaCta")}
                      </Button>
                      {draft.postCover.trim() ? (
                        <Button
                          type="button"
                          variant="quiet"
                          size="sm"
                          className="min-h-control-md text-[var(--color-danger-text)]"
                          onClick={() =>
                            setDraft((prev) => (prev ? { ...prev, postCover: "" } : prev))
                          }
                        >
                          {t("adminStudio.removeCoverCta")}
                        </Button>
                      ) : null}
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="post-cover" className="text-meta font-medium text-[var(--color-secondary)]">
                        {t("adminStudio.postCoverLabel")}
                      </label>
                      <input
                        id="post-cover"
                        type="text"
                        aria-invalid={Boolean(postErrors.postCover)}
                        aria-describedby={postErrors.postCover ? "post-cover-error" : undefined}
                        placeholder="/images/..."
                        value={draft.postCover}
                        onChange={(e) => {
                          clearPostError("postCover");
                          setDraft((prev) =>
                            prev ? { ...prev, postCover: e.target.value } : prev,
                          );
                        }}
                        className="jp-input text-meta"
                      />
                      {postErrors.postCover ? (
                        <p id="post-cover-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                          {postErrors.postCover}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Bloco 03 */}
                  <div className="space-y-3 p-5">
                    <p className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--color-brand-primary)]">
                      {t("adminStudio.inspectorBlockExcerpt")}
                    </p>
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label htmlFor="editor-excerpt-input" className="text-meta font-medium text-[var(--color-primary)]">
                          {t("adminStudio.excerptLabel")} ({editorLocale.toUpperCase()}) <span className="text-[var(--admin-alert)]">*</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const suggestion = buildExcerptSuggestion(
                              editorLocale === "pt" ? draft.ptBlocks : draft.itBlocks,
                              editorLocale === "pt" ? draft.ptRichDoc : draft.itRichDoc,
                            );
                            if (!suggestion) return;
                            clearPostError(activeExcerptKey);
                            setDraft((prev) => {
                              if (!prev) return prev;
                              return editorLocale === "pt"
                                ? { ...prev, ptExcerpt: suggestion }
                                : { ...prev, itExcerpt: suggestion };
                            });
                          }}
                          className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 text-meta font-medium text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          <span>{t("adminStudio.validation.fillExcerptFromBody")}</span>
                        </button>
                      </div>
                      <textarea
                        id="editor-excerpt-input"
                        rows={4}
                        aria-invalid={Boolean(postErrors[activeExcerptKey])}
                        aria-describedby={postErrors[activeExcerptKey] ? "editor-excerpt-error" : "editor-excerpt-hint"}
                        value={activeExcerpt}
                        onChange={(e) => {
                          const val = e.target.value;
                          clearPostError(activeExcerptKey);
                          setDraft((prev) => {
                            if (!prev) return prev;
                            return editorLocale === "pt"
                              ? { ...prev, ptExcerpt: val }
                              : { ...prev, itExcerpt: val };
                          });
                        }}
                        className="jp-input text-meta leading-relaxed"
                      />
                      <div className="flex items-center justify-between gap-2 text-meta text-[var(--admin-text-muted)]">
                        <span id="editor-excerpt-hint">{t("adminStudio.validation.excerptHint")}</span>
                        <span className="tabular-nums">{activeExcerpt.trim().length}/500</span>
                      </div>
                      {postErrors[activeExcerptKey] ? (
                        <p id="editor-excerpt-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                          {postErrors[activeExcerptKey]}
                        </p>
                      ) : null}
                    </div>
                  </div>

                </aside>
              ) : null}
            </div>
          </form>
  );
}
