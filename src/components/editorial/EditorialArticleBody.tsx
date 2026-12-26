"use client";

import { useState } from "react";
import { ReadingComfortBar } from "@/components/editorial/ReadingComfortBar";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import type { EditorialBlock } from "@/domain/content/types";

export interface EditorialArticleBodyProps {
  readonly blocks: readonly EditorialBlock[];
}

/**
 * Renderizador seguro de blocos editoriais estruturados (zero HTML cru) com:
 * - Medida tipográfica ideal (`max-w-[68ch]`, entrelinha `1.72`);
 * - Notas marginais (*sidenotes*) na coluna lateral direita no desktop e expansíveis no mobile;
 * - Tabelas comparativas PT / IT e Modo Foco (`F`).
 */
export function EditorialArticleBody({ blocks }: EditorialArticleBodyProps) {
  const [focusMode, setFocusMode] = useState(false);

  return (
    <div className="flex flex-col gap-8">
      <ReadingComfortBar onFocusModeChange={setFocusMode} />

      <div className="flex flex-col gap-6">
        {blocks.map((block, index) => {
          const key = `${block.type}-${index}`;

          if (block.type === "heading") {
            const Tag = block.level === 2 ? "h2" : "h3";
            return (
              <Tag
                key={key}
                className="max-w-[68ch] pt-3 font-[family-name:var(--font-serif)] text-2xl font-medium leading-snug text-[var(--color-primary)]"
              >
                {block.text}
              </Tag>
            );
          }

          if (block.type === "quote") {
            return (
              <blockquote
                key={key}
                className="max-w-[68ch] border-l-2 border-[var(--color-brand-primary)] pl-5 font-[family-name:var(--font-serif)] text-xl italic leading-relaxed text-[var(--color-primary)]"
              >
                <p>{block.text}</p>
                {block.attribution ? (
                  <footer className="mt-2 font-[family-name:var(--font-sans)] text-xs not-italic text-[var(--color-secondary)]">
                    — {block.attribution}
                  </footer>
                ) : null}
              </blockquote>
            );
          }

          if (block.type === "callout") {
            return (
              <div key={key} className="max-w-[68ch]">
                <EditorialCallout
                  tone={block.tone === "grammar" ? "info" : "success"}
                  title={block.title}
                >
                  {block.text}
                </EditorialCallout>
              </div>
            );
          }

          if (block.type === "comparisonTable") {
            return (
              <figure key={key} className="max-w-[68ch] overflow-x-auto">
                <figcaption className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--color-secondary)]">
                  {block.caption}
                </figcaption>
                <table className="w-full border-collapse rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] text-left text-sm">
                  <thead className="border-b border-[var(--color-hairline)] bg-[var(--color-subtle)] text-xs uppercase tracking-wide text-[var(--color-secondary)]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">{block.leftHeader}</th>
                      <th className="px-4 py-2.5 font-semibold">{block.rightHeader}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {block.rows.map((row, rowIdx) => (
                      <tr key={rowIdx}>
                        <td className="px-4 py-3 text-[var(--color-primary)]">{row.left}</td>
                        <td className="px-4 py-3 text-[var(--color-primary)]">
                          <span className="font-medium">{row.right}</span>
                          {row.note ? (
                            <span className="mt-1 block text-xs text-[var(--color-secondary)]">
                              {row.note}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </figure>
            );
          }

          return (
            <div
              key={key}
              className={
                focusMode
                  ? "max-w-[68ch]"
                  : "grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-8"
              }
            >
              <p
                className={`jp-reading-prose max-w-[68ch] text-[var(--color-primary)] ${
                  focusMode ? "" : "lg:col-span-8"
                }`}
              >
                {block.text}
              </p>

              {block.marginalNote && !focusMode ? (
                <aside className="rounded-[var(--radius-sm)] border-l-2 border-[var(--color-brand-accent)] bg-[var(--color-subtle)]/70 px-3.5 py-2.5 text-xs leading-5 text-[var(--color-secondary)] lg:col-span-4 lg:bg-transparent lg:py-0">
                  <p className="font-semibold uppercase tracking-[0.06em] text-[var(--color-brand-accent)]">
                    {block.marginalNote.label}
                  </p>
                  <p className="mt-1">{block.marginalNote.text}</p>
                </aside>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
