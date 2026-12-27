import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Guardas de i18n da issue #53:
 * - Nenhum `.tsx` pode carregar texto de interface em ternário de locale (`isIt ? "…"` etc.);
 * - Componentes do Estúdio Administrativo não podem fixar rótulos em PT-BR (tabelas,
 *   options, erros e placeholders devem vir de `messages/pt.json` e `messages/it.json`).
 */

const REPO_ROOT = join(import.meta.dirname, "../..");
const SRC_DIR = join(REPO_ROOT, "src");
const ADMIN_DIR = join(SRC_DIR, "components", "admin");

/**
 * Lista recursivamente arquivos com a extensão indicada.
 *
 * @param dir Diretório raiz da varredura.
 * @param extension Extensão final desejada (ex.: `".tsx"`).
 * @returns Caminhos absolutos encontrados.
 * @throws Propaga erro de leitura do sistema de arquivos se `dir` não existir.
 *
 * @example
 * listFiles(join(process.cwd(), "src"), ".tsx"); // => [".../page.tsx", ...]
 */
function listFiles(dir: string, extension: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(fullPath, extension);
    return entry.name.endsWith(extension) ? [fullPath] : [];
  });
}

/**
 * Literais permitidos num ternário de locale por não serem texto de interface:
 * códigos de idioma/BCP 47 usados em `lang` e `Intl`.
 */
const NON_UI_LITERALS = new Set(["it", "pt", "pt-BR", "it-IT"]);

/**
 * Condição de ternário que escolhe copy por idioma.
 */
const LOCALE_CONDITION =
  /^(?:isIt|isItalian|!?\s*(?:resolvedLocale|locale)\s*===\s*["'](?:it|pt)["'])$/u;

/**
 * Remove parênteses em volta de uma expressão.
 *
 * @param node Expressão candidata.
 * @returns A expressão sem parênteses externos.
 * @throws Nunca lança.
 *
 * @example
 * unwrap(("10")); // => nó StringLiteral "10"
 */
function unwrapExpression(node: ts.Expression): ts.Expression {
  let current = node;
  while (ts.isParenthesizedExpression(current)) current = current.expression;
  return current;
}

/**
 * Extrai o texto de um ramo de ternário quando ele é um literal string/template.
 *
 * @param node Ramo do ternário (`whenTrue` ou `whenFalse`).
 * @returns Texto do literal ou `null` quando o ramo não é literal.
 * @throws Nunca lança.
 *
 * @example
 * literalText(ts.factory.createStringLiteral("Olá")); // => "Olá"
 */
function literalText(node: ts.Expression): string | null {
  const expr = unwrapExpression(node);
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) return expr.text;
  if (ts.isTemplateExpression(expr)) return expr.getText();
  return null;
}

/**
 * Localiza texto de interface em ternários de locale em arquivos `.tsx`.
 *
 * @returns Lista `arquivo:linha → literais` das violações (vazia quando limpo).
 * @throws Nunca lança para fontes TSX válidas; propaga erro de leitura.
 *
 * @example
 * findLocaleTernaryViolations(); // => [] quando todos os textos vêm do next-intl
 */
function findLocaleTernaryViolations(): string[] {
  const violations: string[] = [];
  for (const file of listFiles(SRC_DIR, ".tsx")) {
    const source = readFileSync(file, "utf8");
    const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node): void => {
      if (ts.isConditionalExpression(node)) {
        const condition = node.condition.getText(sourceFile).trim();
        if (LOCALE_CONDITION.test(condition)) {
          const texts = [literalText(node.whenTrue), literalText(node.whenFalse)].filter(
            (value): value is string => value !== null && !NON_UI_LITERALS.has(value),
          );
          if (texts.length > 0) {
            const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
            violations.push(`${relative(REPO_ROOT, file)}:${line + 1} → ${texts.join(" | ")}`);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  return violations;
}

/**
 * Atributos JSX que renderizam texto humano (rótulos, dicas e mensagens de erro).
 */
const HUMAN_UI_ATTRS = new Set([
  "title",
  "aria-label",
  "placeholder",
  "label",
  "message",
  "description",
  "confirmMessage",
  "confirmLabel",
  "triggerLabel",
  "emptyLabel",
  "emptyHint",
  "allLabel",
  "clearSearchLabel",
  "loadMoreLabel",
  "defaultBadgeLabel",
  "manageRulesLabel",
]);

/**
 * Rótulos literais que não precisam de tradução: marcas, códigos de idioma e unidades.
 */
const NON_TRANSLATABLE_TEXT = new Set([
  "Zoom",
  "Google Meet",
  "Unsplash",
  "Pexels",
  "Pixabay",
  "PT",
  "IT",
  "(PT)",
  "(IT)",
  "Tutor",
]);

/**
 * Propriedades de objeto que viram texto de interface (badges, tooltips, mensagens).
 */
const UI_LABEL_PROPS = new Set([
  "label",
  "message",
  "description",
  "confirmMessage",
  "title",
  "tooltip",
  "subtitle",
  "helperText",
]);

/**
 * Diacríticos do português: delatam texto PT embutido em template literal
 * (`${n} questões`, `Mídia selecionada`, …).
 */
const PT_DIACRITIC = /[ãõáéíóúâêôàèìòùç]/iu;

/**
 * Formatos aceitos para literais não textuais (URLs, caminhos e números de exemplo).
 */
const NON_TEXT_LITERAL = /^(?:https?:\/\/\S*|\/[\w./-]*|\d[\d.,]*)$/u;

/**
 * Localiza rótulos fixos em PT-BR nos componentes do Estúdio Administrativo.
 *
 * @returns Lista `arquivo:linha [tipo] → texto` das violações (vazia quando limpo).
 * @throws Nunca lança para fontes TSX válidas; propaga erro de leitura.
 *
 * @example
 * findHardcodedAdminLabels(); // => [] quando todo rótulo do admin passa pelo next-intl
 */
function findHardcodedAdminLabels(): string[] {
  const violations: string[] = [];
  for (const file of listFiles(ADMIN_DIR, ".tsx")) {
    const source = readFileSync(file, "utf8");
    const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node): void => {
      let kind: string | null = null;
      let text: string | null = null;
      if (ts.isJsxText(node)) {
        const trimmed = node.getText(sourceFile).replace(/\s+/gu, " ").trim();
        if (/[A-Za-zÀ-úÀ-Ý]{2,}/u.test(trimmed)) {
          kind = "texto";
          text = trimmed;
        }
      } else if (
        ts.isJsxAttribute(node) &&
        HUMAN_UI_ATTRS.has(node.name.getText(sourceFile)) &&
        node.initializer &&
        ts.isStringLiteral(node.initializer)
      ) {
        kind = node.name.getText(sourceFile);
        text = node.initializer.text;
      } else if (ts.isPropertyAssignment(node)) {
        const propName = node.name.getText(sourceFile).replace(/["']/gu, "");
        if (UI_LABEL_PROPS.has(propName)) {
          const init = node.initializer;
          if (ts.isStringLiteral(init) && /[A-Za-zÀ-úÀ-Ý]{2,}/u.test(init.text)) {
            kind = `prop:${propName}`;
            text = init.text;
          } else if (
            (ts.isNoSubstitutionTemplateLiteral(init) || ts.isTemplateExpression(init)) &&
            PT_DIACRITIC.test(init.getText(sourceFile))
          ) {
            kind = `prop:${propName}`;
            text = init.getText(sourceFile).replace(/\s+/gu, " ").slice(0, 140);
          }
        }
      }
      if (kind && text) {
        const safeText =
          NON_TRANSLATABLE_TEXT.has(text) ||
          NON_TEXT_LITERAL.test(text) ||
          /^(?:min|KB)[\s()+]*$/u.test(text);
        if (!safeText) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
          violations.push(`${relative(REPO_ROOT, file)}:${line + 1} [${kind}] → ${text}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  return violations;
}

describe("Guarda i18n — texto de interface fora de ternário de locale (.tsx) — issue #53", () => {
  it("nenhum arquivo .tsx usa ternário de locale com string de interface", () => {
    expect(findLocaleTernaryViolations()).toEqual([]);
  });
});

describe("Guarda i18n — Estúdio Administrativo sem rótulos fixos em PT-BR — issue #53", () => {
  it("tabelas, options, erros e placeholders do admin vêm de messages/*.json", () => {
    expect(findHardcodedAdminLabels()).toEqual([]);
  });
});
