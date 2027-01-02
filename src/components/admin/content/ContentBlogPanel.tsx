"use client";

import {
  AdminActionButton,
  AdminActionLink,
  AdminListToolbar,
  AdminPagination,
  AdminRestoreButton,
  AdminTitleEditButton,
  AdminTrashToggle,
  BulkCheckbox,
  ConfirmInlineAction,
  EmptyStateCard,
  useAdminToast,
  useBulkSelection,
} from "@/components/admin/ui";
import { ExternalLink, FileText, History, Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import type { AdminBlogPostRecord, MediaAssetRecord } from "@/domain/admin/types";
import type { ContentDiscipline, ContentStatus } from "@/domain/content/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { slugifyEditorialText } from "@/domain/media/media-security";
import { useTranslateKey } from "@/i18n/translate-key";
import { ContentBlogEditor } from "./ContentBlogEditor";
import { ContentBlogBulkBar } from "./ContentBlogBulkBar";
import {
  BLOG_DRAFT_STORAGE_KEY,
  EMPTY_BLOCK,
  SLUG_REGEX,
  emptyDraft,
  extractPlainTextFromDraft,
  postToDraft,
  type BlogEditorDraft,
  type BlogPostFieldKey,
  type StatusFilter,
} from "./types";

export interface ContentBlogPanelProps {
  readonly posts: readonly AdminBlogPostRecord[];
  readonly setPosts: Dispatch<SetStateAction<readonly AdminBlogPostRecord[]>>;
  readonly draft: BlogEditorDraft | null;
  readonly setDraft: Dispatch<SetStateAction<BlogEditorDraft | null>>;
  readonly taxonomy: TaxonomySnapshot;
  readonly setTaxonomy: Dispatch<SetStateAction<TaxonomySnapshot>>;
  /** Abre o picker de mídia compartilhado; o callback recebe o asset escolhido. */
  readonly openMediaPicker: (onSelect?: (asset: MediaAssetRecord) => void) => void;
}

/**
 * Aba "Artigos do Blog" de `/admin/conteudo`: lista com filtros de status/disciplina, busca,
 * lixeira e paginação; ao abrir/editar um artigo alterna para o `ContentBlogEditor`.
 *
 * @param props Posts + setter, draft do editor + setter, taxonomia compartilhada e picker de mídia.
 * @returns Listagem de artigos ou o editor de artigo.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <ContentBlogPanel posts={posts} setPosts={setPosts} draft={draft} setDraft={setDraft}
 *   taxonomy={taxonomy} setTaxonomy={setTaxonomy} openMediaPicker={openMediaPicker} />
 */
export function ContentBlogPanel({
  posts,
  setPosts,
  draft,
  setDraft,
  taxonomy,
  setTaxonomy,
  openMediaPicker,
}: ContentBlogPanelProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [blogSearch, setBlogSearch] = useState("");
  const [blogDiscFilter, setBlogDiscFilter] = useState("");
  const [blogPage, setBlogPage] = useState(1);
  const [blogPageSize, setBlogPageSize] = useState(10);
  const [showTrashPosts, setShowTrashPosts] = useState(false);
  const [loadingTrashPosts, setLoadingTrashPosts] = useState(false);

  const [editorLocale, setEditorLocale] = useState<"pt" | "it">("pt");
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [editorVersionKey, setEditorVersionKey] = useState(0);
  const [savingPost, setSavingPost] = useState(false);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [postErrors, setPostErrors] = useState<Partial<Record<BlogPostFieldKey, string>>>({});

  useEffect(() => {
    if (!draft) return;
    try {
      window.sessionStorage.setItem(BLOG_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Ignorar indisponibilidade de storage
    }
  }, [draft]);

  const filteredPosts = useMemo(() => {
    const q = blogSearch.trim().toLowerCase();
    return posts.filter((p) => {
      if (showTrashPosts ? !p.deletedAt : Boolean(p.deletedAt)) return false;
      if (statusFilter !== "ALL" && p.status !== statusFilter) return false;
      if (blogDiscFilter && p.disciplineId !== blogDiscFilter && p.discipline !== blogDiscFilter) {
        return false;
      }
      if (q) {
        const hay = [
          p.translations.pt?.title,
          p.translations.it?.title,
          p.translations.pt?.slug,
          p.translations.it?.slug,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, showTrashPosts, statusFilter, blogSearch, blogDiscFilter]);

  const pagedPosts = useMemo(() => {
    const safePage = Math.min(blogPage, Math.max(1, Math.ceil(filteredPosts.length / blogPageSize)));
    return filteredPosts.slice((safePage - 1) * blogPageSize, safePage * blogPageSize);
  }, [filteredPosts, blogPage, blogPageSize]);

  const visibleIds = useMemo(() => pagedPosts.map((p) => p.id), [pagedPosts]);
  const sel = useBulkSelection(visibleIds);

  function statusLabel(status: ContentStatus): string {
    if (status === "PUBLISHED") return t("adminStudio.statusPublished");
    if (status === "ARCHIVED") return t("adminStudio.statusArchived");
    return t("adminStudio.statusDraft");
  }

  function disciplineLabel(discipline: ContentDiscipline): string {
    if (discipline === "PORTUGUESE") return t("catalog.disciplinePortuguese");
    if (discipline === "CULTURE") return t("adminStudio.enums.cultureDiscipline");
    return t("catalog.disciplineItalian");
  }

  function openNewPostEditor() {
    setDraft(emptyDraft(taxonomy.disciplines[0]?.id ?? null));
    setPostErrors({});
    setEditorLocale("pt");
    setInspectorOpen(true);
    setEditorVersionKey((prev) => prev + 1);
  }

  function openEditPostEditor(post: AdminBlogPostRecord) {
    setDraft(postToDraft(post));
    setPostErrors({});
    setEditorLocale(post.translations.pt ? "pt" : "it");
    setInspectorOpen(true);
    setEditorVersionKey((prev) => prev + 1);
  }

  function handleRestoreLocalDraft() {
    try {
      const saved = window.sessionStorage.getItem(BLOG_DRAFT_STORAGE_KEY);
      if (!saved) {
        pushToast({ tone: "info", title: t("adminStudio.noLocalDraftToast") });
        return;
      }
      setDraft(JSON.parse(saved) as BlogEditorDraft);
      setPostErrors({});
      setInspectorOpen(true);
      setEditorVersionKey((prev) => prev + 1);
      pushToast({ tone: "info", title: t("adminStudio.localDraftRestoredToast") });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
    }
  }

  function clearPostError(key: BlogPostFieldKey) {
    setPostErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function blogFieldLabel(key: BlogPostFieldKey): string {
    const langTag = key.startsWith("pt") ? " (PT)" : key.startsWith("it") ? " (IT)" : "";
    if (key === "ptTitle" || key === "itTitle") return `${t("adminStudio.validation.fields.title")}${langTag}`;
    if (key === "ptSlug" || key === "itSlug") return `${t("adminStudio.validation.fields.slug")}${langTag}`;
    if (key === "ptExcerpt" || key === "itExcerpt") return `${t("adminStudio.validation.fields.excerpt")}${langTag}`;
    if (key === "ptContent" || key === "itContent") return `${t("adminStudio.validation.fields.content")}${langTag}`;
    if (key === "postCover") return t("adminStudio.validation.fields.cover");
    return t("adminStudio.validation.fields.readingMinutes");
  }

  function validateBlogDraft(
    currentDraft: BlogEditorDraft,
    activeLoc: "pt" | "it",
  ): Partial<Record<BlogPostFieldKey, string>> {
    const errors: Partial<Record<BlogPostFieldKey, string>> = {};
    const ptStarted = Boolean(currentDraft.ptTitle.trim() || currentDraft.ptExcerpt.trim());
    const itStarted = Boolean(currentDraft.itTitle.trim() || currentDraft.itExcerpt.trim());
    const checkPt = ptStarted || (!ptStarted && !itStarted && activeLoc === "pt");
    const checkIt = itStarted || (!ptStarted && !itStarted && activeLoc === "it");

    const validateLocale = (loc: "pt" | "it") => {
      const title = (loc === "pt" ? currentDraft.ptTitle : currentDraft.itTitle).trim();
      const rawSlug = (loc === "pt" ? currentDraft.ptSlug : currentDraft.itSlug).trim();
      const excerpt = (loc === "pt" ? currentDraft.ptExcerpt : currentDraft.itExcerpt).trim();
      const blocks = loc === "pt" ? currentDraft.ptBlocks : currentDraft.itBlocks;
      const richDoc = loc === "pt" ? currentDraft.ptRichDoc : currentDraft.itRichDoc;
      const effectiveSlug = rawSlug || slugifyEditorialText(title);

      const titleKey: BlogPostFieldKey = loc === "pt" ? "ptTitle" : "itTitle";
      const slugKey: BlogPostFieldKey = loc === "pt" ? "ptSlug" : "itSlug";
      const excerptKey: BlogPostFieldKey = loc === "pt" ? "ptExcerpt" : "itExcerpt";
      const contentKey: BlogPostFieldKey = loc === "pt" ? "ptContent" : "itContent";

      if (title.length < 3) errors[titleKey] = t("adminStudio.validation.titleRequired");
      else if (title.length > 180) errors[titleKey] = t("adminStudio.validation.titleMax");

      if (effectiveSlug.length < 2 || effectiveSlug.length > 100 || !SLUG_REGEX.test(effectiveSlug)) {
        errors[slugKey] = t("adminStudio.validation.slugInvalid");
      }

      if (excerpt.length < 10) errors[excerptKey] = t("adminStudio.validation.excerptRequired");
      else if (excerpt.length > 500) errors[excerptKey] = t("adminStudio.validation.excerptMax");

      if (extractPlainTextFromDraft(blocks, richDoc).length === 0) {
        errors[contentKey] = t("adminStudio.validation.contentRequired");
      }
    };

    if (checkPt) validateLocale("pt");
    if (checkIt) validateLocale("it");

    const cover = currentDraft.postCover.trim();
    if (cover && (cover.length > 300 || (!cover.startsWith("/images/") && !cover.startsWith("/api/media/")))) {
      errors.postCover = t("adminStudio.validation.coverInvalid");
    }

    const mins = Number(currentDraft.postReadingMinutes);
    if (!Number.isInteger(mins) || mins < 1 || mins > 90) {
      errors.postReadingMinutes = t("adminStudio.validation.readingMinutesInvalid");
    }

    return errors;
  }

  function mapApiFieldsToPostErrors(
    fields: readonly { readonly path?: string; readonly code?: string }[] | undefined,
  ): Partial<Record<BlogPostFieldKey, string>> {
    const mapped: Partial<Record<BlogPostFieldKey, string>> = {};
    if (!fields) return mapped;
    for (const f of fields) {
      const p = f.path ?? "";
      if (p === "pt.title") mapped.ptTitle = t("adminStudio.validation.titleRequired");
      else if (p === "pt.slug") mapped.ptSlug = t("adminStudio.validation.slugInvalid");
      else if (p === "pt.excerpt") mapped.ptExcerpt = t("adminStudio.validation.excerptRequired");
      else if (p.startsWith("pt.content") || p.startsWith("pt.richContent")) {
        mapped.ptContent = t("adminStudio.validation.contentRequired");
      } else if (p === "it.title") mapped.itTitle = t("adminStudio.validation.titleRequired");
      else if (p === "it.slug") mapped.itSlug = t("adminStudio.validation.slugInvalid");
      else if (p === "it.excerpt") mapped.itExcerpt = t("adminStudio.validation.excerptRequired");
      else if (p.startsWith("it.content") || p.startsWith("it.richContent")) {
        mapped.itContent = t("adminStudio.validation.contentRequired");
      } else if (p === "coverImagePath") mapped.postCover = t("adminStudio.validation.coverInvalid");
      else if (p === "readingMinutes") {
        mapped.postReadingMinutes = t("adminStudio.validation.readingMinutesInvalid");
      }
    }
    return mapped;
  }

  function focusBlogField(key: BlogPostFieldKey) {
    if (key.startsWith("pt")) setEditorLocale("pt");
    else if (key.startsWith("it")) setEditorLocale("it");

    const needsInspector =
      key === "ptExcerpt" ||
      key === "itExcerpt" ||
      key === "postCover" ||
      key === "postReadingMinutes";
    if (needsInspector) setInspectorOpen(true);

    const idMap: Record<BlogPostFieldKey, string> = {
      ptTitle: "editor-title-input",
      itTitle: "editor-title-input",
      ptSlug: "editor-slug-input",
      itSlug: "editor-slug-input",
      ptExcerpt: "editor-excerpt-input",
      itExcerpt: "editor-excerpt-input",
      ptContent: "editor-body-wrap",
      itContent: "editor-body-wrap",
      postCover: "post-cover",
      postReadingMinutes: "post-minutes",
    };

    window.setTimeout(() => {
      const target = document.getElementById(idMap[key]);
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        target.focus({ preventScroll: true });
      } else {
        target.querySelector<HTMLElement>(".ProseMirror")?.focus({ preventScroll: true });
      }
    }, 60);
  }

  function focusFirstInvalidBlogField(errors: Partial<Record<BlogPostFieldKey, string>>) {
    const order: readonly BlogPostFieldKey[] = [
      "ptTitle",
      "ptSlug",
      "ptContent",
      "ptExcerpt",
      "itTitle",
      "itSlug",
      "itContent",
      "itExcerpt",
      "postCover",
      "postReadingMinutes",
    ];
    const first = order.find((k) => Boolean(errors[k]));
    if (first) focusBlogField(first);
  }

  async function refreshPosts(includeDeleted = showTrashPosts) {
    const res = await fetch(
      includeDeleted ? "/api/admin/blog?includeDeleted=1" : "/api/admin/blog",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { readonly posts?: readonly AdminBlogPostRecord[] };
      setPosts(data.posts ?? []);
    }
  }

  async function handleTogglePostsTrash() {
    const next = !showTrashPosts;
    setLoadingTrashPosts(true);
    try {
      await refreshPosts(next);
      setShowTrashPosts(next);
      setBlogPage(1);
    } finally {
      setLoadingTrashPosts(false);
    }
  }

  async function handleRestorePost(postId: string) {
    setDeletingPostId(postId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "BLOG_POST", id: postId }),
      });
      if (res.ok) {
        await refreshPosts(showTrashPosts);
        pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setDeletingPostId(null);
    }
  }

  async function persistPost(overrideStatus?: ContentStatus) {
    if (!draft) return;
    const validationErrors = validateBlogDraft(draft, editorLocale);
    const errorKeys = Object.keys(validationErrors) as BlogPostFieldKey[];
    if (errorKeys.length > 0) {
      setPostErrors(validationErrors);
      focusFirstInvalidBlogField(validationErrors);
      pushToast({
        tone: "error",
        title: t("auth.errors.validationFailed"),
        description: errorKeys.map(blogFieldLabel).join(" · "),
      });
      return;
    }

    setPostErrors({});
    setSavingPost(true);

    const effectiveStatus = overrideStatus ?? draft.postStatus;
    const payload: Record<string, unknown> = {
      ...(draft.editingPostId ? { id: draft.editingPostId } : {}),
      discipline: draft.postDiscipline,
      disciplineId: draft.postDisciplineId,
      status: effectiveStatus,
      isFreeArea: draft.postIsFreeArea,
      freeAccessGate: draft.postFreeAccessGate,
      categoryIds: draft.postCategoryIds,
      tagIds: draft.postTagIds,
      coverImagePath: draft.postCover.trim() || null,
      readingMinutes: Number(draft.postReadingMinutes) || 5,
      indexInTutor: draft.postIndexInTutor,
    };

    if (draft.ptTitle.trim() && draft.ptExcerpt.trim()) {
      payload.pt = {
        title: draft.ptTitle.trim(),
        slug: (draft.ptSlug.trim() || slugifyEditorialText(draft.ptTitle)) || "artigo-pt",
        excerpt: draft.ptExcerpt.trim(),
        content: draft.ptBlocks.length > 0 ? draft.ptBlocks : EMPTY_BLOCK,
        richContent: draft.ptRichDoc,
      };
    }

    if (draft.itTitle.trim() && draft.itExcerpt.trim()) {
      payload.it = {
        title: draft.itTitle.trim(),
        slug: (draft.itSlug.trim() || slugifyEditorialText(draft.itTitle)) || "articolo-it",
        excerpt: draft.itExcerpt.trim(),
        content: draft.itBlocks.length > 0 ? draft.itBlocks : EMPTY_BLOCK,
        richContent: draft.itRichDoc,
      };
    }

    try {
      const url = draft.editingPostId
        ? `/api/admin/blog/${draft.editingPostId}`
        : "/api/admin/blog";
      const res = await fetch(url, {
        method: draft.editingPostId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        readonly error?: {
          readonly messageKey?: string;
          readonly details?: {
            readonly fields?: readonly { readonly path?: string; readonly code?: string }[];
          };
        };
      };
      if (!res.ok) {
        const mapped = mapApiFieldsToPostErrors(data.error?.details?.fields);
        const mappedKeys = Object.keys(mapped) as BlogPostFieldKey[];
        if (mappedKeys.length > 0) {
          setPostErrors(mapped);
          focusFirstInvalidBlogField(mapped);
        }
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
          ...(mappedKeys.length > 0
            ? { description: mappedKeys.map(blogFieldLabel).join(" · ") }
            : {}),
        });
        return;
      }
      await refreshPosts();
      try {
        window.sessionStorage.removeItem(BLOG_DRAFT_STORAGE_KEY);
      } catch {
        // Ignorar
      }
      setPostErrors({});
      setDraft(null);
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
    } finally {
      setSavingPost(false);
    }
  }

  async function handleSavePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await persistPost();
  }

  async function handleDeletePost(postId: string) {
    setDeletingPostId(postId);
    try {
      const res = await fetch(`/api/admin/blog/${postId}`, { method: "DELETE" });
      if (res.ok) {
        await refreshPosts();
        pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setDeletingPostId(null);
    }
  }

  const activeTitle = draft ? (editorLocale === "pt" ? draft.ptTitle : draft.itTitle) : "";
  const activeSlug = draft ? (editorLocale === "pt" ? draft.ptSlug : draft.itSlug) : "";
  const activeExcerpt = draft ? (editorLocale === "pt" ? draft.ptExcerpt : draft.itExcerpt) : "";
  const activeTitleKey: BlogPostFieldKey = editorLocale === "pt" ? "ptTitle" : "itTitle";
  const activeSlugKey: BlogPostFieldKey = editorLocale === "pt" ? "ptSlug" : "itSlug";
  const activeExcerptKey: BlogPostFieldKey = editorLocale === "pt" ? "ptExcerpt" : "itExcerpt";
  const activeContentKey: BlogPostFieldKey = editorLocale === "pt" ? "ptContent" : "itContent";
  const postErrorEntries = (Object.entries(postErrors) as Array<[BlogPostFieldKey, string | undefined]>).filter(
    (entry): entry is [BlogPostFieldKey, string] => Boolean(entry[1]),
  );
  const ptHasError = Boolean(postErrors.ptTitle || postErrors.ptSlug || postErrors.ptExcerpt || postErrors.ptContent);
  const itHasError = Boolean(postErrors.itTitle || postErrors.itSlug || postErrors.itExcerpt || postErrors.itContent);
  const ptReady = Boolean(draft?.ptTitle.trim() && draft?.ptExcerpt.trim());
  const itReady = Boolean(draft?.itTitle.trim() && draft?.itExcerpt.trim());

  if (!draft) {
    return (
          <section className="jp-bento-card overflow-hidden">
            <AdminListToolbar
              searchValue={blogSearch}
              onSearchChange={(val) => {
                setBlogSearch(val);
                setBlogPage(1);
              }}
              searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
              totalCount={filteredPosts.length}
              filters={
                <>
                  {!showTrashPosts && pagedPosts.length > 0 ? (
                    <BulkCheckbox
                      checked={sel.allSelected}
                      indeterminate={sel.count > 0 && !sel.allSelected}
                      label={t("adminStudio.bulk.selectAll")}
                      onChange={sel.toggleAll}
                    />
                  ) : null}
                  <select
                    aria-label={t("adminStudio.postStatusLabel")}
                    title={t("adminStudio.postStatusLabel")}
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as StatusFilter);
                      setBlogPage(1);
                    }}
                    className="jp-input jp-toolbar-select"
                  >
                    <option value="ALL">
                      {t("adminStudio.filterAll")} ({posts.length})
                    </option>
                    <option value="PUBLISHED">
                      {t("adminStudio.filterPublished")} ({posts.filter((p) => p.status === "PUBLISHED").length})
                    </option>
                    <option value="DRAFT">
                      {t("adminStudio.filterDraft")} ({posts.filter((p) => p.status === "DRAFT").length})
                    </option>
                    <option value="ARCHIVED">
                      {t("adminStudio.filterArchived")} ({posts.filter((p) => p.status === "ARCHIVED").length})
                    </option>
                  </select>
                  <select
                    aria-label={t("adminStudio.taxonomy.disciplineLabel")}
                    title={t("adminStudio.taxonomy.disciplineLabel")}
                    value={blogDiscFilter}
                    onChange={(e) => {
                      setBlogDiscFilter(e.target.value);
                      setBlogPage(1);
                    }}
                    className="jp-input jp-toolbar-select"
                  >
                    <option value="">{t("adminStudio.exercises.allDisciplines")}</option>
                    {taxonomy.disciplines.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.namePt}
                      </option>
                    ))}
                  </select>
                </>
              }
              actions={
                <>
                  <AdminTrashToggle
                    showingTrash={showTrashPosts}
                    loading={loadingTrashPosts}
                    onToggle={() => void handleTogglePostsTrash()}
                  />
                  {!showTrashPosts ? (
                    <>
                      <AdminActionButton
                        icon={<History className="h-3.5 w-3.5" />}
                        label={t("adminStudio.restoreLocalDraftCta")}
                        tooltip={t("adminStudio.restoreLocalDraftCta")}
                        variant="outline"
                        onClick={handleRestoreLocalDraft}
                      />
                      <AdminActionButton
                        icon={<Plus className="h-3.5 w-3.5" />}
                        label={t("adminStudio.newPostCta")}
                        tooltip={t("adminStudio.newPostCta")}
                        variant="primary"
                        onClick={openNewPostEditor}
                      />
                    </>
                  ) : null}
                </>
              }
            />

            {!showTrashPosts ? (
              <ContentBlogBulkBar
                count={sel.count}
                selectedIds={sel.selectedIds}
                onClear={sel.clear}
                onReload={() => refreshPosts()}
              />
            ) : null}

            {filteredPosts.length === 0 ? (
              <EmptyStateCard
                icon={<FileText className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
                title={t("adminStudio.emptyBlogList")}
                description={t("adminStudio.contentSubtitle")}
                action={
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.newPostCta")}
                    tooltip={t("adminStudio.newPostCta")}
                    variant="primary"
                    onClick={openNewPostEditor}
                  />
                }
              />
            ) : (
              <>
                <div className="divide-y divide-[var(--color-hairline)]">
                  {pagedPosts.map((post) => {
                    const displayTitle =
                      post.translations.pt?.title ?? post.translations.it?.title ?? post.id;
                    const displaySlug = post.translations.pt?.slug ?? post.translations.it?.slug ?? "";
                    return (
                      <article
                        key={post.id}
                        className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-4">
                          {!showTrashPosts ? (
                            <div className="pt-1">
                              <BulkCheckbox
                                checked={sel.isSelected(post.id)}
                                label={`${t("adminStudio.bulk.selectRow")}: ${displayTitle}`}
                                onChange={() => sel.toggle(post.id)}
                              />
                            </div>
                          ) : null}
                          {post.coverImagePath ? (
                            <div className="hidden h-16 w-24 shrink-0 overflow-hidden rounded-card border border-[var(--color-hairline)] bg-[var(--color-subtle)] sm:block">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={post.coverImagePath}
                                alt={displayTitle}
                                className="h-full w-full object-cover"
                              />
                            </div>
                          ) : null}

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-meta font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]">
                              <span className="text-[var(--color-brand-secondary)]">
                                {disciplineLabel(post.discipline)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{post.readingMinutes} min</span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`rounded-pill px-2 py-1 ${
                                  post.status === "PUBLISHED"
                                    ? "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
                                    : post.status === "ARCHIVED"
                                      ? "bg-[var(--color-subtle)] text-[var(--color-secondary)]"
                                      : "bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]"
                                }`}
                              >
                                {statusLabel(post.status)}
                              </span>
                              {post.indexInTutor ? (
                                <span className="rounded-pill bg-[var(--color-info-bg)] px-2 py-1 text-[var(--color-brand-accent)]">
                                  Tutor
                                </span>
                              ) : null}
                              <span className="rounded-pill border border-[var(--color-hairline)] px-1.5 py-1 text-meta">
                                {post.translations.pt ? "PT" : "—"} / {post.translations.it ? "IT" : "—"}
                              </span>
                            </div>

                            <h2 className="text-block font-semibold leading-snug tracking-[-0.015em] text-[var(--admin-text)]">
                              <AdminTitleEditButton
                                label={displayTitle}
                                editTooltipPrefix={t("adminStudio.editCta")}
                                disabled={Boolean(post.deletedAt)}
                                onClick={() => openEditPostEditor(post)}
                              />
                            </h2>

                            {displaySlug ? (
                              <p className="truncate text-meta text-[var(--color-secondary)]">
                                /blog/{displaySlug}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {post.deletedAt ? (
                            <AdminRestoreButton
                              itemLabel={displayTitle}
                              loading={deletingPostId === post.id}
                              onRestore={() => void handleRestorePost(post.id)}
                            />
                          ) : (
                            <>
                              {post.status === "PUBLISHED" && displaySlug ? (
                                <AdminActionLink
                                  href={`/${post.translations.pt ? "pt" : "it"}/blog/${displaySlug}`}
                                  external
                                  icon={<ExternalLink className="h-3.5 w-3.5" />}
                                  label={t("adminStudio.viewPublicCta")}
                                  tooltip={`${t("adminStudio.viewPublicCta")}: ${displayTitle}`}
                                />
                              ) : null}
                              <AdminActionButton
                                icon={<Pencil className="h-3.5 w-3.5" />}
                                label={t("adminStudio.editCta")}
                                tooltip={`${t("adminStudio.editCta")}: ${displayTitle}`}
                                onClick={() => openEditPostEditor(post)}
                              />
                              <ConfirmInlineAction
                                triggerLabel={t("adminStudio.deleteCta")}
                                triggerSrSuffix={displayTitle}
                                confirmMessage={t("adminStudio.confirmDeleteTitle")}
                                confirmLabel={t("adminStudio.confirmDeleteCta")}
                                cancelLabel={t("adminStudio.cancelCta")}
                                loading={deletingPostId === post.id}
                                onConfirm={() => handleDeletePost(post.id)}
                              />
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
                <AdminPagination
                  totalItems={filteredPosts.length}
                  page={blogPage}
                  pageSize={blogPageSize}
                  onPageChange={setBlogPage}
                  onPageSizeChange={setBlogPageSize}
                />
              </>
            )}
          </section>
    );
  }

  return (
    <ContentBlogEditor
      editor={{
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
      }}
    />
  );
}
