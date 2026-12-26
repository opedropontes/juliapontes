import { createHash } from "node:crypto";

export interface DocumentChunkDraft {
  readonly chunkIndex: number;
  readonly sectionLabel: string;
  readonly content: string;
  readonly tokenCount: number;
}

const DEFAULT_MAX_CHUNK_CHARS = 720;
const DEFAULT_OVERLAP_CHARS = 120;

/**
 * Calcula hash SHA-256 determinístico do conteúdo editorial para evitar reindexações redundantes.
 */
export function computeDocumentContentHash(content: string): string {
  return createHash("sha256").update(content.trim(), "utf8").digest("hex");
}

/**
 * Estimativa leve de tokens (~4 caracteres por token em PT-BR/IT).
 */
export function estimateTokenCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

function splitLongText(text: string, maxChars: number, overlapChars: number): readonly string[] {
  const cleaned = text.replace(/\s+/gu, " ").trim();
  if (cleaned.length <= maxChars) {
    return cleaned ? [cleaned] : [];
  }

  const slices: string[] = [];
  let cursor = 0;

  while (cursor < cleaned.length) {
    let end = Math.min(cursor + maxChars, cleaned.length);
    if (end < cleaned.length) {
      const sentenceCut = Math.max(
        cleaned.lastIndexOf(". ", end),
        cleaned.lastIndexOf("! ", end),
        cleaned.lastIndexOf("? ", end),
      );
      if (sentenceCut > cursor + Math.floor(maxChars * 0.45)) {
        end = sentenceCut + 1;
      } else {
        const spaceCut = cleaned.lastIndexOf(" ", end);
        if (spaceCut > cursor + Math.floor(maxChars * 0.5)) {
          end = spaceCut;
        }
      }
    }

    const piece = cleaned.slice(cursor, end).trim();
    if (piece) {
      slices.push(piece);
    }

    if (end >= cleaned.length) {
      break;
    }

    const nextCursor = Math.max(cursor + 1, end - overlapChars);
    cursor = nextCursor;
  }

  return slices;
}

/**
 * Fragmenta material didático em blocos coesos preservando o título da seção (`## Seção`)
 * para citações verificáveis pelo aluno (ADR-0004).
 */
export function chunkEditorialDocument(
  rawContent: string,
  defaultSectionLabel: string,
  options?: { readonly maxChars?: number; readonly overlapChars?: number },
): readonly DocumentChunkDraft[] {
  const maxChars = options?.maxChars ?? DEFAULT_MAX_CHUNK_CHARS;
  const overlapChars = options?.overlapChars ?? DEFAULT_OVERLAP_CHARS;

  const lines = rawContent.replace(/\r\n/gu, "\n").split("\n");
  const sections: Array<{ sectionLabel: string; paragraphs: string[] }> = [];

  let currentLabel = defaultSectionLabel.trim() || "Introdução";
  let currentParagraphLines: string[] = [];
  let currentParagraphs: string[] = [];

  const flushParagraph = (): void => {
    const joined = currentParagraphLines.join(" ").replace(/\s+/gu, " ").trim();
    if (joined) {
      currentParagraphs.push(joined);
    }
    currentParagraphLines = [];
  };

  const flushSection = (): void => {
    flushParagraph();
    if (currentParagraphs.length > 0) {
      sections.push({ sectionLabel: currentLabel, paragraphs: currentParagraphs });
      currentParagraphs = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const headingMatch = /^#{1,3}\s+(.+)$/u.exec(trimmed);
    if (headingMatch) {
      flushSection();
      currentLabel = (headingMatch[1] ?? currentLabel).trim();
      continue;
    }

    if (trimmed === "") {
      flushParagraph();
    } else {
      currentParagraphLines.push(trimmed);
    }
  }
  flushSection();

  const chunks: DocumentChunkDraft[] = [];
  let chunkIndex = 0;

  for (const section of sections) {
    let buffer = "";
    const pushBuffer = (text: string): void => {
      const pieces = splitLongText(text, maxChars, overlapChars);
      for (const piece of pieces) {
        chunks.push(
          Object.freeze({
            chunkIndex,
            sectionLabel: section.sectionLabel,
            content: piece,
            tokenCount: estimateTokenCount(piece),
          }),
        );
        chunkIndex += 1;
      }
    };

    for (const paragraph of section.paragraphs) {
      if (!buffer) {
        buffer = paragraph;
      } else if (buffer.length + 2 + paragraph.length <= maxChars) {
        buffer = `${buffer}\n\n${paragraph}`;
      } else {
        pushBuffer(buffer);
        buffer = paragraph;
      }
    }

    if (buffer) {
      pushBuffer(buffer);
    }
  }

  return Object.freeze(chunks);
}
