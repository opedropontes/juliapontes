import { z } from "zod";
import {
  editorialBlocksToTiptapDoc,
  tiptapDocToEditorialBlocks,
  type TiptapDocument,
} from "@/domain/content/tiptap-converter";
import type { EditorialBlock } from "@/domain/content/types";

/**
 * Schema seguro de URLs permitidas em links no editor rico (bloqueia `javascript:`, `data:`, `vbscript:`).
 */
export function isSafeRichLinkHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  if (trimmed.startsWith("#")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:";
  } catch {
    return false;
  }
}

const textAlignSchema = z.enum(["left", "center", "right", "justify"]).nullable().optional();

const richMarkSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bold") }).strict(),
  z.object({ type: z.literal("italic") }).strict(),
  z.object({ type: z.literal("underline") }).strict(),
  z.object({ type: z.literal("strike") }).strict(),
  z.object({ type: z.literal("code") }).strict(),
  z
    .object({
      type: z.literal("highlight"),
      attrs: z
        .object({
          color: z.string().regex(/^#[0-9a-fA-F]{3,8}$/u).optional(),
        })
        .strict()
        .optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("link"),
      attrs: z
        .object({
          href: z.string().trim().min(1).max(600).refine(isSafeRichLinkHref, {
            message: "URL de link não permitida.",
          }),
          target: z.enum(["_blank", "_self"]).nullable().optional(),
          rel: z.string().max(100).nullable().optional(),
          class: z.string().max(100).nullable().optional(),
        })
        .strict(),
    })
    .strict(),
]);

export type RichTextMark = z.infer<typeof richMarkSchema>;

export interface RichTextNode {
  readonly type: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly text?: string;
  readonly marks?: readonly RichTextMark[];
  readonly content?: readonly RichTextNode[];
}

export interface RichTextDoc {
  readonly type: "doc";
  readonly content: readonly RichTextNode[];
}

const ALLOWED_NODE_TYPES = new Set([
  "doc",
  "paragraph",
  "heading",
  "text",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "horizontalRule",
  "hardBreak",
  "codeBlock",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
]);

function validateTableSpanAttrs(attrs: Record<string, unknown> | undefined) {
  if (!attrs) return undefined;
  const out: Record<string, unknown> = {};
  if (typeof attrs.colspan === "number" && attrs.colspan >= 1 && attrs.colspan <= 20) {
    out.colspan = Math.trunc(attrs.colspan);
  }
  if (typeof attrs.rowspan === "number" && attrs.rowspan >= 1 && attrs.rowspan <= 20) {
    out.rowspan = Math.trunc(attrs.rowspan);
  }
  if (Array.isArray(attrs.colwidth) && attrs.colwidth.every((n) => typeof n === "number" && n > 0 && n <= 2000)) {
    out.colwidth = attrs.colwidth;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

const richTextNodeSchema: z.ZodType<RichTextNode> = z.lazy(() =>
  z
    .object({
      type: z.string().refine((t) => ALLOWED_NODE_TYPES.has(t), {
        message: "Tipo de bloco não permitido.",
      }),
      attrs: z.record(z.string(), z.unknown()).optional(),
      text: z.string().max(12_000).optional(),
      marks: z.array(richMarkSchema).max(8).optional(),
      content: z.array(richTextNodeSchema).max(400).optional(),
    })
    .superRefine((node, ctx) => {
      if (node.type === "heading") {
        const level = Number(node.attrs?.level ?? 2);
        if (![1, 2, 3, 4].includes(level)) {
          ctx.addIssue({ code: "custom", message: "Nível de título inválido." });
        }
      }
      if (node.attrs && "textAlign" in node.attrs) {
        const alignRes = textAlignSchema.safeParse(node.attrs.textAlign);
        if (!alignRes.success) {
          ctx.addIssue({ code: "custom", message: "Alinhamento de texto inválido." });
        }
      }
      if (node.type === "doc") {
        ctx.addIssue({ code: "custom", message: "Nó doc aninhado não permitido." });
      }
    })
    .transform((node): RichTextNode => {
      let safeAttrs: Record<string, unknown> | undefined;
      if (node.type === "heading") {
        const rawLevel = Number(node.attrs?.level ?? 2);
        const level = rawLevel === 1 || rawLevel === 3 || rawLevel === 4 ? rawLevel : 2;
        safeAttrs = { level };
        const align = textAlignSchema.safeParse(node.attrs?.textAlign);
        if (align.success && align.data) safeAttrs.textAlign = align.data;
      } else if (node.type === "paragraph") {
        const align = textAlignSchema.safeParse(node.attrs?.textAlign);
        if (align.success && align.data) safeAttrs = { textAlign: align.data };
      } else if (node.type === "orderedList") {
        const start = Number(node.attrs?.start ?? 1);
        if (Number.isInteger(start) && start >= 1 && start <= 999) {
          safeAttrs = { start };
        }
      } else if (node.type === "codeBlock") {
        const lang = node.attrs?.language;
        if (typeof lang === "string" && /^[a-z0-9_-]{1,24}$/iu.test(lang)) {
          safeAttrs = { language: lang };
        }
      } else if (node.type === "tableHeader" || node.type === "tableCell") {
        safeAttrs = validateTableSpanAttrs(node.attrs);
      }

      const result: {
        type: string;
        attrs?: Readonly<Record<string, unknown>>;
        text?: string;
        marks?: readonly RichTextMark[];
        content?: readonly RichTextNode[];
      } = { type: node.type };

      if (safeAttrs) result.attrs = safeAttrs;
      if (typeof node.text === "string") result.text = node.text;
      if (node.marks && node.marks.length > 0) result.marks = node.marks;
      if (node.content && node.content.length > 0) result.content = node.content;
      return result;
    }),
);

/**
 * Schema Zod com allowlist estrita para persistência segura da AST JSON do Tiptap (zero HTML cru).
 */
export const richTextDocSchema = z
  .object({
    type: z.literal("doc"),
    content: z.array(richTextNodeSchema).max(500),
  })
  .strict()
  .transform((doc): RichTextDoc => ({
    type: "doc",
    content: doc.content.length > 0 ? doc.content : [{ type: "paragraph" }],
  }));

export interface EditorialMetrics {
  readonly words: number;
  readonly characters: number;
  readonly charactersNoSpaces: number;
  readonly readingMinutes: number;
}

/**
 * Extrai texto plano de um documento AST rico (ignorando marcadores de mídia).
 */
export function richTextDocToPlainText(doc: RichTextDoc): string {
  const parts: string[] = [];

  const visit = (node: RichTextNode) => {
    if (node.type === "text" && typeof node.text === "string") {
      if (!/^\[MIDIA:(IMAGE|VIDEO_CLIP|AUDIO_CLIP):[^\]]+\]$/u.test(node.text.trim())) {
        parts.push(node.text);
      }
      return;
    }
    if (node.type === "hardBreak") {
      parts.push(" ");
      return;
    }
    if (node.content) {
      for (const child of node.content) {
        visit(child);
      }
    }
    if (
      node.type === "paragraph" ||
      node.type === "heading" ||
      node.type === "listItem" ||
      node.type === "blockquote" ||
      node.type === "tableCell" ||
      node.type === "tableHeader" ||
      node.type === "codeBlock"
    ) {
      parts.push("\n");
    }
  };

  for (const child of doc.content) {
    visit(child);
  }
  return parts.join("").replace(/\n{3,}/gu, "\n\n").trim();
}

/**
 * Calcula palavras, caracteres e tempo estimado de leitura (200 palavras/min) em TS puro.
 */
export function computeEditorialMetrics(doc: RichTextDoc): EditorialMetrics {
  const plain = richTextDocToPlainText(doc);
  const normalized = plain.replace(/\s+/gu, " ").trim();
  const words = normalized ? normalized.split(" ").length : 0;
  const characters = plain.length;
  const charactersNoSpaces = plain.replace(/\s+/gu, "").length;
  const readingMinutes = Math.max(1, Math.ceil(words / 200));

  return {
    words,
    characters,
    charactersNoSpaces,
    readingMinutes,
  };
}

/**
 * Serializa AST rico em texto com seções `##` para indexação no Tutor de Idiomas.
 */
export function richTextDocToRagMarkdown(title: string, doc: RichTextDoc): string {
  const lines: string[] = [`## ${title}`];
  for (const node of doc.content) {
    if (node.type === "heading") {
      const text = richTextDocToPlainText({ type: "doc", content: [node] });
      if (text) lines.push(`\n## ${text}`);
      continue;
    }
    if (node.type === "table") {
      for (const row of node.content ?? []) {
        const cells = (row.content ?? []).map((cell) =>
          richTextDocToPlainText({ type: "doc", content: [cell] }).replace(/\n/gu, " ").trim(),
        );
        if (cells.some(Boolean)) lines.push(cells.join(" | "));
      }
      continue;
    }
    const text = richTextDocToPlainText({ type: "doc", content: [node] });
    if (text) lines.push(text);
  }
  return lines.join("\n").trim();
}

/**
 * Garante um `RichTextDoc` válido a partir de `richContentJson` ou blocos legados `EditorialBlock[]`.
 */
export function resolveRichTextDoc(
  richJson: unknown,
  fallbackBlocks: readonly EditorialBlock[] = [],
): RichTextDoc {
  if (richJson && typeof richJson === "object") {
    const parsed = richTextDocSchema.safeParse(richJson);
    if (parsed.success) return parsed.data;
  }
  return editorialBlocksToTiptapDoc(fallbackBlocks) as unknown as RichTextDoc;
}

/**
 * Deriva blocos estruturados legados a partir de um `RichTextDoc` para manter retrocompatibilidade
 * com consumidores antigos enquanto a renderização usa `richContentJson`.
 */
export function richTextDocToLegacyBlocks(doc: RichTextDoc): readonly EditorialBlock[] {
  const converted = tiptapDocToEditorialBlocks(doc as unknown as TiptapDocument);
  if (converted.length > 0) return converted;
  return [{ type: "paragraph", text: "Conteúdo editorial." }];
}
