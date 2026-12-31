"use client";

import Highlight from "@tiptap/extension-highlight";
import { Table } from "@tiptap/extension-table";
import { TableCell } from "@tiptap/extension-table/cell";
import { TableHeader } from "@tiptap/extension-table/header";
import { TableRow } from "@tiptap/extension-table/row";
import TextAlign from "@tiptap/extension-text-align";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Columns2,
  Heading2,
  Heading3,
  Heading4,
  Highlighter,
  ImagePlus,
  Italic,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Rows2,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Unlink,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { MediaAssetRecord } from "@/domain/admin/types";
import {
  computeEditorialMetrics,
  isSafeRichLinkHref,
  resolveRichTextDoc,
  richTextDocToLegacyBlocks,
  type EditorialMetrics,
  type RichTextDoc,
} from "@/domain/content/rich-doc";
import type { EditorialBlock } from "@/domain/content/types";

export interface EditorialTiptapEditorProps {
  readonly initialBlocks?: readonly EditorialBlock[];
  readonly initialRichDoc?: Readonly<Record<string, unknown>> | null;
  readonly onChange: (blocks: readonly EditorialBlock[], richDoc?: RichTextDoc, metrics?: EditorialMetrics) => void;
  readonly onRequestMedia?: (onPick: (asset: MediaAssetRecord) => void) => void;
  readonly showFooterMetrics?: boolean;
  readonly minHeightClass?: string;
  readonly invalid?: boolean;
}

/**
 * Editor visual completo do Estúdio (Tiptap v3 + Zod AST allowlist):
 * - Títulos H2/H3/H4, Negrito, Itálico, Sublinhado, Tachado, Marca-texto, Código/IPA;
 * - Links seguros (`https://`, `/`, `mailto:`) com entrada inline;
 * - Alinhamento (Esquerda, Centro, Direita, Justificado);
 * - Listas com marcadores e numeradas, Citação, Dica gramatical, Separador;
 * - Tabelas dinâmicas (+linha, +coluna, remover linha/coluna/tabela);
 * - Inserção de Imagem, Áudio e Vídeo próprio/royalty-free;
 * - Rodapé fixo com contagem em tempo real de palavras, caracteres e tempo de leitura.
 */
export function EditorialTiptapEditor({
  initialBlocks = [],
  initialRichDoc = null,
  onChange,
  onRequestMedia,
  showFooterMetrics = true,
  minHeightClass = "min-h-[420px]",
  invalid = false,
}: EditorialTiptapEditorProps) {
  const t = useTranslations("adminStudio");
  const initialDoc = resolveRichTextDoc(initialRichDoc, initialBlocks);
  const [metrics, setMetrics] = useState<EditorialMetrics>(() => computeEditorialMetrics(initialDoc));
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: {
          openOnClick: false,
          autolink: true,
          validate: (href) => isSafeRichLinkHref(href),
          HTMLAttributes: {
            rel: "noopener noreferrer",
            target: "_blank",
          },
        },
      }),
      Highlight.configure({ multicolor: false }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: initialDoc as never,
    editorProps: {
      attributes: {
        "aria-label": t("editorLabel"),
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      const json = currentEditor.getJSON() as unknown as RichTextDoc;
      const nextMetrics = computeEditorialMetrics(json);
      setMetrics(nextMetrics);
      onChange(richTextDocToLegacyBlocks(json), json, nextMetrics);
    },
  });

  function insertMediaAsset(asset: MediaAssetRecord) {
    if (!editor) return;
    const mediaTag =
      asset.kind === "AUDIO_CLIP"
        ? "AUDIO_CLIP"
        : asset.kind === "VIDEO_CLIP"
          ? "VIDEO_CLIP"
          : "IMAGE";
    const safeAlt = asset.altPt.replace(/[|\]]/gu, " ");
    const credit = asset.authorName ? `|Crédito: ${asset.authorName}` : "";
    const marker = `[MIDIA:${mediaTag}:${asset.publicUrl}|${safeAlt}${credit}]`;
    editor.chain().focus().insertContent(`<p>${marker}</p>`).run();
  }

  function applyLink() {
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
      setLinkOpen(false);
      setLinkError(null);
      return;
    }
    if (!isSafeRichLinkHref(trimmed)) {
      setLinkError(t("editorLinkInvalid"));
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
    setLinkOpen(false);
    setLinkUrl("");
    setLinkError(null);
  }

  const isInTable = editor?.isActive("table") ?? false;

  const btnCls = (active: boolean) =>
    `inline-flex h-8 min-w-[32px] cursor-pointer items-center justify-center gap-1 rounded-control border px-2 text-meta font-medium transition-colors ${
      active
        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
        : "border-transparent bg-transparent text-[var(--admin-text)] hover:border-[var(--admin-border-strong)] hover:bg-[var(--admin-surface)]"
    }`;

  const divider = <span className="mx-0.5 h-5 w-px bg-[var(--admin-border)]" aria-hidden="true" />;

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-card border bg-[var(--admin-surface)] transition-colors ${
        invalid
          ? "border-[var(--admin-alert)] ring-2 ring-[var(--admin-alert)]/20"
          : "border-[var(--admin-border-strong)] focus-within:border-[var(--admin-accent)] focus-within:ring-2 focus-within:ring-[var(--admin-accent)]/20"
      }`}
    >
      {/* Toolbar completa e enxuta */}
      <div
        role="toolbar"
        aria-label={t("editorLabel")}
        className="flex flex-wrap items-center gap-0.5 border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2 py-1.5"
      >
        {/* Títulos */}
        <button
          type="button"
          title={t("editorH2")}
          aria-label={t("editorH2")}
          aria-pressed={editor?.isActive("heading", { level: 2 }) ?? false}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
          className={btnCls(editor?.isActive("heading", { level: 2 }) ?? false)}
        >
          <Heading2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorH3")}
          aria-label={t("editorH3")}
          aria-pressed={editor?.isActive("heading", { level: 3 }) ?? false}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
          className={btnCls(editor?.isActive("heading", { level: 3 }) ?? false)}
        >
          <Heading3 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorH4")}
          aria-label={t("editorH4")}
          aria-pressed={editor?.isActive("heading", { level: 4 }) ?? false}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 4 }).run()}
          className={btnCls(editor?.isActive("heading", { level: 4 }) ?? false)}
        >
          <Heading4 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>

        {divider}

        {/* Formatação inline */}
        <button
          type="button"
          title={t("editorBold")}
          aria-label={t("editorBold")}
          aria-pressed={editor?.isActive("bold") ?? false}
          onClick={() => editor?.chain().focus().toggleBold().run()}
          className={btnCls(editor?.isActive("bold") ?? false)}
        >
          <Bold className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorItalic")}
          aria-label={t("editorItalic")}
          aria-pressed={editor?.isActive("italic") ?? false}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          className={btnCls(editor?.isActive("italic") ?? false)}
        >
          <Italic className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorUnderline")}
          aria-label={t("editorUnderline")}
          aria-pressed={editor?.isActive("underline") ?? false}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
          className={btnCls(editor?.isActive("underline") ?? false)}
        >
          <Underline className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorStrike")}
          aria-label={t("editorStrike")}
          aria-pressed={editor?.isActive("strike") ?? false}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
          className={btnCls(editor?.isActive("strike") ?? false)}
        >
          <Strikethrough className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorHighlight")}
          aria-label={t("editorHighlight")}
          aria-pressed={editor?.isActive("highlight") ?? false}
          onClick={() => editor?.chain().focus().toggleHighlight().run()}
          className={btnCls(editor?.isActive("highlight") ?? false)}
        >
          <Highlighter className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorCode")}
          aria-label={t("editorCode")}
          aria-pressed={editor?.isActive("code") ?? false}
          onClick={() => editor?.chain().focus().toggleCode().run()}
          className={btnCls(editor?.isActive("code") ?? false)}
        >
          <Code className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>

        {divider}

        {/* Links */}
        <button
          type="button"
          title={t("editorLink")}
          aria-label={t("editorLink")}
          aria-pressed={editor?.isActive("link") ?? false}
          onClick={() => {
            const currentHref = String(editor?.getAttributes("link").href ?? "");
            setLinkUrl(currentHref);
            setLinkError(null);
            setLinkOpen((prev) => !prev);
          }}
          className={btnCls(editor?.isActive("link") ?? false)}
        >
          <Link2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        {editor?.isActive("link") ? (
          <button
            type="button"
            title={t("editorUnlink")}
            aria-label={t("editorUnlink")}
            onClick={() => editor.chain().focus().unsetLink().run()}
            className={btnCls(false)}
          >
            <Unlink className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
          </button>
        ) : null}

        {divider}

        {/* Alinhamento */}
        <button
          type="button"
          title={t("editorAlignLeft")}
          aria-label={t("editorAlignLeft")}
          aria-pressed={editor?.isActive({ textAlign: "left" }) ?? false}
          onClick={() => editor?.chain().focus().setTextAlign("left").run()}
          className={btnCls(editor?.isActive({ textAlign: "left" }) ?? false)}
        >
          <AlignLeft className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorAlignCenter")}
          aria-label={t("editorAlignCenter")}
          aria-pressed={editor?.isActive({ textAlign: "center" }) ?? false}
          onClick={() => editor?.chain().focus().setTextAlign("center").run()}
          className={btnCls(editor?.isActive({ textAlign: "center" }) ?? false)}
        >
          <AlignCenter className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorAlignRight")}
          aria-label={t("editorAlignRight")}
          aria-pressed={editor?.isActive({ textAlign: "right" }) ?? false}
          onClick={() => editor?.chain().focus().setTextAlign("right").run()}
          className={btnCls(editor?.isActive({ textAlign: "right" }) ?? false)}
        >
          <AlignRight className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorAlignJustify")}
          aria-label={t("editorAlignJustify")}
          aria-pressed={editor?.isActive({ textAlign: "justify" }) ?? false}
          onClick={() => editor?.chain().focus().setTextAlign("justify").run()}
          className={btnCls(editor?.isActive({ textAlign: "justify" }) ?? false)}
        >
          <AlignJustify className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>

        {divider}

        {/* Listas e blocos */}
        <button
          type="button"
          title={t("editorBulletList")}
          aria-label={t("editorBulletList")}
          aria-pressed={editor?.isActive("bulletList") ?? false}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
          className={btnCls(editor?.isActive("bulletList") ?? false)}
        >
          <List className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorOrderedList")}
          aria-label={t("editorOrderedList")}
          aria-pressed={editor?.isActive("orderedList") ?? false}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          className={btnCls(editor?.isActive("orderedList") ?? false)}
        >
          <ListOrdered className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorQuote")}
          aria-label={t("editorQuote")}
          aria-pressed={editor?.isActive("blockquote") ?? false}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
          className={btnCls(editor?.isActive("blockquote") ?? false)}
        >
          <Quote className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorDivider")}
          aria-label={t("editorDivider")}
          onClick={() => editor?.chain().focus().setHorizontalRule().run()}
          className={btnCls(false)}
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t("editorTip")}
          onClick={() =>
            editor
              ?.chain()
              .focus()
              .insertContent(
                "<blockquote><p>[Dica] Nota gramatical: escreva sua observação aqui.</p></blockquote>",
              )
              .run()
          }
          className={btnCls(false)}
        >
          <Lightbulb className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
          <span className="hidden sm:inline">{t("editorTipShort")}</span>
        </button>

        {divider}

        {/* Tabela */}
        <button
          type="button"
          title={t("editorTable")}
          aria-label={t("editorTable")}
          onClick={() =>
            editor
              ?.chain()
              .focus()
              .insertTable({ rows: 3, cols: 2, withHeaderRow: true })
              .run()
          }
          className={btnCls(isInTable)}
        >
          <Table2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
          <span className="hidden xl:inline">{t("editorTableShort")}</span>
        </button>
        {isInTable ? (
          <>
            <button
              type="button"
              title={t("editorAddRow")}
              onClick={() => editor?.chain().focus().addRowAfter().run()}
              className={btnCls(false)}
            >
              <Rows2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              <span className="text-meta">+</span>
            </button>
            <button
              type="button"
              title={t("editorAddCol")}
              onClick={() => editor?.chain().focus().addColumnAfter().run()}
              className={btnCls(false)}
            >
              <Columns2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              <span className="text-meta">+</span>
            </button>
            <button
              type="button"
              title={t("editorDeleteTable")}
              onClick={() => editor?.chain().focus().deleteTable().run()}
              className="inline-flex h-8 cursor-pointer items-center justify-center rounded-control px-2 text-meta text-[var(--admin-alert)] hover:bg-[var(--admin-alert-soft)]"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
            </button>
          </>
        ) : null}

        {onRequestMedia ? (
          <button
            type="button"
            onClick={() => onRequestMedia(insertMediaAsset)}
            className="ms-1 inline-flex h-8 cursor-pointer items-center gap-1 rounded-control border border-[var(--admin-positive)]/35 bg-[var(--admin-positive-soft)] px-2.5 text-meta font-semibold text-[var(--admin-positive)] hover:opacity-90"
          >
            <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
            <span>{t("editorMedia")}</span>
          </button>
        ) : null}

        <div className="ms-auto flex items-center gap-0.5">
          <button
            type="button"
            title={t("editorUndo")}
            aria-label={t("editorUndo")}
            onClick={() => editor?.chain().focus().undo().run()}
            className={btnCls(false)}
          >
            <Undo2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
          </button>
          <button
            type="button"
            title={t("editorRedo")}
            aria-label={t("editorRedo")}
            onClick={() => editor?.chain().focus().redo().run()}
            className={btnCls(false)}
          >
            <Redo2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Entrada inline de link seguro */}
      {linkOpen ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] bg-[var(--admin-accent-soft)]/50 px-3 py-2">
          <input
            type="url"
            placeholder="https://..."
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              }
              if (e.key === "Escape") {
                setLinkOpen(false);
                setLinkError(null);
              }
            }}
            className="jp-input max-w-[320px] py-1.5 text-meta"
          />
          <button
            type="button"
            onClick={applyLink}
            className="inline-flex h-8 cursor-pointer items-center rounded-control bg-[var(--admin-accent)] px-3 text-meta font-medium text-[var(--admin-on-accent)]"
          >
            {t("editorLinkApply")}
          </button>
          <button
            type="button"
            onClick={() => {
              setLinkOpen(false);
              setLinkError(null);
            }}
            className="inline-flex h-8 cursor-pointer items-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-medium text-[var(--admin-text)]"
          >
            {t("cancelCta")}
          </button>
          {linkError ? (
            <span className="text-meta font-medium text-[var(--admin-alert)]">{linkError}</span>
          ) : null}
        </div>
      ) : null}

      {/* Área de escrita ampla */}
      <div
        className={`jp-tiptap-editor flex flex-1 flex-col overflow-y-auto ${minHeightClass}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) editor?.commands.focus("end");
        }}
      >
        <EditorContent editor={editor} />
      </div>

      {/* Rodapé fixo de métricas em tempo real */}
      {showFooterMetrics ? (
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-4 py-2 text-meta text-[var(--admin-text-muted)] tabular-nums">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              <strong className="font-semibold text-[var(--admin-text)]">{metrics.words}</strong>{" "}
              {t("editorMetricsWords")}
            </span>
            <span>
              <strong className="font-semibold text-[var(--admin-text)]">{metrics.characters}</strong>{" "}
              {t("editorMetricsChars")}
            </span>
          </div>
          <span>
            {t("editorMetricsReading", { minutes: metrics.readingMinutes })}
          </span>
        </footer>
      ) : null}
    </div>
  );
}
