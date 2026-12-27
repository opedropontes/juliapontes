"use client";

import type { ReactNode } from "react";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { isSafeRichLinkHref, type RichTextDoc, type RichTextNode } from "@/domain/content/rich-doc";

function renderTextWithMarks(node: RichTextNode, key: string): ReactNode {
  let content: ReactNode = node.text ?? "";
  for (const mark of node.marks ?? []) {
    if (mark.type === "bold") {
      content = <strong className="font-semibold">{content}</strong>;
    } else if (mark.type === "italic") {
      content = <em className="italic">{content}</em>;
    } else if (mark.type === "underline") {
      content = <u className="underline underline-offset-2">{content}</u>;
    } else if (mark.type === "strike") {
      content = <s className="line-through">{content}</s>;
    } else if (mark.type === "code") {
      content = (
        <code className="rounded-sm bg-[var(--color-subtle)] px-1.5 py-0.5 font-mono text-body">
          {content}
        </code>
      );
    } else if (mark.type === "highlight") {
      content = (
        <mark className="rounded-sm bg-[#FBF1DF] px-0.5 text-[#1C1917] dark:bg-[#4B3A18] dark:text-[#F6EFE0]">
          {content}
        </mark>
      );
    } else if (mark.type === "link") {
      const href = String(mark.attrs?.href ?? "");
      if (!isSafeRichLinkHref(href)) continue;
      const isExternal = href.startsWith("http://") || href.startsWith("https://");
      content = (
        <a
          href={href}
          target={isExternal ? "_blank" : undefined}
          rel={isExternal ? "noopener noreferrer" : undefined}
          className="text-[var(--color-brand-accent)] underline underline-offset-4 hover:text-[var(--color-brand-primary)]"
        >
          {content}
        </a>
      );
    }
  }
  return <span key={key}>{content}</span>;
}

function alignClass(attrs: Readonly<Record<string, unknown>> | undefined): string {
  const align = attrs?.textAlign;
  if (align === "center") return "text-center";
  if (align === "right") return "text-right";
  if (align === "justify") return "text-justify";
  return "";
}

function extractPlain(node: RichTextNode): string {
  if (node.type === "text") return node.text ?? "";
  return (node.content ?? []).map(extractPlain).join("");
}

function renderInline(nodes: readonly RichTextNode[] | undefined, prefix: string): ReactNode[] {
  return (nodes ?? []).map((child, idx) => {
    const key = `${prefix}-${idx}`;
    if (child.type === "hardBreak") return <br key={key} />;
    if (child.type === "text") return renderTextWithMarks(child, key);
    return <span key={key}>{renderInline(child.content, key)}</span>;
  });
}

interface RenderBlockOptions {
  /** Texto do `<caption>` invisível das tabelas do editor (issue #52 — lido por leitores de tela). */
  readonly tableCaption?: string;
}

function renderBlock(node: RichTextNode, key: string, options: RenderBlockOptions = {}): ReactNode {
  const alignment = alignClass(node.attrs);

  if (node.type === "heading") {
    const level = Number(node.attrs?.level ?? 2);
    const cls = `max-w-[68ch] pt-3 font-serif font-medium leading-snug text-[var(--color-primary)] ${alignment}`;
    if (level === 1 || level === 2) {
      return (
        <h2 key={key} className={`text-section ${cls}`}>
          {renderInline(node.content, key)}
        </h2>
      );
    }
    if (level === 3) {
      return (
        <h3 key={key} className={`text-reading ${cls}`}>
          {renderInline(node.content, key)}
        </h3>
      );
    }
    return (
      <h4 key={key} className={`text-reading ${cls}`}>
        {renderInline(node.content, key)}
      </h4>
    );
  }

  if (node.type === "horizontalRule") {
    return <hr key={key} className="my-2 max-w-[68ch] border-[var(--color-hairline)]" />;
  }

  if (node.type === "bulletList") {
    return (
      <ul key={key} className="max-w-[68ch] list-disc space-y-1.5 pl-6 jp-reading-prose text-[var(--color-primary)]">
        {(node.content ?? []).map((item, idx) => (
          <li key={`${key}-li-${idx}`}>
            {(item.content ?? []).map((p, pIdx) =>
              p.type === "paragraph" ? (
                <span key={`${key}-li-${idx}-${pIdx}`}>{renderInline(p.content, `${key}-li-${idx}-${pIdx}`)}</span>
              ) : (
                renderBlock(p, `${key}-li-${idx}-${pIdx}`, options)
              ),
            )}
          </li>
        ))}
      </ul>
    );
  }

  if (node.type === "orderedList") {
    return (
      <ol
        key={key}
        start={typeof node.attrs?.start === "number" ? node.attrs.start : undefined}
        className="max-w-[68ch] list-decimal space-y-1.5 pl-6 jp-reading-prose text-[var(--color-primary)]"
      >
        {(node.content ?? []).map((item, idx) => (
          <li key={`${key}-oi-${idx}`}>
            {(item.content ?? []).map((p, pIdx) =>
              p.type === "paragraph" ? (
                <span key={`${key}-oi-${idx}-${pIdx}`}>{renderInline(p.content, `${key}-oi-${idx}-${pIdx}`)}</span>
              ) : (
                renderBlock(p, `${key}-oi-${idx}-${pIdx}`, options)
              ),
            )}
          </li>
        ))}
      </ol>
    );
  }

  if (node.type === "codeBlock") {
    return (
      <pre
        key={key}
        className="max-w-[68ch] overflow-x-auto rounded-sm border border-[var(--color-hairline)] bg-[var(--color-subtle)] p-4 font-mono text-body leading-relaxed text-[var(--color-primary)]"
      >
        <code>{extractPlain(node)}</code>
      </pre>
    );
  }

  if (node.type === "blockquote") {
    const plain = extractPlain(node).trim();
    const calloutMatch = /^\[(Dica|Cultura)\]\s*([^:]{1,80}):\s*([\s\S]+)$/u.exec(plain);
    if (calloutMatch) {
      return (
        <div key={key} className="max-w-[68ch]">
          <EditorialCallout
            tone={calloutMatch[1] === "Cultura" ? "success" : "info"}
            title={calloutMatch[2]!.trim()}
          >
            {calloutMatch[3]!.trim()}
          </EditorialCallout>
        </div>
      );
    }

    return (
      <blockquote
        key={key}
        className="max-w-[68ch] space-y-2 border-l-2 border-[var(--color-brand-primary)] pl-5 font-serif text-reading italic leading-relaxed text-[var(--color-primary)]"
      >
        {(node.content ?? []).map((child, idx) =>
          child.type === "paragraph" ? (
            <p key={`${key}-bq-${idx}`}>{renderInline(child.content, `${key}-bq-${idx}`)}</p>
          ) : (
            renderBlock(child, `${key}-bq-${idx}`, options)
          ),
        )}
      </blockquote>
    );
  }

  if (node.type === "table") {
    const rows = (node.content ?? []).filter((r) => r.type === "tableRow");
    const headerRow = rows[0];
    const bodyRows = rows.slice(1);
    return (
      <div key={key} tabIndex={0} className="max-w-[68ch] overflow-x-auto">
        <table className="w-full border-collapse rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] text-left text-body">
          <caption className="visually-hidden">{options.tableCaption ?? ""}</caption>
          {headerRow ? (
            <thead className="border-b border-[var(--color-hairline)] bg-[var(--color-subtle)] text-meta uppercase tracking-wide text-[var(--color-secondary)]">
              <tr>
                {(headerRow.content ?? []).map((cell, cIdx) => (
                  <th key={`${key}-th-${cIdx}`} scope="col" className="px-4 py-2.5 font-semibold">
                    {(cell.content ?? []).map((p, pIdx) => renderInline(p.content, `${key}-th-${cIdx}-${pIdx}`))}
                  </th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody className="divide-y divide-[var(--color-hairline)]">
            {bodyRows.map((row, rIdx) => (
              <tr key={`${key}-tr-${rIdx}`}>
                {(row.content ?? []).map((cell, cIdx) => (
                  <td key={`${key}-td-${rIdx}-${cIdx}`} className="px-4 py-3 text-[var(--color-primary)]">
                    {(cell.content ?? []).map((p, pIdx) => renderInline(p.content, `${key}-td-${rIdx}-${cIdx}-${pIdx}`))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (node.type === "paragraph") {
    const plain = extractPlain(node).trim();
    const mediaMatch = /^\[MIDIA:(IMAGE|VIDEO_CLIP|AUDIO_CLIP):([^|\]]+)\|([^|\]]*)(?:\|([^\]]*))?\]$/u.exec(
      plain,
    );
    if (mediaMatch) {
      const kind = mediaMatch[1];
      const src = mediaMatch[2]!.trim();
      const alt = mediaMatch[3]?.trim() || "Mídia editorial";
      const caption = mediaMatch[4]?.trim();
      if (src.startsWith("/api/media/") || src.startsWith("/images/")) {
        return (
          <figure key={key} className="max-w-[68ch]">
            {kind === "AUDIO_CLIP" ? (
              <div className="rounded-md border border-[var(--color-hairline)] bg-[var(--color-subtle)] p-4">
                <p className="mb-2 text-meta font-medium text-[var(--color-primary)]">{alt}</p>
                <audio controls preload="metadata" src={src} className="w-full" />
              </div>
            ) : kind === "VIDEO_CLIP" ? (
              <div className="overflow-hidden rounded-md border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
                <video src={src} controls preload="metadata" aria-label={alt} className="max-h-[420px] w-full bg-black" />
              </div>
            ) : (
              <div className="overflow-hidden rounded-md border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={alt} loading="lazy" className="max-h-[460px] w-full object-cover" />
              </div>
            )}
            {caption ? (
              <figcaption className="mt-2 text-meta text-[var(--color-secondary)]">{caption}</figcaption>
            ) : null}
          </figure>
        );
      }
    }

    if (!plain && (!node.content || node.content.length === 0)) {
      return <div key={key} className="h-2" />;
    }

    return (
      <p key={key} className={`jp-reading-prose max-w-[68ch] text-[var(--color-primary)] ${alignment}`}>
        {renderInline(node.content, key)}
      </p>
    );
  }

  return null;
}

/**
 * Renderizador React puro e seguro (zero `dangerouslySetInnerHTML`) para AST JSON do Tiptap.
 */
export function RichContentRenderer({
  doc,
  tableCaption,
}: {
  readonly doc: RichTextDoc;
  readonly tableCaption?: string;
}) {
  return (
    <div className="flex flex-col gap-5">
      {doc.content.map((node, index) =>
        renderBlock(node, `rich-${index}`, { tableCaption }),
      )}
    </div>
  );
}
