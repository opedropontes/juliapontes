import type { AdminBlogPostRecord } from "@/domain/admin/types";
import type {
  AccessGate,
  ContentDiscipline,
  ContentStatus,
  EditorialBlock,
  FreeResourceType,
} from "@/domain/content/types";
import type { RichTextDoc } from "@/domain/content/rich-doc";
import type { CefrLevel, SupportMaterialRecord } from "@/domain/taxonomy/types";

export const EMPTY_BLOCK: readonly EditorialBlock[] = [
  { type: "paragraph", text: "Escreva seu conteúdo editorial aqui." },
];

export const BLOG_DRAFT_STORAGE_KEY = "jp_admin_blog_draft_v2";
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
export const CEFR_ORDER: readonly CefrLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

export function formatCefrLevelsLabel(levels: readonly CefrLevel[]): string {
  const sorted = CEFR_ORDER.filter((l) => levels.includes(l));
  if (sorted.length === 0) return "A1";
  if (sorted.length === 1) return sorted[0]!;
  const indices = sorted.map((l) => CEFR_ORDER.indexOf(l));
  const isContiguous = indices.every((idx, i) => i === 0 || idx === indices[i - 1]! + 1);
  return isContiguous ? `${sorted[0]}–${sorted[sorted.length - 1]}` : sorted.join(", ");
}

export function parseCefrLevelsFromRecord(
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

export type BlogPostFieldKey =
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

export type SupportMaterialFieldKey =
  | "resTitlePt"
  | "resSlugPt"
  | "resSummaryPt"
  | "resTitleIt"
  | "resSlugIt"
  | "resSummaryIt"
  | "resVideoUrl"
  | "resExternalUrl";

export type MaterialUiType = "PDF_GUIDE" | "VIDEO_LESSON" | "AUDIO" | "EXTERNAL_LINK";

export type PendingMaterialAction =
  | { readonly type: "new" }
  | { readonly type: "edit"; readonly material: SupportMaterialRecord }
  | { readonly type: "close" };

export function normalizeMaterialUiType(type: FreeResourceType): MaterialUiType {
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

export function extractPlainTextFromDraft(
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

export function buildExcerptSuggestion(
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

export interface BlogEditorDraft {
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

export type StatusFilter = "ALL" | ContentStatus;

export function emptyDraft(defaultDisciplineId: string | null = null): BlogEditorDraft {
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

export function postToDraft(post: AdminBlogPostRecord): BlogEditorDraft {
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

