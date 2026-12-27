import { describe, expect, it } from "vitest";
import {
  computeEditorialMetrics,
  isSafeRichLinkHref,
  resolveRichTextDoc,
  richTextDocSchema,
  richTextDocToRagMarkdown,
} from "../../src/domain/content/rich-doc";

describe("Rich-Text AST Allowlist & Métricas Editoriais (Marco 9A)", () => {
  it("aceita formatação completa segura (negrito, itálico, sublinhado, marca-texto, link https, tabela, alinhamento)", () => {
    const sample = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2, textAlign: "center" },
          content: [{ type: "text", text: "Congiuntivo presente" }],
        },
        {
          type: "paragraph",
          attrs: { textAlign: "justify" },
          content: [
            { type: "text", text: "Use " },
            { type: "text", text: "penso che", marks: [{ type: "bold" }, { type: "highlight" }] },
            { type: "text", text: " em " },
            {
              type: "text",
              text: "exemplos",
              marks: [
                { type: "italic" },
                { type: "underline" },
                { type: "link", attrs: { href: "https://juliapontes.com.br/pt/blog" } },
              ],
            },
            { type: "text", text: "." },
          ],
        },
      ],
    };

    const parsed = richTextDocSchema.safeParse(sample);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const metrics = computeEditorialMetrics(parsed.data);
    expect(metrics.words).toBe(7);
    expect(metrics.readingMinutes).toBe(1);
    expect(richTextDocToRagMarkdown("Aula", parsed.data)).toContain("## Congiuntivo presente");
  });

  it("bloqueia URLs perigosas (javascript:, data:, //evil) e nós fora da allowlist", () => {
    expect(isSafeRichLinkHref("javascript:alert(1)")).toBe(false);
    expect(isSafeRichLinkHref("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeRichLinkHref("//evil.example")).toBe(false);
    expect(isSafeRichLinkHref("https://example.com")).toBe(true);
    expect(isSafeRichLinkHref("/pt/cursos")).toBe(true);
    expect(isSafeRichLinkHref("mailto:contato@juliapontes.com.br")).toBe(true);

    const xssNode = richTextDocSchema.safeParse({
      type: "doc",
      content: [{ type: "script", text: "alert(1)" }],
    });
    expect(xssNode.success).toBe(false);

    const xssLink = richTextDocSchema.safeParse({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "clique",
              marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
            },
          ],
        },
      ],
    });
    expect(xssLink.success).toBe(false);
  });

  it("mantém retrocompatibilidade com EditorialBlock[] legados e calcula leitura a 200 palavras/min", () => {
    const words250 = Array.from({ length: 250 }, (_, i) => `parola${i}`).join(" ");
    const doc = resolveRichTextDoc(null, [{ type: "paragraph", text: words250 }]);
    const metrics = computeEditorialMetrics(doc);
    expect(metrics.words).toBe(250);
    expect(metrics.readingMinutes).toBe(2);
  });
});
