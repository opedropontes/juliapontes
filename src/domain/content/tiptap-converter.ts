import type { EditorialBlock } from "@/domain/content/types";

export interface TiptapJsonNode {
  readonly type: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly content?: readonly TiptapJsonNode[];
  readonly marks?: readonly { readonly type: string; readonly attrs?: Readonly<Record<string, unknown>> }[];
  readonly text?: string;
}

export interface TiptapDocument {
  readonly type: "doc";
  readonly content: readonly TiptapJsonNode[];
}

function extractNodeText(node: TiptapJsonNode | undefined): string {
  if (!node) return "";
  if (typeof node.text === "string") return node.text;
  if (!Array.isArray(node.content)) return "";
  return node.content.map((child) => extractNodeText(child)).join("").trim();
}

function makeTextParagraph(text: string): TiptapJsonNode {
  const clean = text.trim();
  return clean
    ? { type: "paragraph", content: [{ type: "text", text: clean }] }
    : { type: "paragraph" };
}

/**
 * Converte blocos editoriais estruturados (`EditorialBlock[]`) para o formato JSON do editor Tiptap,
 * preservando títulos, citações, tabelas de conjugação/comparação, dicas e mídia própria.
 */
export function editorialBlocksToTiptapDoc(blocks: readonly EditorialBlock[]): TiptapDocument {
  const nodes: TiptapJsonNode[] = [];

  for (const block of blocks) {
    if (block.type === "heading") {
      nodes.push({
        type: "heading",
        attrs: { level: block.level },
        content: [{ type: "text", text: block.text }],
      });
      continue;
    }

    if (block.type === "quote") {
      const inner: TiptapJsonNode[] = [makeTextParagraph(block.text)];
      if (block.attribution?.trim()) {
        inner.push(makeTextParagraph(`— ${block.attribution.trim()}`));
      }
      nodes.push({ type: "blockquote", content: inner });
      continue;
    }

    if (block.type === "callout") {
      const prefix = block.tone === "culture" ? "[Cultura]" : "[Dica]";
      nodes.push({
        type: "blockquote",
        content: [makeTextParagraph(`${prefix} ${block.title}: ${block.text}`)],
      });
      continue;
    }

    if (block.type === "comparisonTable") {
      const headerRow: TiptapJsonNode = {
        type: "tableRow",
        content: [
          { type: "tableHeader", content: [makeTextParagraph(block.leftHeader)] },
          { type: "tableHeader", content: [makeTextParagraph(block.rightHeader)] },
        ],
      };
      const bodyRows: TiptapJsonNode[] = block.rows.map((row) => ({
        type: "tableRow",
        content: [
          { type: "tableCell", content: [makeTextParagraph(row.left)] },
          {
            type: "tableCell",
            content: [
              makeTextParagraph(row.note ? `${row.right} (${row.note})` : row.right),
            ],
          },
        ],
      }));
      nodes.push({
        type: "table",
        content: [headerRow, ...bodyRows],
      });
      continue;
    }

    if (block.type === "media") {
      const marker = `[MIDIA:${block.kind}:${block.src}|${block.alt.replace(/[|\]]/gu, " ")}${block.caption ? `|${block.caption.replace(/[|\]]/gu, " ")}` : ""}]`;
      nodes.push(makeTextParagraph(marker));
      continue;
    }

    nodes.push(makeTextParagraph(block.text));
    if (block.marginalNote?.text?.trim()) {
      nodes.push(
        makeTextParagraph(`[Nota · ${block.marginalNote.label}] ${block.marginalNote.text}`),
      );
    }
  }

  return {
    type: "doc",
    content: nodes.length > 0 ? nodes : [{ type: "paragraph" }],
  };
}

/**
 * Converte um documento JSON do Tiptap de volta para `EditorialBlock[]` seguros (zero HTML cru).
 */
export function tiptapDocToEditorialBlocks(doc: TiptapDocument): readonly EditorialBlock[] {
  const blocks: EditorialBlock[] = [];
  const children = Array.isArray(doc?.content) ? doc.content : [];

  for (const node of children) {
    if (node.type === "heading") {
      const text = extractNodeText(node);
      if (!text) continue;
      const rawLevel = Number(node.attrs?.level ?? 2);
      blocks.push({
        type: "heading",
        level: rawLevel === 3 ? 3 : 2,
        text,
      });
      continue;
    }

    if (node.type === "blockquote") {
      const lines = (node.content ?? [])
        .map((c: TiptapJsonNode) => extractNodeText(c))
        .filter((line: string) => line.length > 0);
      if (lines.length === 0) continue;

      const joined = lines.join(" ");
      const calloutMatch = /^\[(Dica|Cultura)\]\s*([^:]{1,80}):\s*(.+)$/u.exec(joined);
      if (calloutMatch) {
        blocks.push({
          type: "callout",
          tone: calloutMatch[1] === "Cultura" ? "culture" : "grammar",
          title: calloutMatch[2]!.trim(),
          text: calloutMatch[3]!.trim(),
        });
        continue;
      }

      const lastLine = lines[lines.length - 1] ?? "";
      if (lines.length > 1 && lastLine.startsWith("— ")) {
        blocks.push({
          type: "quote",
          text: lines.slice(0, -1).join(" "),
          attribution: lastLine.slice(2).trim(),
        });
      } else {
        blocks.push({
          type: "quote",
          text: joined,
        });
      }
      continue;
    }

    if (node.type === "table") {
      const tableRows = (node.content ?? []).filter((r: TiptapJsonNode) => r.type === "tableRow");
      if (tableRows.length === 0) continue;

      const firstCells = (tableRows[0]?.content ?? []).map((c: TiptapJsonNode) => extractNodeText(c));
      const leftHeader = firstCells[0] || "Coluna 1";
      const rightHeader = firstCells[1] || "Coluna 2";

      const dataRows = tableRows.slice(1).map((row: TiptapJsonNode) => {
        const cells = (row.content ?? []).map((c: TiptapJsonNode) => extractNodeText(c));
        return {
          left: cells[0] || "—",
          right: cells[1] || "—",
        };
      });

      blocks.push({
        type: "comparisonTable",
        caption: `${leftHeader} · ${rightHeader}`,
        leftHeader,
        rightHeader,
        rows: dataRows.length > 0 ? dataRows : [{ left: "—", right: "—" }],
      });
      continue;
    }

    if (node.type === "bulletList" || node.type === "orderedList") {
      for (const item of node.content ?? []) {
        const text = extractNodeText(item);
        if (text) {
          blocks.push({ type: "paragraph", text: `• ${text}` });
        }
      }
      continue;
    }

    const text = extractNodeText(node);
    if (!text) continue;

    // Reconhece marcador seguro de mídia própria (`/api/media/...` ou `/images/...`)
    const mediaMatch = /^\[MIDIA:(IMAGE|VIDEO_CLIP):([^|\]]+)\|([^|\]]*)(?:\|([^\]]*))?\]$/u.exec(
      text,
    );
    if (mediaMatch) {
      const src = mediaMatch[2]!.trim();
      if (src.startsWith("/api/media/") || src.startsWith("/images/")) {
        blocks.push({
          type: "media",
          kind: mediaMatch[1] === "VIDEO_CLIP" ? "VIDEO_CLIP" : "IMAGE",
          src,
          alt: mediaMatch[3]?.trim() || "Imagem editorial",
          ...(mediaMatch[4]?.trim() ? { caption: mediaMatch[4].trim() } : {}),
        });
        continue;
      }
    }

    // Reconhece nota marginal vinculada ao parágrafo anterior
    const noteMatch = /^\[Nota\s*·\s*([^\]]+)\]\s*(.+)$/u.exec(text);
    const prevBlock = blocks[blocks.length - 1];
    if (noteMatch && prevBlock && prevBlock.type === "paragraph" && !prevBlock.marginalNote) {
      blocks[blocks.length - 1] = {
        ...prevBlock,
        marginalNote: {
          label: noteMatch[1]!.trim(),
          text: noteMatch[2]!.trim(),
        },
      };
      continue;
    }

    blocks.push({ type: "paragraph", text });
  }

  return Object.freeze(blocks);
}

/**
 * Serializa blocos editoriais em texto estruturado com seções `##` para indexação na base
 * de estudos do Tutor de Idiomas quando o toggle de inclusão estiver ativado.
 */
export function editorialBlocksToRagMarkdown(
  title: string,
  blocks: readonly EditorialBlock[],
): string {
  const sections: string[] = [`## ${title}`];
  for (const block of blocks) {
    if (block.type === "heading") {
      sections.push(`\n## ${block.text}`);
    } else if (block.type === "paragraph") {
      sections.push(block.text);
      if (block.marginalNote) {
        sections.push(`${block.marginalNote.label}: ${block.marginalNote.text}`);
      }
    } else if (block.type === "quote") {
      sections.push(block.attribution ? `"${block.text}" — ${block.attribution}` : `"${block.text}"`);
    } else if (block.type === "callout") {
      sections.push(`${block.title}: ${block.text}`);
    } else if (block.type === "comparisonTable") {
      sections.push(`\n## ${block.caption}`);
      sections.push(`${block.leftHeader} | ${block.rightHeader}`);
      for (const row of block.rows) {
        sections.push(`${row.left} | ${row.right}${row.note ? ` (${row.note})` : ""}`);
      }
    }
  }
  return sections.join("\n").trim();
}
