"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { EditorialTiptapEditor } from "@/components/admin/EditorialTiptapEditor";
import { MediaLibraryModal } from "@/components/admin/MediaLibraryModal";
import { TaxonomyInlinePicker } from "@/components/admin/TaxonomyInlinePicker";
import { TaxonomyPanel } from "@/components/admin/TaxonomyPanel";
import {
  AdminActionButton,
  AdminActionLink,
  AdminInlineFormPanel,
  AdminListToolbar,
  AdminPagination,
  AdminRestoreButton,
  AdminTitleEditButton,
  AdminTrashToggle,
  CefrMultiSelect,
  ConfirmInlineAction,
  EmptyStateCard,
  handleIntegerKeyDown,
  HelpTooltip,
  ModuleSwitch,
  sanitizeIntegerInput,
  SegmentedControl,
  useAdminStudioFocus,
  useAdminToast,
} from "@/components/admin/ui";
import {
  AlertCircle,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Headphones,
  History,
  Image as ImageIcon,
  Link2,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import type {
  AdminBlogPostRecord,
  AdminFreeResourceRecord,
  MediaAssetRecord,
} from "@/domain/admin/types";
import type {
  AccessGate,
  ContentDiscipline,
  ContentStatus,
  EditorialBlock,
  FreeResourceType,
} from "@/domain/content/types";
import type { RichTextDoc } from "@/domain/content/rich-doc";
import {
  audioEmbedProviderLabel,
  formatYouTubeWatchUrl,
  isSafeExternalResourceUrl,
  parseAudioEmbedUrl,
  parseYouTubeVideoInput,
} from "@/domain/media/media-embed";
import type {
  CefrLevel,
  SupportMaterialRecord,
  TaxonomySnapshot,
} from "@/domain/taxonomy/types";
import { slugifyEditorialText } from "@/domain/media/media-security";

export interface AdminContentClientProps {
  readonly initialPosts: readonly AdminBlogPostRecord[];
  readonly initialResources: readonly AdminFreeResourceRecord[];
  readonly initialMedia: readonly MediaAssetRecord[];
  readonly initialTaxonomy?: TaxonomySnapshot;
  readonly initialMaterials?: readonly SupportMaterialRecord[];
}

const EMPTY_BLOCK: readonly EditorialBlock[] = [
  { type: "paragraph", text: "Escreva seu conteúdo editorial aqui." },
];

const BLOG_DRAFT_STORAGE_KEY = "jp_admin_blog_draft_v2";
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const CEFR_ORDER: readonly CefrLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

function formatCefrLevelsLabel(levels: readonly CefrLevel[]): string {
  const sorted = CEFR_ORDER.filter((l) => levels.includes(l));
  if (sorted.length === 0) return "A1";
  if (sorted.length === 1) return sorted[0]!;
  const indices = sorted.map((l) => CEFR_ORDER.indexOf(l));
  const isContiguous = indices.every((idx, i) => i === 0 || idx === indices[i - 1]! + 1);
  return isContiguous ? `${sorted[0]}–${sorted[sorted.length - 1]}` : sorted.join(", ");
}

function parseCefrLevelsFromRecord(
  cefrLevel: CefrLevel | null,
  levelLabel: string,
): CefrLevel[] {
  const rangeMatch = levelLabel.match(/(A1|A2|B1|B2|C1|C2)\s*[–-]\s*(A1|A2|B1|B2|C1|C2)/u);
  if (rangeMatch?.[1] && rangeMatch[2]) {
    const start = CEFR_ORDER.indexOf(rangeMatch[1] as CefrLevel);
    const end = CEFR_ORDER.indexOf(rangeMatch[2] as CefrLevel);
    if (start !== -1 && end !== -1 && end >= start) {
      return CEFR_ORDER.slice(start, end + 1);
    }
  }
  const found = CEFR_ORDER.filter((lvl) => new RegExp(`\\b${lvl}\\b`, "u").test(levelLabel));
  if (found.length > 0) return found;
  return cefrLevel ? [cefrLevel] : ["A1"];
}

type BlogPostFieldKey =
  | "ptTitle"
  | "ptSlug"
  | "ptExcerpt"
  | "ptContent"
  | "itTitle"
  | "itSlug"
  | "itExcerpt"
  | "itContent"
  | "postCover"
  | "postReadingMinutes";

type SupportMaterialFieldKey =
  | "resTitlePt"
  | "resSlugPt"
  | "resSummaryPt"
  | "resTitleIt"
  | "resSlugIt"
  | "resSummaryIt"
  | "resVideoUrl"
  | "resExternalUrl";

type MaterialUiType = "PDF_GUIDE" | "VIDEO_LESSON" | "AUDIO" | "EXTERNAL_LINK";

type PendingMaterialAction =
  | { readonly type: "new" }
  | { readonly type: "edit"; readonly material: SupportMaterialRecord }
  | { readonly type: "close" };

function normalizeMaterialUiType(type: FreeResourceType): MaterialUiType {
  if (type === "VIDEO_LESSON" || type === "AUDIO" || type === "EXTERNAL_LINK") return type;
  return "PDF_GUIDE";
}

function extractTextFromRichNode(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const record = node as { readonly text?: unknown; readonly content?: unknown };
  const own = typeof record.text === "string" ? record.text : "";
  const children = Array.isArray(record.content)
    ? record.content.map(extractTextFromRichNode).filter(Boolean).join(" ")
    : "";
  return [own, children].filter(Boolean).join(" ");
}

function extractPlainTextFromDraft(
  blocks: readonly EditorialBlock[],
  richDoc: RichTextDoc | null,
): string {
  const raw = richDoc
    ? extractTextFromRichNode(richDoc)
    : blocks
        .map((b) => {
          if (b.type === "paragraph" || b.type === "heading" || b.type === "quote") return b.text;
          if (b.type === "callout") return `${b.title} ${b.text}`;
          return "";
        })
        .join(" ");
  return raw.replace(/\s+/gu, " ").trim();
}

function buildExcerptSuggestion(
  blocks: readonly EditorialBlock[],
  richDoc: RichTextDoc | null,
): string {
  const plain = extractPlainTextFromDraft(blocks, richDoc);
  if (!plain) return "";
  const maxLen = 180;
  if (plain.length <= maxLen) return plain;
  const sliced = plain.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

interface BlogEditorDraft {
  readonly editingPostId: string | null;
  readonly postDiscipline: ContentDiscipline;
  readonly postDisciplineId: string | null;
  readonly postStatus: ContentStatus;
  readonly postIsFreeArea: boolean;
  readonly postFreeAccessGate: AccessGate;
  readonly postCategoryIds: readonly string[];
  readonly postTagIds: readonly string[];
  readonly postReadingMinutes: string;
  readonly postCover: string;
  readonly postIndexInTutor: boolean;
  readonly ptTitle: string;
  readonly ptSlug: string;
  readonly ptExcerpt: string;
  readonly ptBlocks: readonly EditorialBlock[];
  readonly ptRichDoc: RichTextDoc | null;
  readonly itTitle: string;
  readonly itSlug: string;
  readonly itExcerpt: string;
  readonly itBlocks: readonly EditorialBlock[];
  readonly itRichDoc: RichTextDoc | null;
}

type StatusFilter = "ALL" | ContentStatus;

function emptyDraft(defaultDisciplineId: string | null = null): BlogEditorDraft {
  return {
    editingPostId: null,
    postDiscipline: "ITALIAN",
    postDisciplineId: defaultDisciplineId,
    postStatus: "DRAFT",
    postIsFreeArea: false,
    postFreeAccessGate: "PUBLIC",
    postCategoryIds: [],
    postTagIds: [],
    postReadingMinutes: "5",
    postCover: "",
    postIndexInTutor: false,
    ptTitle: "",
    ptSlug: "",
    ptExcerpt: "",
    ptBlocks: EMPTY_BLOCK,
    ptRichDoc: null,
    itTitle: "",
    itSlug: "",
    itExcerpt: "",
    itBlocks: EMPTY_BLOCK,
    itRichDoc: null,
  };
}

function postToDraft(post: AdminBlogPostRecord): BlogEditorDraft {
  return {
    editingPostId: post.id,
    postDiscipline: post.discipline,
    postDisciplineId: post.disciplineId ?? null,
    postStatus: post.status,
    postIsFreeArea: post.isFreeArea ?? false,
    postFreeAccessGate: post.freeAccessGate ?? "PUBLIC",
    postCategoryIds: post.categoryIds ?? [],
    postTagIds: post.tagIds ?? [],
    postReadingMinutes: String(post.readingMinutes),
    postCover: post.coverImagePath ?? "",
    postIndexInTutor: post.indexInTutor,
    ptTitle: post.translations.pt?.title ?? "",
    ptSlug: post.translations.pt?.slug ?? "",
    ptExcerpt: post.translations.pt?.excerpt ?? "",
    ptBlocks: post.translations.pt?.content ?? EMPTY_BLOCK,
    ptRichDoc: (post.translations.pt?.richContent as RichTextDoc | null) ?? null,
    itTitle: post.translations.it?.title ?? "",
    itSlug: post.translations.it?.slug ?? "",
    itExcerpt: post.translations.it?.excerpt ?? "",
    itBlocks: post.translations.it?.content ?? EMPTY_BLOCK,
    itRichDoc: (post.translations.it?.richContent as RichTextDoc | null) ?? null,
  };
}

/**
 * Estúdio de Conteúdo em Modo Estúdio Expandido:
 * - Abas: Artigos do Blog · Materiais de Apoio · Biblioteca de Mídia · Taxonomia;
 * - Ao abrir o editor de artigo, oculta cabeçalho/filtros e recolhe o rail lateral para ícones;
 * - Editor Tiptap completo com abas PT/IT, slug discreto + gerar automático e rodapé de métricas;
 * - Taxonomia compartilhada inline e flag "Disponível na Área Gratuita".
 */
export function AdminContentClient({
  initialPosts,
  initialResources,
  initialMedia,
  initialTaxonomy = { disciplines: [], categories: [], tags: [] },
  initialMaterials = [],
}: AdminContentClientProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();
  const { setFocusMode } = useAdminStudioFocus();

  const [tab, setTab] = useState<"blog" | "free" | "media" | "taxonomy">("blog");
  const [posts, setPosts] = useState<readonly AdminBlogPostRecord[]>(initialPosts);
  const [resources, setResources] = useState<readonly AdminFreeResourceRecord[]>(initialResources);
  const [materials, setMaterials] = useState<readonly SupportMaterialRecord[]>(initialMaterials);
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);
  const [media, setMedia] = useState<readonly MediaAssetRecord[]>(initialMedia);

  // Blog list-first & editor state
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [blogSearch, setBlogSearch] = useState("");
  const [blogDiscFilter, setBlogDiscFilter] = useState("");
  const [blogPage, setBlogPage] = useState(1);
  const [blogPageSize, setBlogPageSize] = useState(10);
  const [showTrashPosts, setShowTrashPosts] = useState(false);
  const [loadingTrashPosts, setLoadingTrashPosts] = useState(false);

  // Materials list filters & pagination
  const [matSearch, setMatSearch] = useState("");
  const [matTypeFilter, setMatTypeFilter] = useState<"ALL" | MaterialUiType>("ALL");
  const [matDiscFilter, setMatDiscFilter] = useState("");
  const [matPage, setMatPage] = useState(1);
  const [matPageSize, setMatPageSize] = useState(10);
  const [showTrashMaterials, setShowTrashMaterials] = useState(false);
  const [loadingTrashMaterials, setLoadingTrashMaterials] = useState(false);

  // Media library filters & pagination
  const [mediaSearch, setMediaSearch] = useState("");
  const [mediaKindFilter, setMediaKindFilter] = useState<"ALL" | "IMAGE" | "AUDIO_CLIP" | "VIDEO_CLIP">("ALL");
  const [mediaPage, setMediaPage] = useState(1);
  const [mediaPageSize, setMediaPageSize] = useState(9);
  const [showTrashMedia, setShowTrashMedia] = useState(false);
  const [loadingTrashMedia, setLoadingTrashMedia] = useState(false);

  const [draft, setDraft] = useState<BlogEditorDraft | null>(null);
  const [editorLocale, setEditorLocale] = useState<"pt" | "it">("pt");
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [editorVersionKey, setEditorVersionKey] = useState(0);
  const [savingPost, setSavingPost] = useState(false);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [postErrors, setPostErrors] = useState<Partial<Record<BlogPostFieldKey, string>>>({});
  const [resErrors, setResErrors] = useState<Partial<Record<SupportMaterialFieldKey, string>>>({});

  // Ativa/desativa Modo Estúdio Expandido conforme o editor está aberto
  useEffect(() => {
    setFocusMode(tab === "blog" && draft !== null);
    return () => setFocusMode(false);
  }, [tab, draft, setFocusMode]);

  // Media modal (sempre fora de <form>)
  const [mediaModalMode, setMediaModalMode] = useState<
    "cover" | "editor" | "library" | "materialCover" | "materialMedia" | null
  >(null);
  const editorInsertRef = useRef<((asset: MediaAssetRecord) => void) | null>(null);

  // Free/Support materials form state
  const [showResourceForm, setShowResourceForm] = useState(false);
  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const [resLocale, setResLocale] = useState<"pt" | "it">("pt");
  const [resDiscipline, setResDiscipline] = useState<ContentDiscipline>("ITALIAN");
  const [resDisciplineId, setResDisciplineId] = useState<string | null>(
    initialTaxonomy.disciplines[0]?.id ?? null,
  );
  const [resCefrLevels, setResCefrLevels] = useState<CefrLevel[]>(["A1", "A2"]);
  const [resType, setResType] = useState<MaterialUiType>("PDF_GUIDE");
  const [resAudioSource, setResAudioSource] = useState<"LIBRARY" | "EMBED">("LIBRARY");
  const [resIsFreeArea, setResIsFreeArea] = useState(true);
  const [resGate, setResGate] = useState<AccessGate>("PUBLIC");
  const [resStatus, setResStatus] = useState<ContentStatus>("PUBLISHED");
  const [resCategoryIds, setResCategoryIds] = useState<readonly string[]>([]);
  const [resTagIds, setResTagIds] = useState<readonly string[]>([]);
  const [resTitlePt, setResTitlePt] = useState("");
  const [resSlugPt, setResSlugPt] = useState("");
  const [resSummaryPt, setResSummaryPt] = useState("");
  const [resTitleIt, setResTitleIt] = useState("");
  const [resSlugIt, setResSlugIt] = useState("");
  const [resSummaryIt, setResSummaryIt] = useState("");
  const [resVideoUrl, setResVideoUrl] = useState("");
  const [resExternalUrl, setResExternalUrl] = useState("");
  const [resCoverImagePath, setResCoverImagePath] = useState("");
  const [resMediaAssetId, setResMediaAssetId] = useState<string | null>(null);
  const [resDurationLabel, setResDurationLabel] = useState("");
  const [savingResource, setSavingResource] = useState(false);
  const [deletingResourceId, setDeletingResourceId] = useState<string | null>(null);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);
  const [materialBaseline, setMaterialBaseline] = useState<string>("");
  const [pendingMaterialAction, setPendingMaterialAction] = useState<PendingMaterialAction | null>(null);
  const materialFormRef = useRef<HTMLFormElement | null>(null);
  const unsavedDialogRef = useRef<HTMLDialogElement | null>(null);

  const currentMaterialSnapshot = useMemo(
    () =>
      JSON.stringify({
        resDiscipline,
        resDisciplineId,
        resCefrLevels,
        resType,
        resAudioSource,
        resIsFreeArea,
        resGate,
        resStatus,
        resCategoryIds,
        resTagIds,
        resTitlePt,
        resSlugPt,
        resSummaryPt,
        resTitleIt,
        resSlugIt,
        resSummaryIt,
        resVideoUrl,
        resExternalUrl,
        resCoverImagePath,
        resMediaAssetId,
        resDurationLabel,
      }),
    [
      resDiscipline,
      resDisciplineId,
      resCefrLevels,
      resType,
      resAudioSource,
      resIsFreeArea,
      resGate,
      resStatus,
      resCategoryIds,
      resTagIds,
      resTitlePt,
      resSlugPt,
      resSummaryPt,
      resTitleIt,
      resSlugIt,
      resSummaryIt,
      resVideoUrl,
      resExternalUrl,
      resCoverImagePath,
      resMediaAssetId,
      resDurationLabel,
    ],
  );

  const isMaterialDirty = showResourceForm && Boolean(materialBaseline) && currentMaterialSnapshot !== materialBaseline;

  useEffect(() => {
    const dialog = unsavedDialogRef.current;
    if (!dialog) return;
    if (pendingMaterialAction && !dialog.open) {
      dialog.showModal();
    } else if (!pendingMaterialAction && dialog.open) {
      dialog.close();
    }
  }, [pendingMaterialAction]);

  async function refreshTaxonomy() {
    const res = await fetch("/api/admin/taxonomy", { cache: "no-store" });
    if (res.ok) {
      setTaxonomy((await res.json()) as TaxonomySnapshot);
    }
  }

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

  const filteredMedia = useMemo(() => {
    const q = mediaSearch.trim().toLowerCase();
    return media.filter((asset) => {
      if (showTrashMedia ? !asset.deletedAt : Boolean(asset.deletedAt)) return false;
      if (mediaKindFilter !== "ALL" && asset.kind !== mediaKindFilter) return false;
      if (q) {
        const hay = `${asset.altPt} ${asset.altIt ?? ""} ${asset.fileName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [media, showTrashMedia, mediaSearch, mediaKindFilter]);

  const pagedMedia = useMemo(() => {
    const safePage = Math.min(mediaPage, Math.max(1, Math.ceil(filteredMedia.length / mediaPageSize)));
    return filteredMedia.slice((safePage - 1) * mediaPageSize, safePage * mediaPageSize);
  }, [filteredMedia, mediaPage, mediaPageSize]);

  const allMaterialRows = useMemo(
    () =>
      materials.length > 0 || showTrashMaterials
        ? materials.map((m) => ({
            id: m.id,
            deletedAt: m.deletedAt ?? null,
            materialRecord: m as SupportMaterialRecord | null,
            discipline: m.legacyDiscipline,
            disciplineId: m.disciplineId,
            disciplineName:
              taxonomy.disciplines.find((d) => d.id === m.disciplineId)?.namePt ??
              (m.legacyDiscipline === "PORTUGUESE"
                ? t("catalog.disciplinePortuguese")
                : m.legacyDiscipline === "CULTURE"
                  ? t("adminStudio.enums.cultureDiscipline")
                  : t("catalog.disciplineItalian")),
            resourceType: m.resourceType,
            uiType: normalizeMaterialUiType(m.resourceType),
            levelLabel: m.levelLabel,
            downloadCount: m.downloadCount,
            isFreeArea: m.isFreeArea,
            accessGate: m.freeAccessGate,
            mediaAssetId: m.mediaAssetId,
            r2ObjectKey: m.r2ObjectKey,
            videoExternalId: m.videoExternalId,
            externalUrl: m.externalUrl,
            linkedReferences: m.linkedReferences ?? [],
            hasPt: Boolean(m.translations.pt),
            hasIt: Boolean(m.translations.it),
            title: m.translations.pt?.title ?? m.translations.it?.title ?? m.id,
            searchText: `${m.translations.pt?.title ?? ""} ${m.translations.it?.title ?? ""} ${m.translations.pt?.summary ?? ""} ${m.translations.it?.summary ?? ""}`.toLowerCase(),
          }))
        : resources.map((r) => ({
            id: r.id,
            deletedAt: r.deletedAt ?? null,
            materialRecord: null as SupportMaterialRecord | null,
            discipline: r.discipline,
            disciplineId: null as string | null,
            disciplineName:
              r.discipline === "PORTUGUESE"
                ? t("catalog.disciplinePortuguese")
                : r.discipline === "CULTURE"
                  ? t("adminStudio.enums.cultureDiscipline")
                  : t("catalog.disciplineItalian"),
            resourceType: r.resourceType,
            uiType: normalizeMaterialUiType(r.resourceType),
            levelLabel: r.levelLabel,
            downloadCount: r.downloadCount,
            isFreeArea: true,
            accessGate: r.accessGate,
            mediaAssetId: null as string | null,
            r2ObjectKey: r.r2ObjectKey,
            videoExternalId: r.videoExternalId,
            externalUrl: null as string | null,
            linkedReferences: [] as readonly { id: string; kind: "COURSE"; title: string; moduleTitle?: string | null }[],
            hasPt: Boolean(r.translations.pt),
            hasIt: Boolean(r.translations.it),
            title: r.translations.pt?.title ?? r.translations.it?.title ?? r.id,
            searchText: `${r.translations.pt?.title ?? ""} ${r.translations.it?.title ?? ""}`.toLowerCase(),
          })),
    [materials, resources, showTrashMaterials, taxonomy.disciplines, t],
  );

  const filteredMaterials = useMemo(() => {
    const q = matSearch.trim().toLowerCase();
    return allMaterialRows.filter((item) => {
      if (showTrashMaterials ? !item.deletedAt : Boolean(item.deletedAt)) return false;
      if (matTypeFilter !== "ALL" && item.uiType !== matTypeFilter) return false;
      if (matDiscFilter && item.disciplineId !== matDiscFilter && item.discipline !== matDiscFilter) {
        return false;
      }
      if (q && !item.searchText.includes(q)) return false;
      return true;
    });
  }, [allMaterialRows, showTrashMaterials, matSearch, matTypeFilter, matDiscFilter]);

  const pagedMaterials = useMemo(() => {
    const safePage = Math.min(matPage, Math.max(1, Math.ceil(filteredMaterials.length / matPageSize)));
    return filteredMaterials.slice((safePage - 1) * matPageSize, safePage * matPageSize);
  }, [filteredMaterials, matPage, matPageSize]);

  const detectedAudioEmbed = useMemo(
    () => (resType === "AUDIO" && resAudioSource === "EMBED" ? parseAudioEmbedUrl(resExternalUrl) : null),
    [resType, resAudioSource, resExternalUrl],
  );

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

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

  function resourceTypeLabel(type: FreeResourceType): string {
    switch (type) {
      case "PDF_GUIDE":
        return t("adminStudio.enums.resourceType.PDF_GUIDE");
      case "VIDEO_LESSON":
        return t("adminStudio.enums.resourceType.VIDEO_LESSON");
      case "AUDIO":
        return t("adminStudio.enums.resourceType.AUDIO");
      case "EXERCISE_SHEET":
        return t("adminStudio.enums.resourceType.EXERCISE_SHEET");
      case "EXTERNAL_LINK":
        return t("adminStudio.enums.resourceType.EXTERNAL_LINK");
      default:
        return type;
    }
  }

  function mediaSourceLabel(source: string): string {
    switch (source) {
      case "UPLOAD":
        return t("adminStudio.enums.mediaSource.UPLOAD");
      case "UNSPLASH":
        return t("adminStudio.enums.mediaSource.UNSPLASH");
      case "PEXELS":
        return t("adminStudio.enums.mediaSource.PEXELS");
      case "PIXABAY":
        return t("adminStudio.enums.mediaSource.PIXABAY");
      default:
        return source;
    }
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

  function clearResError(key: SupportMaterialFieldKey) {
    setResErrors((prev) => {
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

  async function refreshMaterialsList(includeDeleted = showTrashMaterials) {
    const res = await fetch(
      includeDeleted ? "/api/admin/materials?includeDeleted=1" : "/api/admin/materials",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { readonly materials?: readonly SupportMaterialRecord[] };
      setMaterials(data.materials ?? []);
    }
  }

  async function refreshMediaList(includeDeleted = showTrashMedia) {
    const res = await fetch(
      includeDeleted ? "/api/admin/media?includeDeleted=1" : "/api/admin/media",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { readonly assets?: readonly MediaAssetRecord[] };
      setMedia(data.assets ?? []);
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

  async function handleToggleMaterialsTrash() {
    const next = !showTrashMaterials;
    setLoadingTrashMaterials(true);
    try {
      if (next) closeMaterialFormImmediately();
      await refreshMaterialsList(next);
      setShowTrashMaterials(next);
      setMatPage(1);
    } finally {
      setLoadingTrashMaterials(false);
    }
  }

  async function handleRestoreMaterial(materialId: string) {
    setDeletingResourceId(materialId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "SUPPORT_MATERIAL", id: materialId }),
      });
      if (res.ok) {
        await refreshMaterialsList(showTrashMaterials);
        pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setDeletingResourceId(null);
    }
  }

  async function handleToggleMediaTrash() {
    const next = !showTrashMedia;
    setLoadingTrashMedia(true);
    try {
      await refreshMediaList(next);
      setShowTrashMedia(next);
      setMediaPage(1);
    } finally {
      setLoadingTrashMedia(false);
    }
  }

  async function handleRestoreAsset(assetId: string) {
    setDeletingAssetId(assetId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "MEDIA_ASSET", id: assetId }),
      });
      if (res.ok) {
        await refreshMediaList(showTrashMedia);
        pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setDeletingAssetId(null);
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

  function applyNewMaterialForm() {
    const defaultDiscId = taxonomy.disciplines[0]?.id ?? null;
    setEditingMaterialId(null);
    setResLocale("pt");
    setResErrors({});
    setResDiscipline("ITALIAN");
    setResDisciplineId(defaultDiscId);
    setResCefrLevels(["A1", "A2"]);
    setResType("PDF_GUIDE");
    setResAudioSource("LIBRARY");
    setResIsFreeArea(true);
    setResGate("PUBLIC");
    setResStatus("PUBLISHED");
    setResCategoryIds([]);
    setResTagIds([]);
    setResTitlePt("");
    setResSlugPt("");
    setResSummaryPt("");
    setResTitleIt("");
    setResSlugIt("");
    setResSummaryIt("");
    setResVideoUrl("");
    setResExternalUrl("");
    setResCoverImagePath("");
    setResMediaAssetId(null);
    setResDurationLabel("");
    setMaterialBaseline(
      JSON.stringify({
        resDiscipline: "ITALIAN",
        resDisciplineId: defaultDiscId,
        resCefrLevels: ["A1", "A2"],
        resType: "PDF_GUIDE",
        resAudioSource: "LIBRARY",
        resIsFreeArea: true,
        resGate: "PUBLIC",
        resStatus: "PUBLISHED",
        resCategoryIds: [],
        resTagIds: [],
        resTitlePt: "",
        resSlugPt: "",
        resSummaryPt: "",
        resTitleIt: "",
        resSlugIt: "",
        resSummaryIt: "",
        resVideoUrl: "",
        resExternalUrl: "",
        resCoverImagePath: "",
        resMediaAssetId: null,
        resDurationLabel: "",
      }),
    );
    setShowResourceForm(true);
    window.setTimeout(() => materialFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  function applyEditMaterialForm(m: SupportMaterialRecord) {
    const cefrLevels = parseCefrLevelsFromRecord(m.cefrLevel, m.levelLabel);
    const uiType = normalizeMaterialUiType(m.resourceType);
    const audioSource: "LIBRARY" | "EMBED" = uiType === "AUDIO" && m.externalUrl ? "EMBED" : "LIBRARY";
    const videoUrl = formatYouTubeWatchUrl(m.videoExternalId);
    const titlePt = m.translations.pt?.title ?? "";
    const slugPt = m.translations.pt?.slug ?? "";
    const summaryPt = m.translations.pt?.summary ?? "";
    const titleIt = m.translations.it?.title ?? "";
    const slugIt = m.translations.it?.slug ?? "";
    const summaryIt = m.translations.it?.summary ?? "";
    const externalUrl = m.externalUrl ?? "";
    const coverPath = m.coverImagePath ?? "";
    const duration = m.durationLabel ?? "";

    setEditingMaterialId(m.id);
    setResLocale(m.translations.pt ? "pt" : "it");
    setResErrors({});
    setResDiscipline(m.legacyDiscipline);
    setResDisciplineId(m.disciplineId);
    setResCefrLevels(cefrLevels);
    setResType(uiType);
    setResAudioSource(audioSource);
    setResIsFreeArea(m.isFreeArea);
    setResGate(m.freeAccessGate);
    setResStatus(m.status);
    setResCategoryIds(m.categoryIds);
    setResTagIds(m.tagIds);
    setResTitlePt(titlePt);
    setResSlugPt(slugPt);
    setResSummaryPt(summaryPt);
    setResTitleIt(titleIt);
    setResSlugIt(slugIt);
    setResSummaryIt(summaryIt);
    setResVideoUrl(videoUrl);
    setResExternalUrl(externalUrl);
    setResCoverImagePath(coverPath);
    setResMediaAssetId(m.mediaAssetId);
    setResDurationLabel(duration);
    setMaterialBaseline(
      JSON.stringify({
        resDiscipline: m.legacyDiscipline,
        resDisciplineId: m.disciplineId,
        resCefrLevels: cefrLevels,
        resType: uiType,
        resAudioSource: audioSource,
        resIsFreeArea: m.isFreeArea,
        resGate: m.freeAccessGate,
        resStatus: m.status,
        resCategoryIds: m.categoryIds,
        resTagIds: m.tagIds,
        resTitlePt: titlePt,
        resSlugPt: slugPt,
        resSummaryPt: summaryPt,
        resTitleIt: titleIt,
        resSlugIt: slugIt,
        resSummaryIt: summaryIt,
        resVideoUrl: videoUrl,
        resExternalUrl: externalUrl,
        resCoverImagePath: coverPath,
        resMediaAssetId: m.mediaAssetId,
        resDurationLabel: duration,
      }),
    );
    setShowResourceForm(true);
    window.setTimeout(() => materialFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  function closeMaterialFormImmediately() {
    setShowResourceForm(false);
    setEditingMaterialId(null);
    setResErrors({});
    setMaterialBaseline("");
  }

  function executePendingMaterialAction(action: PendingMaterialAction) {
    if (action.type === "new") applyNewMaterialForm();
    else if (action.type === "edit") applyEditMaterialForm(action.material);
    else closeMaterialFormImmediately();
  }

  function openNewMaterialForm() {
    if (showResourceForm && isMaterialDirty) {
      setPendingMaterialAction({ type: "new" });
      return;
    }
    applyNewMaterialForm();
  }

  function openEditMaterialForm(m: SupportMaterialRecord) {
    if (showResourceForm && editingMaterialId === m.id) {
      materialFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (showResourceForm && isMaterialDirty) {
      setPendingMaterialAction({ type: "edit", material: m });
      return;
    }
    applyEditMaterialForm(m);
  }

  function requestCloseMaterialForm() {
    if (showResourceForm && isMaterialDirty) {
      setPendingMaterialAction({ type: "close" });
      return;
    }
    closeMaterialFormImmediately();
  }

  async function persistMaterial(closeOnSuccess = true): Promise<boolean> {
    const nextResErrors: Partial<Record<SupportMaterialFieldKey, string>> = {};

    const ptStarted = Boolean(resTitlePt.trim() || resSummaryPt.trim());
    const itStarted = Boolean(resTitleIt.trim() || resSummaryIt.trim());
    const checkPt = ptStarted || (!ptStarted && !itStarted && resLocale === "pt");
    const checkIt = itStarted || (!ptStarted && !itStarted && resLocale === "it");

    const ptTitleVal = resTitlePt.trim();
    const ptSlugVal = resSlugPt.trim() || slugifyEditorialText(ptTitleVal);
    const ptSummaryVal = resSummaryPt.trim();
    const itTitleVal = resTitleIt.trim();
    const itSlugVal = resSlugIt.trim() || slugifyEditorialText(itTitleVal);
    const itSummaryVal = resSummaryIt.trim();

    if (checkPt) {
      if (ptTitleVal.length < 2) nextResErrors.resTitlePt = t("adminStudio.validation.titleRequired");
      if (ptSlugVal.length < 2 || !SLUG_REGEX.test(ptSlugVal)) {
        nextResErrors.resSlugPt = t("adminStudio.validation.slugInvalid");
      }
      if (ptSummaryVal.length < 4) nextResErrors.resSummaryPt = t("adminStudio.validation.excerptRequired");
    }
    if (checkIt) {
      if (itTitleVal.length < 2) nextResErrors.resTitleIt = t("adminStudio.validation.titleRequired");
      if (itSlugVal.length < 2 || !SLUG_REGEX.test(itSlugVal)) {
        nextResErrors.resSlugIt = t("adminStudio.validation.slugInvalid");
      }
      if (itSummaryVal.length < 4) nextResErrors.resSummaryIt = t("adminStudio.validation.excerptRequired");
    }

    let parsedVideoId: string | null = null;
    if (resType === "VIDEO_LESSON") {
      if (!resVideoUrl.trim()) {
        nextResErrors.resVideoUrl = t("adminStudio.materials.videoUrlInvalid");
      } else {
        parsedVideoId = parseYouTubeVideoInput(resVideoUrl);
        if (!parsedVideoId) {
          nextResErrors.resVideoUrl = t("adminStudio.materials.videoUrlInvalid");
        }
      }
    }

    let finalExternalUrl: string | null = null;
    if (resType === "AUDIO" && resAudioSource === "EMBED") {
      const parsedAudio = parseAudioEmbedUrl(resExternalUrl);
      if (!parsedAudio) {
        nextResErrors.resExternalUrl = t("adminStudio.materials.audioEmbedUrlInvalid");
      } else {
        finalExternalUrl = parsedAudio.canonicalUrl;
      }
    } else if (resType === "EXTERNAL_LINK") {
      if (!isSafeExternalResourceUrl(resExternalUrl)) {
        nextResErrors.resExternalUrl = t("adminStudio.materials.externalUrlInvalid");
      } else {
        finalExternalUrl = resExternalUrl.trim();
      }
    }

    const resErrKeys = Object.keys(nextResErrors) as SupportMaterialFieldKey[];
    if (resErrKeys.length > 0) {
      setResErrors(nextResErrors);
      const firstKey = resErrKeys[0]!;
      if (firstKey.endsWith("It")) setResLocale("it");
      else if (firstKey.endsWith("Pt")) setResLocale("pt");

      const idMap: Record<SupportMaterialFieldKey, string> = {
        resTitlePt: "res-title-input",
        resSlugPt: "res-slug-input",
        resSummaryPt: "res-summary-input",
        resTitleIt: "res-title-input",
        resSlugIt: "res-slug-input",
        resSummaryIt: "res-summary-input",
        resVideoUrl: "res-video-url",
        resExternalUrl: "res-external-url",
      };
      window.setTimeout(() => document.getElementById(idMap[firstKey])?.focus(), 50);
      pushToast({
        tone: "error",
        title: t("auth.errors.validationFailed"),
        description: resErrKeys
          .map((k) => {
            if (k === "resTitlePt") return `${t("adminStudio.validation.fields.title")} (PT)`;
            if (k === "resTitleIt") return `${t("adminStudio.validation.fields.title")} (IT)`;
            if (k === "resSlugPt") return `${t("adminStudio.validation.fields.slug")} (PT)`;
            if (k === "resSlugIt") return `${t("adminStudio.validation.fields.slug")} (IT)`;
            if (k === "resSummaryPt") return `${t("adminStudio.validation.fields.summary")} (PT)`;
            if (k === "resSummaryIt") return `${t("adminStudio.validation.fields.summary")} (IT)`;
            if (k === "resVideoUrl") return t("adminStudio.materials.videoUrlLabel");
            return t("adminStudio.materials.externalUrlLabel");
          })
          .join(" · "),
      });
      return false;
    }

    setResErrors({});
    setSavingResource(true);
    const orderedLevels = CEFR_ORDER.filter((l) => resCefrLevels.includes(l));
    const primaryCefr: CefrLevel = orderedLevels[0] ?? "A1";
    const formattedLevel = formatCefrLevelsLabel(orderedLevels);
    const isVideo = resType === "VIDEO_LESSON";
    const isLink = resType === "EXTERNAL_LINK";

    try {
      const url = editingMaterialId
        ? `/api/admin/materials/${editingMaterialId}`
        : "/api/admin/materials";
      const res = await fetch(url, {
        method: editingMaterialId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingMaterialId ? { id: editingMaterialId } : {}),
          disciplineId: resDisciplineId,
          legacyDiscipline: resDiscipline,
          cefrLevel: primaryCefr,
          levelLabel: formattedLevel,
          resourceType: resType,
          isFreeArea: resIsFreeArea,
          freeAccessGate: resGate,
          status: resStatus,
          coverImagePath: isVideo || isLink ? resCoverImagePath.trim() || null : null,
          mediaAssetId:
            resType === "PDF_GUIDE" || (resType === "AUDIO" && resAudioSource === "LIBRARY")
              ? resMediaAssetId
              : null,
          videoProvider: isVideo && parsedVideoId ? "YOUTUBE" : null,
          videoExternalId: isVideo ? parsedVideoId : null,
          externalUrl: finalExternalUrl,
          durationLabel:
            isVideo || resType === "AUDIO" ? resDurationLabel.trim() || null : null,
          categoryIds: resCategoryIds,
          tagIds: resTagIds,
          ...(checkPt
            ? {
                pt: {
                  title: ptTitleVal,
                  slug: ptSlugVal || "material-pt",
                  summary: ptSummaryVal,
                },
              }
            : {}),
          ...(checkIt
            ? {
                it: {
                  title: itTitleVal,
                  slug: itSlugVal || "materiale-it",
                  summary: itSummaryVal,
                },
              }
            : {}),
        }),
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
        const mappedRes: Partial<Record<SupportMaterialFieldKey, string>> = {};
        for (const f of data.error?.details?.fields ?? []) {
          if (f.path === "pt.title") mappedRes.resTitlePt = t("adminStudio.validation.titleRequired");
          else if (f.path === "pt.slug") mappedRes.resSlugPt = t("adminStudio.validation.slugInvalid");
          else if (f.path === "pt.summary") mappedRes.resSummaryPt = t("adminStudio.validation.excerptRequired");
          else if (f.path === "it.title") mappedRes.resTitleIt = t("adminStudio.validation.titleRequired");
          else if (f.path === "it.slug") mappedRes.resSlugIt = t("adminStudio.validation.slugInvalid");
          else if (f.path === "it.summary") mappedRes.resSummaryIt = t("adminStudio.validation.excerptRequired");
          else if (f.path === "externalUrl") {
            mappedRes.resExternalUrl =
              resType === "AUDIO"
                ? t("adminStudio.materials.audioEmbedUrlInvalid")
                : t("adminStudio.materials.externalUrlInvalid");
          }
        }
        if (Object.keys(mappedRes).length > 0) setResErrors(mappedRes);
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return false;
      }
      const listRes = await fetch("/api/admin/materials", { cache: "no-store" });
      if (listRes.ok) {
        const listData = (await listRes.json()) as {
          readonly materials?: readonly SupportMaterialRecord[];
        };
        setMaterials(listData.materials ?? []);
      }
      setEditingMaterialId(null);
      setResErrors({});
      setMaterialBaseline("");
      setResTitlePt("");
      setResSlugPt("");
      setResSummaryPt("");
      setResTitleIt("");
      setResSlugIt("");
      setResSummaryIt("");
      setResVideoUrl("");
      setResExternalUrl("");
      setResCoverImagePath("");
      setResMediaAssetId(null);
      setResDurationLabel("");
      setResCategoryIds([]);
      setResTagIds([]);
      if (closeOnSuccess) setShowResourceForm(false);
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
      return true;
    } finally {
      setSavingResource(false);
    }
  }

  async function handleSaveResource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await persistMaterial(true);
  }

  async function handleDeleteResource(resourceId: string) {
    setDeletingResourceId(resourceId);
    try {
      const matRes = await fetch(`/api/admin/materials/${resourceId}`, { method: "DELETE" });
      if (matRes.ok) {
        if (editingMaterialId === resourceId) {
          closeMaterialFormImmediately();
        }
        setMaterials((prev) => prev.filter((r) => r.id !== resourceId));
        setResources((prev) => prev.filter((r) => r.id !== resourceId));
        pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
        return;
      }
      const res = await fetch(`/api/admin/free-resources/${resourceId}`, { method: "DELETE" });
      if (res.ok) {
        setResources((prev) => prev.filter((r) => r.id !== resourceId));
        pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setDeletingResourceId(null);
    }
  }

  async function handleCopyMediaUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      pushToast({ tone: "info", title: t("adminStudio.addressCopiedToast"), description: url });
    } catch {
      pushToast({ tone: "error", title: t("adminStudio.addressCopyFailedToast") });
    }
  }

  async function handleDeleteAsset(assetId: string) {
    setDeletingAssetId(assetId);
    try {
      const res = await fetch(`/api/admin/media/${assetId}`, { method: "DELETE" });
      if (res.ok) {
        setMedia((prev) => prev.filter((a) => a.id !== assetId));
        pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setDeletingAssetId(null);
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

  const displayMaterialsCount = materials.length > 0 ? materials.length : resources.length;
  const hideTopTabs = tab === "blog" && draft !== null;

  return (
    <div className="flex flex-col gap-4">
      {!hideTopTabs ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            label={t("adminStudio.contentTitle")}
            value={tab}
            onChange={(next) => {
              setTab(next);
              if (next !== "blog") setDraft(null);
            }}
            options={[
              { value: "blog", label: t("adminStudio.tabBlog"), badge: posts.length },
              {
                value: "free",
                label: t("adminStudio.tabFreeResources"),
                badge: displayMaterialsCount,
              },
              {
                value: "media",
                label: t("adminStudio.tabMediaLibrary"),
                badge: media.length,
              },
              {
                value: "taxonomy",
                label: t("adminStudio.tabTaxonomy"),
                badge:
                  taxonomy.disciplines.length +
                  taxonomy.categories.length +
                  taxonomy.tags.length,
              },
            ]}
          />
        </div>
      ) : null}

      {/* ABA: BLOG (List-First + Estúdio Editorial 2 Colunas) */}
      {tab === "blog" ? (
        !draft ? (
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
                          {post.coverImagePath ? (
                            <div className="hidden h-16 w-24 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-subtle)] sm:block">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={post.coverImagePath}
                                alt={displayTitle}
                                className="h-full w-full object-cover"
                              />
                            </div>
                          ) : null}

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]">
                              <span className="text-[var(--color-brand-secondary)]">
                                {disciplineLabel(post.discipline)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{post.readingMinutes} min</span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`rounded-full px-2 py-0.5 ${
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
                                <span className="rounded-full bg-[var(--color-info-bg)] px-2 py-0.5 text-[var(--color-brand-accent)]">
                                  Tutor
                                </span>
                              ) : null}
                              <span className="rounded border border-[var(--color-hairline)] px-1.5 py-0.5 text-[10px]">
                                {post.translations.pt ? "PT" : "—"} / {post.translations.it ? "IT" : "—"}
                              </span>
                            </div>

                            <h2 className="text-base font-semibold leading-snug tracking-[-0.015em] text-[var(--admin-text)]">
                              <AdminTitleEditButton
                                label={displayTitle}
                                editTooltipPrefix={t("adminStudio.editCta")}
                                disabled={Boolean(post.deletedAt)}
                                onClick={() => openEditPostEditor(post)}
                              />
                            </h2>

                            {displaySlug ? (
                              <p className="truncate text-xs text-[var(--color-secondary)]">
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
        ) : (
          /* MODO EDITOR — Topbar fixa + 2 colunas (Canvas First | Inspector 4 blocos) */
          <form
            onSubmit={(e) => void handleSavePost(e)}
            className="jp-bento-card overflow-hidden"
          >
            <div className="sticky top-4 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--admin-border)] bg-[var(--admin-surface)]/95 px-4 py-3 backdrop-blur-sm sm:px-5">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-[40px]"
                  disabled={savingPost}
                  onClick={() => setDraft(null)}
                >
                  ← {t("adminStudio.backToArticlesCta")}
                </Button>
                <span className="text-xs font-medium text-[var(--color-secondary)]">
                  ● {statusLabel(draft.postStatus)} · {t("adminStudio.localDraftSavedBadge")}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-[40px]"
                  aria-pressed={inspectorOpen}
                  onClick={() => setInspectorOpen((prev) => !prev)}
                >
                  {inspectorOpen ? t("adminStudio.inspectorOnCta") : t("adminStudio.inspectorOffCta")}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-[40px]"
                  disabled={savingPost}
                  onClick={() => void persistPost("DRAFT")}
                >
                  {t("adminStudio.saveDraftCta")}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  className="min-h-[40px]"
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
              <div className="flex min-w-0 flex-col gap-4 p-5 sm:p-7">
                {postErrorEntries.length > 0 ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[var(--admin-alert)]/40 bg-[var(--admin-alert-soft)] px-3.5 py-2.5 text-xs text-[var(--admin-alert)]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="font-semibold">
                      {t("adminStudio.validation.summaryBannerPrefix")}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {postErrorEntries.map(([key]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => focusBlogField(key)}
                          className="cursor-pointer rounded-full border border-[var(--admin-alert)]/40 bg-[var(--admin-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--admin-alert)] underline-offset-2 hover:underline"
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
                    className={`w-full rounded-[var(--radius-sm)] border px-4 py-3 font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)] placeholder:text-[var(--color-secondary)]/70 ${
                      postErrors[activeTitleKey]
                        ? "border-[var(--admin-alert)] bg-[var(--admin-alert-soft)]/50 focus:border-[var(--admin-alert)]"
                        : "border-[var(--color-hairline)] bg-[var(--color-surface)] focus:border-[var(--color-brand-primary)]"
                    }`}
                  />
                  {postErrors[activeTitleKey] ? (
                    <p id="editor-title-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                      {postErrors[activeTitleKey]}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--admin-text-muted)]">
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
                      className={`min-w-[180px] flex-1 rounded-[7px] border px-2 py-1 text-xs text-[var(--admin-text)] transition-colors ${
                        postErrors[activeSlugKey]
                          ? "border-[var(--admin-alert)] bg-[var(--admin-alert-soft)]/60"
                          : "border-transparent bg-[var(--admin-surface-muted)]/70 hover:border-[var(--admin-border)] focus:border-[var(--admin-accent)] focus:bg-[var(--admin-surface)]"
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
                      className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-[7px] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2.5 text-[11px] font-medium text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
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
                    <p id="editor-slug-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                      {postErrors[activeSlugKey]}
                    </p>
                  ) : null}
                </div>

                {/* Abas PT / IT destacadas acima do editor */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--admin-border)] pb-2">
                  <div className="flex items-center gap-1.5" role="tablist" aria-label={t("adminStudio.inspectorBlockLanguages")}>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={editorLocale === "pt"}
                      onClick={() => setEditorLocale("pt")}
                      className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                        editorLocale === "pt"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                      }`}
                    >
                      <span>{t("adminStudio.versionPtTab")}</span>
                      {ptHasError ? (
                        <span className="h-2 w-2 rounded-full bg-[var(--admin-alert)]" aria-hidden="true" />
                      ) : ptReady ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--admin-positive)]" aria-hidden="true" />
                      ) : null}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={editorLocale === "it"}
                      onClick={() => setEditorLocale("it")}
                      className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                        editorLocale === "it"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                      }`}
                    >
                      <span>{t("adminStudio.versionItTab")}</span>
                      {itHasError ? (
                        <span className="h-2 w-2 rounded-full bg-[var(--admin-alert)]" aria-hidden="true" />
                      ) : itReady ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--admin-positive)]" aria-hidden="true" />
                      ) : null}
                    </button>
                  </div>
                </div>

                <div id="editor-body-wrap" className="flex flex-col gap-1.5">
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
                    onRequestMedia={(insertFn) => {
                      editorInsertRef.current = insertFn;
                      setMediaModalMode("editor");
                    }}
                  />
                  {postErrors[activeContentKey] ? (
                    <p id="editor-content-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                      {postErrors[activeContentKey]}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Sidebar Inspector: 3 blocos lógicos verticais */}
              {inspectorOpen ? (
                <aside className="divide-y divide-[var(--color-hairline)] border-t border-[var(--color-hairline)] bg-[var(--color-canvas)]/45 lg:border-t-0">
                  {/* Bloco 01 */}
                  <div className="space-y-4 p-5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--color-brand-primary)]">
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

                    <div className="space-y-2 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[var(--admin-text)]">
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
                      <p className="text-[11px] text-[var(--admin-text-muted)]">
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
                          className="jp-input text-xs"
                        >
                          <option value="PUBLIC">{t("adminStudio.accessGatePublic")}</option>
                          <option value="FREE_ACCOUNT">{t("adminStudio.accessGateAccount")}</option>
                        </select>
                      ) : null}
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="post-minutes" className="text-xs font-medium text-[var(--admin-text)]">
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
                        <p id="post-minutes-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                          {postErrors.postReadingMinutes}
                        </p>
                      ) : null}
                    </div>

                    <label className="flex items-start gap-2.5 text-xs leading-relaxed text-[var(--admin-text)]">
                      <input
                        type="checkbox"
                        checked={draft.postIndexInTutor}
                        onChange={(e) =>
                          setDraft((prev) =>
                            prev ? { ...prev, postIndexInTutor: e.target.checked } : prev,
                          )
                        }
                        className="mt-0.5 h-4 w-4 accent-[var(--admin-accent)]"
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
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--color-brand-primary)]">
                      {t("adminStudio.inspectorBlockCover")}
                    </p>
                    <div className="flex aspect-[16/9] items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
                      {draft.postCover.trim() ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={draft.postCover}
                          alt={activeTitle || t("adminStudio.postCoverLabel")}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="px-3 text-center text-xs text-[var(--color-secondary)]">
                          {t("adminStudio.noCoverPlaceholder")}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-[40px] flex-1"
                        onClick={() => setMediaModalMode("cover")}
                      >
                        {t("adminStudio.chooseMediaCta")}
                      </Button>
                      {draft.postCover.trim() ? (
                        <Button
                          type="button"
                          variant="quiet"
                          size="sm"
                          className="min-h-[40px] text-[var(--color-danger-text)]"
                          onClick={() =>
                            setDraft((prev) => (prev ? { ...prev, postCover: "" } : prev))
                          }
                        >
                          {t("adminStudio.removeCoverCta")}
                        </Button>
                      ) : null}
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="post-cover" className="text-xs font-medium text-[var(--color-secondary)]">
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
                        className="jp-input text-xs"
                      />
                      {postErrors.postCover ? (
                        <p id="post-cover-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                          {postErrors.postCover}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Bloco 03 */}
                  <div className="space-y-3 p-5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--color-brand-primary)]">
                      {t("adminStudio.inspectorBlockExcerpt")}
                    </p>
                    <div className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label htmlFor="editor-excerpt-input" className="text-xs font-medium text-[var(--color-primary)]">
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
                          className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[6px] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 text-[11px] font-medium text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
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
                        className="jp-input text-xs leading-relaxed"
                      />
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--admin-text-muted)]">
                        <span id="editor-excerpt-hint">{t("adminStudio.validation.excerptHint")}</span>
                        <span className="tabular-nums">{activeExcerpt.trim().length}/500</span>
                      </div>
                      {postErrors[activeExcerptKey] ? (
                        <p id="editor-excerpt-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                          {postErrors[activeExcerptKey]}
                        </p>
                      ) : null}
                    </div>
                  </div>

                </aside>
              ) : null}
            </div>
          </form>
        )
      ) : null}

      {/* ABA: MATERIAIS DE APOIO */}
      {tab === "free" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={matSearch}
            onSearchChange={(val) => {
              setMatSearch(val);
              setMatPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredMaterials.length}
            filters={
              <>
                <select
                  aria-label="Tipo"
                  title="Tipo"
                  value={matTypeFilter}
                  onChange={(e) => {
                    setMatTypeFilter(e.target.value as "ALL" | MaterialUiType);
                    setMatPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                >
                  <option value="ALL">{t("adminStudio.exercises.allTypes")}</option>
                  <option value="PDF_GUIDE">{t("adminStudio.materials.typeFile")}</option>
                  <option value="VIDEO_LESSON">{t("adminStudio.materials.typeVideo")}</option>
                  <option value="AUDIO">{t("adminStudio.materials.typeAudio")}</option>
                  <option value="EXTERNAL_LINK">{t("adminStudio.materials.typeExternalLink")}</option>
                </select>
                <select
                  aria-label={t("adminStudio.taxonomy.disciplineLabel")}
                  title={t("adminStudio.taxonomy.disciplineLabel")}
                  value={matDiscFilter}
                  onChange={(e) => {
                    setMatDiscFilter(e.target.value);
                    setMatPage(1);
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
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashMaterials}
                  loading={loadingTrashMaterials}
                  onToggle={() => void handleToggleMaterialsTrash()}
                />
                {!showTrashMaterials && (!showResourceForm || editingMaterialId) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.toggleNewResourceCta")}
                    tooltip={t("adminStudio.toggleNewResourceCta")}
                    variant="primary"
                    onClick={openNewMaterialForm}
                  />
                ) : null}
              </div>
            }
          />

          {showResourceForm ? (
            <AdminInlineFormPanel
              formRef={materialFormRef}
              title={
                editingMaterialId
                  ? t("adminStudio.materials.editTitle")
                  : t("adminStudio.materials.newTitle")
              }
              onSubmit={(e) => void handleSaveResource(e)}
              onCancel={requestCloseMaterialForm}
              cancelLabel={t("adminStudio.cancelCta")}
              submitLabel={t("adminStudio.saveCta")}
              savingLabel={t("adminStudio.savingCta")}
              saving={savingResource}
            >

              {/* 01 · Tipo e conteúdo */}
              <fieldset className="space-y-4">
                <legend className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                  {t("adminStudio.materials.sectionMedia")}
                </legend>

                <div
                  role="radiogroup"
                  aria-label="Tipo"
                  className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
                >
                  {(
                    [
                      {
                        value: "PDF_GUIDE" as const,
                        label: t("adminStudio.materials.typeFile"),
                        hint: t("adminStudio.materials.typeFileHint"),
                        icon: <FileText className="h-4 w-4" aria-hidden="true" />,
                      },
                      {
                        value: "VIDEO_LESSON" as const,
                        label: t("adminStudio.materials.typeVideo"),
                        hint: t("adminStudio.materials.typeVideoHint"),
                        icon: <Video className="h-4 w-4" aria-hidden="true" />,
                      },
                      {
                        value: "AUDIO" as const,
                        label: t("adminStudio.materials.typeAudio"),
                        hint: t("adminStudio.materials.typeAudioHint"),
                        icon: <Headphones className="h-4 w-4" aria-hidden="true" />,
                      },
                      {
                        value: "EXTERNAL_LINK" as const,
                        label: t("adminStudio.materials.typeExternalLink"),
                        hint: t("adminStudio.materials.typeExternalLinkHint"),
                        icon: <Link2 className="h-4 w-4" aria-hidden="true" />,
                      },
                    ] as const
                  ).map((opt) => {
                    const active = resType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        title={`${opt.label} — ${opt.hint}`}
                        onClick={() => {
                          setResType(opt.value);
                          clearResError("resVideoUrl");
                          clearResError("resExternalUrl");
                        }}
                        className={`flex cursor-pointer flex-col items-start gap-1 rounded-[12px] border p-3.5 text-left transition-colors ${
                          active
                            ? "border-[var(--admin-accent)] bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]"
                            : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)]"
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 text-xs font-semibold">
                          {opt.icon}
                          <span>{opt.label}</span>
                        </span>
                        <span className="text-[11px] leading-snug text-[var(--admin-text-muted)]">
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Painel dinâmico conforme Tipo escolhido */}
                <div className="rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                  {resType === "VIDEO_LESSON" ? (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                      <div className="flex flex-col gap-1 lg:col-span-8">
                        <label htmlFor="res-video-url" className="text-xs font-medium text-[var(--admin-text)]">
                          {t("adminStudio.materials.videoUrlLabel")} *
                        </label>
                        <input
                          id="res-video-url"
                          type="url"
                          aria-invalid={Boolean(resErrors.resVideoUrl)}
                          aria-describedby={resErrors.resVideoUrl ? "res-video-error" : undefined}
                          placeholder={t("adminStudio.materials.videoUrlPlaceholder")}
                          value={resVideoUrl}
                          onChange={(e) => {
                            clearResError("resVideoUrl");
                            setResVideoUrl(e.target.value);
                          }}
                          className="jp-input"
                        />
                        {resErrors.resVideoUrl ? (
                          <p id="res-video-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                            {resErrors.resVideoUrl}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-col gap-1 lg:col-span-4">
                        <label htmlFor="res-duration" className="text-xs font-medium text-[var(--admin-text)]">
                          {t("adminStudio.materials.durationLabel")}
                        </label>
                        <input
                          id="res-duration"
                          type="text"
                          placeholder={t("adminStudio.materials.durationPlaceholder")}
                          value={resDurationLabel}
                          onChange={(e) => setResDurationLabel(e.target.value)}
                          className="jp-input"
                        />
                      </div>
                      <div className="flex flex-col gap-2.5 border-t border-[var(--admin-border)] pt-4 lg:col-span-12">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label htmlFor="res-cover" className="text-xs font-medium text-[var(--admin-text)]">
                            {t("adminStudio.postCoverLabel")}
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <AdminActionButton
                              icon={<ImageIcon className="h-3.5 w-3.5" />}
                              label={t("adminStudio.chooseMediaCta")}
                              tooltip={t("adminStudio.chooseMediaCta")}
                              onClick={() => setMediaModalMode("materialCover")}
                            />
                            {resCoverImagePath.trim() ? (
                              <AdminActionButton
                                icon={<Trash2 className="h-3.5 w-3.5" />}
                                label={t("adminStudio.removeCoverCta")}
                                tooltip={t("adminStudio.removeCoverCta")}
                                variant="danger"
                                onClick={() => setResCoverImagePath("")}
                              />
                            ) : null}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-4">
                          {resCoverImagePath.trim() ? (
                            <div className="h-20 w-36 shrink-0 overflow-hidden rounded-[8px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={resCoverImagePath}
                                alt={resTitlePt || resTitleIt || t("adminStudio.postCoverLabel")}
                                className="h-full w-full object-cover"
                              />
                            </div>
                          ) : null}
                          <input
                            id="res-cover"
                            type="text"
                            placeholder="/images/... ou /api/media/..."
                            value={resCoverImagePath}
                            onChange={(e) => setResCoverImagePath(e.target.value)}
                            className="jp-input min-w-[220px] flex-1 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  ) : resType === "AUDIO" ? (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <SegmentedControl<"LIBRARY" | "EMBED">
                          label={t("adminStudio.materials.audioSourceLabel")}
                          value={resAudioSource}
                          onChange={(next) => {
                            setResAudioSource(next);
                            clearResError("resExternalUrl");
                          }}
                          options={[
                            { value: "LIBRARY", label: t("adminStudio.materials.audioSourceLibrary") },
                            { value: "EMBED", label: t("adminStudio.materials.audioSourceEmbed") },
                          ]}
                        />
                        <div className="flex w-full max-w-[220px] flex-col gap-1">
                          <label htmlFor="res-duration" className="text-xs font-medium text-[var(--admin-text)]">
                            {t("adminStudio.materials.durationLabel")}
                          </label>
                          <input
                            id="res-duration"
                            type="text"
                            placeholder={t("adminStudio.materials.durationPlaceholder")}
                            value={resDurationLabel}
                            onChange={(e) => setResDurationLabel(e.target.value)}
                            className="jp-input py-1.5 text-xs"
                          />
                        </div>
                      </div>

                      {resAudioSource === "LIBRARY" ? (
                        <div className="space-y-3 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/40 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[var(--admin-text)]">
                              {t("adminStudio.materials.audioAssetLabel")}
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              <AdminActionButton
                                icon={<Headphones className="h-3.5 w-3.5" />}
                                label={t("adminStudio.materials.chooseAudioCta")}
                                tooltip={t("adminStudio.materials.chooseAudioCta")}
                                onClick={() => setMediaModalMode("materialMedia")}
                              />
                              {resMediaAssetId ? (
                                <AdminActionButton
                                  icon={<Trash2 className="h-3.5 w-3.5" />}
                                  label={t("adminStudio.materials.removeAudioCta")}
                                  tooltip={t("adminStudio.materials.removeAudioCta")}
                                  variant="danger"
                                  onClick={() => setResMediaAssetId(null)}
                                />
                              ) : null}
                            </div>
                          </div>
                          {resMediaAssetId ? (
                            <audio controls preload="none" src={`/api/media/${resMediaAssetId}`} className="w-full" />
                          ) : null}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="res-external-url" className="text-xs font-medium text-[var(--admin-text)]">
                            {t("adminStudio.materials.audioEmbedUrlLabel")} *
                          </label>
                          <input
                            id="res-external-url"
                            type="url"
                            aria-invalid={Boolean(resErrors.resExternalUrl)}
                            aria-describedby={resErrors.resExternalUrl ? "res-external-error" : "res-external-hint"}
                            placeholder={t("adminStudio.materials.audioEmbedUrlPlaceholder")}
                            value={resExternalUrl}
                            onChange={(e) => {
                              clearResError("resExternalUrl");
                              setResExternalUrl(e.target.value);
                            }}
                            className="jp-input"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span id="res-external-hint" className="text-[var(--admin-text-muted)]">
                              {t("adminStudio.materials.audioEmbedUrlHint")}
                            </span>
                            {detectedAudioEmbed ? (
                              <span className="rounded-full bg-[var(--admin-positive-soft)] px-2.5 py-0.5 font-semibold text-[var(--admin-positive)]">
                                {t("adminStudio.materials.audioDetectedProvider", {
                                  provider: audioEmbedProviderLabel(detectedAudioEmbed.provider),
                                })}
                              </span>
                            ) : null}
                          </div>
                          {resErrors.resExternalUrl ? (
                            <p id="res-external-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                              {resErrors.resExternalUrl}
                            </p>
                          ) : null}
                        </div>
                      )}
                    </div>
                  ) : resType === "EXTERNAL_LINK" ? (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                      <div className="flex flex-col gap-1 lg:col-span-7">
                        <label htmlFor="res-external-url" className="text-xs font-medium text-[var(--admin-text)]">
                          {t("adminStudio.materials.externalUrlLabel")} *
                        </label>
                        <input
                          id="res-external-url"
                          type="url"
                          aria-invalid={Boolean(resErrors.resExternalUrl)}
                          aria-describedby={resErrors.resExternalUrl ? "res-external-error" : undefined}
                          placeholder={t("adminStudio.materials.externalUrlPlaceholder")}
                          value={resExternalUrl}
                          onChange={(e) => {
                            clearResError("resExternalUrl");
                            setResExternalUrl(e.target.value);
                          }}
                          className="jp-input"
                        />
                        {resErrors.resExternalUrl ? (
                          <p id="res-external-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                            {resErrors.resExternalUrl}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-col gap-1 lg:col-span-5">
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor="res-cover" className="text-xs font-medium text-[var(--admin-text)]">
                            {t("adminStudio.postCoverLabel")}
                          </label>
                          <AdminActionButton
                            icon={<ImageIcon className="h-3.5 w-3.5" />}
                            label={t("adminStudio.chooseMediaCta")}
                            tooltip={t("adminStudio.chooseMediaCta")}
                            className="min-h-[30px] px-2.5 text-[11px]"
                            onClick={() => setMediaModalMode("materialCover")}
                          />
                        </div>
                        <input
                          id="res-cover"
                          type="text"
                          placeholder="/images/... ou /api/media/..."
                          value={resCoverImagePath}
                          onChange={(e) => setResCoverImagePath(e.target.value)}
                          className="jp-input text-xs"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[var(--admin-text)]">
                        {t("adminStudio.materials.linkedFileLabel")}
                        {resMediaAssetId
                          ? ` · ${media.find((a) => a.id === resMediaAssetId)?.altPt ?? "Mídia selecionada"}`
                          : ""}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <AdminActionButton
                          icon={<FolderOpen className="h-3.5 w-3.5" />}
                          label={t("adminStudio.materials.chooseFileCta")}
                          tooltip={t("adminStudio.materials.chooseFileCta")}
                          onClick={() => setMediaModalMode("materialMedia")}
                        />
                        {resMediaAssetId ? (
                          <AdminActionButton
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            label={t("adminStudio.removeCoverCta")}
                            tooltip={t("adminStudio.removeCoverCta")}
                            variant="danger"
                            onClick={() => setResMediaAssetId(null)}
                          />
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              </fieldset>

              {/* 02 · Conteúdo Bilíngue (PT / IT) */}
              <fieldset className="space-y-3 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <legend className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                    {t("adminStudio.materials.sectionBilingual")}
                  </legend>
                  <div className="flex items-center gap-1.5" role="tablist" aria-label={t("adminStudio.materials.sectionBilingual")}>
                    <button
                      type="button"
                      role="tab"
                      title={t("adminStudio.versionPtTab")}
                      aria-selected={resLocale === "pt"}
                      onClick={() => setResLocale("pt")}
                      className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                        resLocale === "pt"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                      }`}
                    >
                      <span>{t("adminStudio.versionPtTab")}</span>
                      {resErrors.resTitlePt || resErrors.resSlugPt || resErrors.resSummaryPt ? (
                        <span className="h-2 w-2 rounded-full bg-[var(--admin-alert)]" aria-hidden="true" />
                      ) : resTitlePt.trim() && resSummaryPt.trim() ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--admin-positive)]" aria-hidden="true" />
                      ) : null}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      title={t("adminStudio.versionItTab")}
                      aria-selected={resLocale === "it"}
                      onClick={() => setResLocale("it")}
                      className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                        resLocale === "it"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                      }`}
                    >
                      <span>{t("adminStudio.versionItTab")}</span>
                      {resErrors.resTitleIt || resErrors.resSlugIt || resErrors.resSummaryIt ? (
                        <span className="h-2 w-2 rounded-full bg-[var(--admin-alert)]" aria-hidden="true" />
                      ) : resTitleIt.trim() && resSummaryIt.trim() ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--admin-positive)]" aria-hidden="true" />
                      ) : null}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="flex flex-col gap-1 md:col-span-7">
                    <label htmlFor="res-title-input" className="text-xs font-medium text-[var(--admin-text)]">
                      {t("adminStudio.titleLabel")} ({resLocale.toUpperCase()})
                    </label>
                    <input
                      id="res-title-input"
                      type="text"
                      aria-invalid={Boolean(resLocale === "pt" ? resErrors.resTitlePt : resErrors.resTitleIt)}
                      value={resLocale === "pt" ? resTitlePt : resTitleIt}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (resLocale === "pt") {
                          clearResError("resTitlePt");
                          clearResError("resSlugPt");
                          setResTitlePt(val);
                          if (!editingMaterialId) setResSlugPt(slugifyEditorialText(val));
                        } else {
                          clearResError("resTitleIt");
                          clearResError("resSlugIt");
                          setResTitleIt(val);
                          if (!editingMaterialId) setResSlugIt(slugifyEditorialText(val));
                        }
                      }}
                      className="jp-input"
                    />
                    {(resLocale === "pt" ? resErrors.resTitlePt : resErrors.resTitleIt) ? (
                      <p role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {resLocale === "pt" ? resErrors.resTitlePt : resErrors.resTitleIt}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1 md:col-span-5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="res-slug-input" className="text-xs font-medium text-[var(--admin-text)]">
                        {t("adminStudio.slugLabel")}
                      </label>
                      <button
                        type="button"
                        title={t("adminStudio.generateSlugAutoCta")}
                        onClick={() => {
                          if (resLocale === "pt") {
                            clearResError("resSlugPt");
                            setResSlugPt(slugifyEditorialText(resTitlePt));
                          } else {
                            clearResError("resSlugIt");
                            setResSlugIt(slugifyEditorialText(resTitleIt));
                          }
                        }}
                        className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[6px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2 text-[11px] font-medium text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        <span>{t("adminStudio.generateSlugAutoCta")}</span>
                      </button>
                    </div>
                    <input
                      id="res-slug-input"
                      type="text"
                      aria-invalid={Boolean(resLocale === "pt" ? resErrors.resSlugPt : resErrors.resSlugIt)}
                      value={resLocale === "pt" ? resSlugPt : resSlugIt}
                      onChange={(e) => {
                        if (resLocale === "pt") {
                          clearResError("resSlugPt");
                          setResSlugPt(e.target.value);
                        } else {
                          clearResError("resSlugIt");
                          setResSlugIt(e.target.value);
                        }
                      }}
                      className="jp-input text-xs"
                    />
                    {(resLocale === "pt" ? resErrors.resSlugPt : resErrors.resSlugIt) ? (
                      <p role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {resLocale === "pt" ? resErrors.resSlugPt : resErrors.resSlugIt}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1 md:col-span-12">
                    <label htmlFor="res-summary-input" className="text-xs font-medium text-[var(--admin-text)]">
                      {t("adminStudio.excerptLabel")} ({resLocale.toUpperCase()})
                    </label>
                    <textarea
                      id="res-summary-input"
                      rows={2}
                      aria-invalid={Boolean(resLocale === "pt" ? resErrors.resSummaryPt : resErrors.resSummaryIt)}
                      value={resLocale === "pt" ? resSummaryPt : resSummaryIt}
                      onChange={(e) => {
                        if (resLocale === "pt") {
                          clearResError("resSummaryPt");
                          setResSummaryPt(e.target.value);
                        } else {
                          clearResError("resSummaryIt");
                          setResSummaryIt(e.target.value);
                        }
                      }}
                      className="jp-input"
                    />
                    {(resLocale === "pt" ? resErrors.resSummaryPt : resErrors.resSummaryIt) ? (
                      <p role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {resLocale === "pt" ? resErrors.resSummaryPt : resErrors.resSummaryIt}
                      </p>
                    ) : null}
                  </div>
                </div>
              </fieldset>

              {/* 03 · Classificação, Taxonomia e Publicação */}
              <fieldset className="space-y-4 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <legend className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                  {t("adminStudio.materials.sectionTaxonomy")}
                </legend>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <div className="space-y-4">
                    <CefrMultiSelect
                      value={resCefrLevels}
                      onChange={setResCefrLevels}
                      label={t("adminStudio.materials.cefrMultiLabel")}
                    />

                    <TaxonomyInlinePicker
                      disciplines={taxonomy.disciplines}
                      categories={taxonomy.categories}
                      tags={taxonomy.tags}
                      selectedDisciplineId={resDisciplineId}
                      selectedCategoryIds={resCategoryIds}
                      selectedTagIds={resTagIds}
                      onDisciplineChange={(id) => {
                        setResDisciplineId(id);
                        const disc = taxonomy.disciplines.find((d) => d.id === id);
                        if (disc?.legacyCode === "PORTUGUESE") setResDiscipline("PORTUGUESE");
                        else if (disc?.legacyCode === "ITALIAN") setResDiscipline("ITALIAN");
                      }}
                      onCategoryIdsChange={setResCategoryIds}
                      onTagIdsChange={setResTagIds}
                      onTagCreated={(tag) =>
                        setTaxonomy((prev) => ({
                          ...prev,
                          tags: prev.tags.some((tg) => tg.id === tag.id) ? prev.tags : [...prev.tags, tag],
                        }))
                      }
                      onCategoryCreated={(cat) =>
                        setTaxonomy((prev) => ({ ...prev, categories: [...prev.categories, cat] }))
                      }
                    />
                  </div>

                  <div className="space-y-4">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="res-status" className="text-xs font-medium text-[var(--admin-text)]">
                        {t("adminStudio.postStatusLabel")}
                      </label>
                      <select
                        id="res-status"
                        value={resStatus}
                        onChange={(e) => setResStatus(e.target.value as ContentStatus)}
                        className="jp-input"
                      >
                        <option value="PUBLISHED">{t("adminStudio.statusPublished")}</option>
                        <option value="DRAFT">{t("adminStudio.statusDraft")}</option>
                        <option value="ARCHIVED">{t("adminStudio.statusArchived")}</option>
                      </select>
                    </div>

                    <div className="space-y-3 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/50 p-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-medium text-[var(--admin-text)]">
                            {t("adminStudio.freeAreaToggleLabel")}
                          </p>
                          <p className="text-[11px] text-[var(--admin-text-muted)]">
                            {t("adminStudio.freeAreaToggleHint")}
                          </p>
                        </div>
                        <ModuleSwitch
                          checked={resIsFreeArea}
                          label={t("adminStudio.freeAreaToggleLabel")}
                          onChange={setResIsFreeArea}
                        />
                      </div>

                      {resIsFreeArea ? (
                        <div className="flex flex-col gap-1">
                          <label htmlFor="res-gate" className="text-xs font-medium text-[var(--admin-text)]">
                            Acesso
                          </label>
                          <select
                            id="res-gate"
                            value={resGate}
                            onChange={(e) => setResGate(e.target.value as AccessGate)}
                            className="jp-input text-xs"
                          >
                            <option value="PUBLIC">{t("adminStudio.accessGatePublic")}</option>
                            <option value="FREE_ACCOUNT">{t("adminStudio.accessGateAccount")}</option>
                          </select>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              </fieldset>
            </AdminInlineFormPanel>
          ) : null}

          {filteredMaterials.length === 0 ? (
            <EmptyStateCard
              icon={<FolderOpen className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.emptyFreeResources")}
              description={t("adminStudio.freeResourceTitle")}
              action={
                <AdminActionButton
                  icon={<Plus className="h-3.5 w-3.5" />}
                  label={t("adminStudio.toggleNewResourceCta")}
                  tooltip={t("adminStudio.toggleNewResourceCta")}
                  variant="primary"
                  onClick={openNewMaterialForm}
                />
              }
            />
          ) : (
            <>
              <div className="divide-y divide-[var(--admin-border)]">
                {pagedMaterials.map((item) => {
                  const viewHref =
                    item.resourceType === "EXTERNAL_LINK" && item.externalUrl
                      ? item.externalUrl
                      : item.resourceType === "AUDIO" && item.externalUrl
                        ? item.externalUrl
                        : item.r2ObjectKey
                          ? `/api/free-resources/${item.id}/download`
                          : item.mediaAssetId
                            ? `/api/media/${item.mediaAssetId}`
                            : item.videoExternalId
                              ? `https://www.youtube.com/watch?v=${encodeURIComponent(item.videoExternalId)}`
                              : item.isFreeArea
                                ? "/pt/gratis?tipo=MATERIAL"
                                : null;

                  return (
                    <article
                      key={item.id}
                      className={`flex flex-col justify-between gap-4 p-5 transition-colors md:flex-row md:items-center ${
                        editingMaterialId === item.id ? "bg-[var(--admin-accent-soft)]/35" : ""
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--admin-text-muted)]">
                          <span className="text-[var(--admin-positive)]">{item.disciplineName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{resourceTypeLabel(item.resourceType)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.levelLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {t("adminStudio.downloadsCount", { count: item.downloadCount })}
                          </span>
                          <span className="rounded border border-[var(--admin-border)] px-1.5 py-0.5 text-[10px]">
                            {item.hasPt ? "PT" : "—"} / {item.hasIt ? "IT" : "—"}
                          </span>
                          {item.isFreeArea ? (
                            <span className="rounded-full bg-[var(--admin-positive-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--admin-positive)]">
                              {t("adminStudio.freeAreaToggleLabel")}
                            </span>
                          ) : null}
                        </p>
                        <h3 className="text-base font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                          <AdminTitleEditButton
                            label={item.title}
                            editTooltipPrefix={t("adminStudio.editCta")}
                            disabled={Boolean(item.deletedAt) || !item.materialRecord}
                            onClick={() => {
                              if (item.materialRecord) openEditMaterialForm(item.materialRecord);
                            }}
                          />
                        </h3>
                        <p className="text-xs text-[var(--admin-text-muted)]">
                          {item.isFreeArea
                            ? item.accessGate === "PUBLIC"
                              ? t("adminStudio.accessGatePublic")
                              : t("adminStudio.accessGateAccount")
                            : t("adminStudio.statusPublished")}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] text-[var(--admin-text-muted)]">
                          <span className="font-medium">{t("adminStudio.materials.linkedInLabel")}</span>
                          {item.linkedReferences.length === 0 ? (
                            <span>{t("adminStudio.materials.linkedEmpty")}</span>
                          ) : (
                            item.linkedReferences.map((ref) => (
                              <span
                                key={ref.id}
                                className="rounded-full border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2.5 py-0.5 font-medium text-[var(--admin-text)]"
                              >
                                {t("adminStudio.materials.linkedCoursePrefix")} {ref.title}
                                {ref.moduleTitle ? ` · ${ref.moduleTitle}` : ""}
                              </span>
                            ))
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {item.deletedAt ? (
                          <AdminRestoreButton
                            itemLabel={item.title}
                            loading={deletingResourceId === item.id}
                            onRestore={() => void handleRestoreMaterial(item.id)}
                          />
                        ) : (
                          <>
                            {viewHref ? (
                              <AdminActionLink
                                href={viewHref}
                                external
                                icon={<ExternalLink className="h-3.5 w-3.5" />}
                                label={t("adminStudio.viewPublicCta")}
                                tooltip={`${t("adminStudio.viewPublicCta")}: ${item.title}`}
                              />
                            ) : null}
                            {item.materialRecord ? (
                              <AdminActionButton
                                icon={<Pencil className="h-3.5 w-3.5" />}
                                label={t("adminStudio.editCta")}
                                tooltip={`${t("adminStudio.editCta")}: ${item.title}`}
                                onClick={() => openEditMaterialForm(item.materialRecord!)}
                              />
                            ) : null}
                            <ConfirmInlineAction
                              triggerLabel={t("adminStudio.deleteCta")}
                              triggerSrSuffix={item.title}
                              confirmMessage={t("adminStudio.confirmDeleteTitle")}
                              confirmLabel={t("adminStudio.confirmDeleteCta")}
                              cancelLabel={t("adminStudio.cancelCta")}
                              loading={deletingResourceId === item.id}
                              onConfirm={() => handleDeleteResource(item.id)}
                            />
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              <AdminPagination
                totalItems={filteredMaterials.length}
                page={matPage}
                pageSize={matPageSize}
                onPageChange={setMatPage}
                onPageSizeChange={setMatPageSize}
              />
            </>
          )}
        </section>
      ) : null}

      {/* ABA: TAXONOMIA COMPARTILHADA */}
      {tab === "taxonomy" ? (
        <TaxonomyPanel
          disciplines={taxonomy.disciplines}
          categories={taxonomy.categories}
          tags={taxonomy.tags}
          onRefresh={refreshTaxonomy}
        />
      ) : null}

      {/* ABA: BIBLIOTECA DE MÍDIA */}
      {tab === "media" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={mediaSearch}
            onSearchChange={(val) => {
              setMediaSearch(val);
              setMediaPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredMedia.length}
            filters={
              <select
                aria-label="Tipo"
                title="Tipo"
                value={mediaKindFilter}
                onChange={(e) => {
                  setMediaKindFilter(e.target.value as "ALL" | "IMAGE" | "AUDIO_CLIP" | "VIDEO_CLIP");
                  setMediaPage(1);
                }}
                className="jp-input jp-toolbar-select"
              >
                <option value="ALL">{t("adminStudio.exercises.allTypes")}</option>
                <option value="IMAGE">{t("adminStudio.stockKindPhoto")}</option>
                <option value="AUDIO_CLIP">{t("adminStudio.materials.typeAudio")}</option>
                <option value="VIDEO_CLIP">{t("adminStudio.materials.typeVideo")}</option>
              </select>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashMedia}
                  loading={loadingTrashMedia}
                  onToggle={() => void handleToggleMediaTrash()}
                />
                {!showTrashMedia ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.addMediaCta")}
                    tooltip={t("adminStudio.addMediaCta")}
                    variant="primary"
                    onClick={() => setMediaModalMode("library")}
                  />
                ) : null}
              </div>
            }
          />

          {filteredMedia.length === 0 ? (
            <EmptyStateCard
              icon={<ImageIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.emptyMediaLibrary")}
              description={t("adminStudio.mediaProvidersSubtitle")}
              action={
                <AdminActionButton
                  icon={<Plus className="h-3.5 w-3.5" />}
                  label={t("adminStudio.addMediaCta")}
                  tooltip={t("adminStudio.addMediaCta")}
                  variant="primary"
                  onClick={() => setMediaModalMode("library")}
                />
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
                {pagedMedia.map((asset, idx) => (
                  <article
                    key={asset.id}
                    className={`flex flex-col justify-between gap-4 border-[var(--color-hairline)] p-5 ${
                      idx > 0 ? "border-t" : ""
                    } ${idx < 2 ? "md:border-t-0" : "md:border-t"} ${
                      idx % 2 === 1 ? "md:border-l" : "md:border-l-0"
                    } ${idx < 3 ? "lg:border-t-0" : "lg:border-t"} ${
                      idx % 3 === 0 ? "lg:border-l-0" : "lg:border-l"
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="aspect-[16/10] overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
                        {asset.kind === "AUDIO_CLIP" ? (
                          <div className="flex h-full flex-col items-center justify-center gap-2 p-3">
                            <Headphones className="h-5 w-5 text-[var(--admin-accent)]" aria-hidden="true" />
                            <audio src={asset.publicUrl} controls preload="metadata" className="w-full" />
                          </div>
                        ) : asset.kind === "VIDEO_CLIP" ? (
                          <video
                            src={asset.publicUrl}
                            controls
                            preload="metadata"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={asset.publicUrl}
                            alt={asset.altPt}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <p className="text-sm font-medium text-[var(--color-primary)]">
                        {asset.altPt}
                      </p>
                      <p className="text-xs text-[var(--admin-text-muted)] tabular-nums">
                        {mediaSourceLabel(asset.sourceProvider)} ·{" "}
                        {Math.max(1, Math.round(asset.fileSizeBytes / 1024))} KB
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-hairline)] pt-3">
                      {asset.deletedAt ? (
                        <AdminRestoreButton
                          itemLabel={asset.altPt}
                          loading={deletingAssetId === asset.id}
                          onRestore={() => void handleRestoreAsset(asset.id)}
                        />
                      ) : (
                        <>
                          <AdminActionButton
                            icon={<Copy className="h-3.5 w-3.5" />}
                            label={t("adminStudio.copyAddressCta")}
                            tooltip={`${t("adminStudio.copyAddressCta")}: ${asset.altPt}`}
                            className="flex-1"
                            onClick={() => void handleCopyMediaUrl(asset.publicUrl)}
                          />
                          <ConfirmInlineAction
                            triggerLabel={t("adminStudio.deleteCta")}
                            triggerSrSuffix={asset.altPt}
                            confirmMessage={t("adminStudio.confirmDeleteTitle")}
                            confirmLabel={t("adminStudio.confirmDeleteCta")}
                            cancelLabel={t("adminStudio.cancelCta")}
                            loading={deletingAssetId === asset.id}
                            onConfirm={() => handleDeleteAsset(asset.id)}
                          />
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </div>
              <AdminPagination
                totalItems={filteredMedia.length}
                page={mediaPage}
                pageSize={mediaPageSize}
                pageSizeOptions={[9, 18, 36]}
                onPageChange={setMediaPage}
                onPageSizeChange={setMediaPageSize}
              />
            </>
          )}
        </section>
      ) : null}

      {/* Modal de alterações não salvas ao trocar/fechar edição de Material */}
      <dialog
        ref={unsavedDialogRef}
        aria-labelledby="unsaved-material-title"
        onCancel={(e) => {
          e.preventDefault();
          setPendingMaterialAction(null);
        }}
        className="jp-dialog"
      >
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--admin-alert)]" aria-hidden="true" />
            <div className="space-y-1">
              <h2
                id="unsaved-material-title"
                className="text-base font-semibold tracking-[-0.015em] text-[var(--admin-text)]"
              >
                {t("adminStudio.materials.unsavedTitle")}
              </h2>
              <p className="text-xs leading-relaxed text-[var(--admin-text-muted)]">
                {t("adminStudio.materials.unsavedBody")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--admin-border)] pt-4">
            <AdminActionButton
              icon={<X className="h-3.5 w-3.5" />}
              label={t("adminStudio.materials.keepEditingCta")}
              tooltip={t("adminStudio.materials.keepEditingCta")}
              variant="outline"
              disabled={savingResource}
              onClick={() => setPendingMaterialAction(null)}
            />
            <AdminActionButton
              icon={<Trash2 className="h-3.5 w-3.5" />}
              label={t("adminStudio.materials.discardAndContinueCta")}
              tooltip={t("adminStudio.materials.discardAndContinueCta")}
              variant="danger"
              disabled={savingResource}
              onClick={() => {
                const action = pendingMaterialAction;
                setPendingMaterialAction(null);
                if (action) executePendingMaterialAction(action);
              }}
            />
            <AdminActionButton
              icon={<Save className="h-3.5 w-3.5" />}
              label={savingResource ? t("adminStudio.savingCta") : t("adminStudio.materials.saveAndContinueCta")}
              tooltip={t("adminStudio.materials.saveAndContinueCta")}
              variant="primary"
              disabled={savingResource}
              onClick={() => {
                const action = pendingMaterialAction;
                void (async () => {
                  const saved = await persistMaterial(action?.type === "close");
                  setPendingMaterialAction(null);
                  if (saved && action && action.type !== "close") {
                    executePendingMaterialAction(action);
                  }
                })();
              }}
            />
          </div>
        </div>
      </dialog>

      {/* Único modal fora de qualquer <form> para evitar erro de hidratação */}
      <MediaLibraryModal
        open={mediaModalMode !== null}
        onClose={() => {
          setMediaModalMode(null);
          editorInsertRef.current = null;
        }}
        onSelectAsset={(asset) => {
          if (!asset.id.startsWith("local-")) {
            setMedia((prev) => (prev.some((a) => a.id === asset.id) ? prev : [asset, ...prev]));
          }
          if (mediaModalMode === "cover") {
            setDraft((prev) => (prev ? { ...prev, postCover: asset.publicUrl } : prev));
          } else if (mediaModalMode === "materialCover") {
            setResCoverImagePath(asset.publicUrl);
          } else if (mediaModalMode === "materialMedia") {
            setResMediaAssetId(asset.id);
          } else if (mediaModalMode === "editor") {
            editorInsertRef.current?.(asset);
          }
        }}
      />
    </div>
  );
}
