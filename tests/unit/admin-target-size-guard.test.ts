// Spec: docs/specs/0010-ux-11-alvos-24px.md
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { AdminTitleEditButton } from "@/components/admin/ui/AdminTitleEditButton";
import { BulkCheckbox } from "@/components/admin/ui/BulkCheckbox";

/**
 * Guarda de alvo de toque do Estúdio (issue #150 · auditoria UX v3, §3 UX-11):
 * WCAG 2.2 SC 2.5.8 (alvo mínimo **24×24px**) — `BulkCheckbox` e todo `<input type="checkbox">`/
 * `radio` nativo de `src/components/admin/**` usam `h-6 w-6` (24px) e o título clicável
 * (`AdminTitleEditButton`) usa `inline-flex min-h-6 min-w-6 items-center`; alvos menores
 * (`h-4 w-4`, 16px, sem tamanho, ou um eixo só) reprovam a guarda.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const ADMIN_COMPONENTS = join(ROOT, "src/components/admin");
const designSystem = readFileSync(join(ROOT, "docs/design/design-system.md"), "utf8");

/** Lado mínimo do alvo (WCAG 2.2 SC 2.5.8), em px. */
const MIN_TARGET_PX = 24;

/** Escala de 4px do Tailwind: passo `6` = 1.5rem = 24px. */
const TAILWIND_STEP_PX = 4;

/** Alturas de controle tokenizadas (DS §5) que já são ≥ 24px. */
const CONTROL_TOKEN_PX: Readonly<Record<string, number>> = {
  "control-sm": 32,
  "control-md": 40,
  "control-lg": 44,
};

/**
 * Token de eixo de altura/largura com prefixo de variante opcional (`sm:`, `hover:`):
 * `h-6`, `w-6`, `min-h-6`, `min-w-6`, `h-[24px]`, `h-control-sm`… O lookbehind impede
 * `max-w-full` e vizinhos (`scroll-mt-2`), e o lookahead impede sufixos (`h-6x`).
 */
const AXIS_TOKEN =
  /(?<![\w-])(?:(?:[a-z][a-z-]*:)+)?(?:min-)?(h|w)-(?:(\d+(?:\.\d+)?)|\[(\d+)px\]|(control-(?:sm|md|lg)))(?![\w-])/gu;

/**
 * Maior alvo (em px) declarado para um eixo (`h` ou `w`) nas classes do elemento.
 *
 * @param className String de classes Tailwind do elemento.
 * @param axis Eixo medido (`h` = altura, `w` = largura).
 * @returns O maior valor em px encontrado (`0` quando nenhuma classe define o eixo).
 * @throws Nunca lança.
 * @example
 * classAxisPx("h-6 w-6 shrink-0", "w"); // => 24
 * classAxisPx("h-4 w-4", "h");          // => 16
 */
function classAxisPx(className: string, axis: "h" | "w"): number {
  let max = 0;
  for (const match of className.matchAll(AXIS_TOKEN)) {
    if (match[1] !== axis) continue;
    const step = match[2];
    const literal = match[3];
    const token = match[4];
    const px =
      step !== undefined
        ? Number.parseFloat(step) * TAILWIND_STEP_PX
        : literal !== undefined
          ? Number.parseInt(literal, 10)
          : token !== undefined
            ? (CONTROL_TOKEN_PX[token] ?? 0)
            : 0;
    if (px > max) max = px;
  }
  return max;
}

/**
 * Dimensões do alvo declaradas por uma string de classes (`h`/`w`/`min-h`/`min-w`).
 *
 * @param className String de classes Tailwind do elemento.
 * @returns `{ w, h }` em px (`0` quando o eixo não é declarado).
 * @throws Nunca lança.
 * @example
 * targetPx("min-h-6 min-w-6"); // => { w: 24, h: 24 }
 * targetPx("h-4 w-4");         // => { w: 16, h: 16 }
 */
function targetPx(className: string): { readonly w: number; readonly h: number } {
  return { w: classAxisPx(className, "w"), h: classAxisPx(className, "h") };
}

/**
 * Regra da guarda: o alvo declarado é ≥ 24×24px nos dois eixos (WCAG 2.2 SC 2.5.8).
 *
 * @param className String de classes Tailwind do elemento.
 * @returns `true` quando altura e largura declaradas atingem 24px.
 * @throws Nunca lança.
 * @example
 * isTarget24("h-6 w-6 cursor-pointer"); // => true
 * isTarget24("h-4 w-4");                // => false (16×16)
 * isTarget24("h-6");                    // => false (sem largura)
 */
function isTarget24(className: string): boolean {
  const { w, h } = targetPx(className);
  return w >= MIN_TARGET_PX && h >= MIN_TARGET_PX;
}

interface AdminSource {
  readonly file: string;
  readonly source: string;
}

/**
 * Lê recursivamente os arquivos `.tsx` de `src/components/admin/**`.
 *
 * @returns Pares caminho relativo ao repo (`src/components/admin/…`) + conteúdo textual.
 * @throws Propaga erro do sistema de arquivos quando o diretório não existe.
 * @example
 * collectAdminSources().length; // => 1xx
 */
function collectAdminSources(): AdminSource[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return entry.name.endsWith(".tsx") ? [full] : [];
    });

  return walk(ADMIN_COMPONENTS).map((abs) => ({
    file: relative(ROOT, abs).replaceAll("\\", "/"),
    source: readFileSync(abs, "utf8"),
  }));
}

/**
 * Texto de uma expressão que é literal de string (aceita parênteses em volta).
 *
 * @param node Expressão TS (`ts.Expression`).
 * @returns O texto do literal ou `null` quando não é um literal.
 * @throws Nunca lança.
 * @example
 * literalText("h-6 w-6"); // => "h-6 w-6" (a partir do nó StringLiteral)
 */
function literalText(node: ts.Expression): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isParenthesizedExpression(node)) return literalText(node.expression);
  return null;
}

/**
 * Mapa `nome → texto` das constantes de string declaradas no arquivo (ex.: `CHECKBOX_CLASS`).
 *
 * @param sf SourceFile do arquivo TSX.
 * @returns Constantes de string literal do arquivo (vazio se não houver).
 * @throws Nunca lança.
 * @example
 * fileStringConstants(sf).get("CHECKBOX_CLASS"); // => "h-6 w-6 shrink-0 accent-[var(--admin-accent)]"
 */
function fileStringConstants(sf: ts.SourceFile): ReadonlyMap<string, string> {
  const constants = new Map<string, string>();
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const text = literalText(node.initializer);
      if (text !== null) constants.set(node.name.text, text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return constants;
}

/**
 * Lê um atributo JSX textual (`className`, `type`, …), resolvendo `{CONST}` para a constante
 * de string do próprio arquivo.
 *
 * @param attrs Atributos do elemento JSX (`opening.attributes`).
 * @param name Nome do atributo (`className`, `type`, …).
 * @param sf SourceFile para recuperar o texto de expressões não literais.
 * @param constants Constantes de string do arquivo (`fileStringConstants`).
 * @returns O valor textual do atributo ou `null` quando ausente.
 * @throws Nunca lança.
 * @example
 * // <input type="checkbox" className={CHECKBOX_CLASS} /> → "h-6 w-6 shrink-0 …"
 */
function readTextAttr(
  attrs: ts.JsxAttributes,
  name: string,
  sf: ts.SourceFile,
  constants: ReadonlyMap<string, string>,
): string | null {
  for (const prop of attrs.properties) {
    if (!ts.isJsxAttribute(prop)) continue;
    if (prop.name.getText(sf) !== name) continue;
    const init = prop.initializer;
    if (!init) return "";
    if (ts.isStringLiteral(init)) return init.text;
    if (ts.isJsxExpression(init) && init.expression) {
      const literal = literalText(init.expression);
      if (literal !== null) return literal;
      if (ts.isIdentifier(init.expression)) {
        return constants.get(init.expression.text) ?? `{${init.expression.text}}`;
      }
      return init.expression.getText(sf);
    }
    return init.getText(sf);
  }
  return null;
}

interface SelectionInput {
  readonly file: string;
  readonly line: number;
  readonly type: string;
  readonly className: string;
}

/**
 * Coleta todo `<input type="checkbox"|"radio">` dos componentes do Estúdio com arquivo, linha
 * e `className` (constantes de string resolvidas).
 *
 * @returns Lista de seletores nativos encontrados (pode ser vazia se não houver nenhum).
 * @throws Erro de parse do TypeScript se um arquivo não for TSX válido.
 * @example
 * collectionSelectionInputsFrom("BulkCheckbox.tsx", source)[0]?.className; // "h-6 w-6 cursor-pointer …"
 */
function collectSelectionInputs(): SelectionInput[] {
  const found: SelectionInput[] = [];
  for (const { file, source } of collectAdminSources()) {
    if (!source.includes('type="checkbox"') && !source.includes('type="radio"')) continue;
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const constants = fileStringConstants(sf);
    const visit = (node: ts.Node): void => {
      const opening: ts.JsxOpeningElement | ts.JsxSelfClosingElement | null = ts.isJsxElement(node)
        ? node.openingElement
        : ts.isJsxSelfClosingElement(node)
          ? node
          : null;
      if (opening && opening.tagName.getText(sf) === "input") {
        const type = readTextAttr(opening.attributes, "type", sf, constants);
        if (type === "checkbox" || type === "radio") {
          found.push({
            file,
            line: sf.getLineAndCharacterOfPosition(opening.getStart(sf)).line + 1,
            type,
            className: readTextAttr(opening.attributes, "className", sf, constants) ?? "",
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return found;
}

/** Extrai o primeiro atributo `class="…"` do HTML SSR. */
function classOf(html: string): string {
  return /class="([^"]*)"/u.exec(html)?.[1] ?? "";
}

describe("UX-11 — BulkCheckbox com alvo ≥ 24×24 (FR-001)", () => {
  // FR-001
  it("renderiza <input type=checkbox> com alvo 24×24 (h-6 w-6), mantendo aria-label, checked e disabled", () => {
    const checkedHtml = renderToStaticMarkup(
      createElement(BulkCheckbox, { checked: true, label: "Selecionar item", onChange: () => undefined }),
    );
    expect(checkedHtml).toContain('type="checkbox"');
    expect(checkedHtml).toContain('aria-label="Selecionar item"');
    expect(checkedHtml).toContain("checked");
    expect(checkedHtml).not.toContain("disabled");
    const checkedClass = classOf(checkedHtml);
    expect(targetPx(checkedClass), `classes do BulkCheckbox: ${checkedClass}`).toEqual({
      w: 24,
      h: 24,
    });

    const disabledHtml = renderToStaticMarkup(
      createElement(BulkCheckbox, {
        checked: false,
        indeterminate: true,
        label: "Selecionar todos da página",
        onChange: () => undefined,
        disabled: true,
      }),
    );
    expect(disabledHtml).toContain('aria-label="Selecionar todos da página"');
    expect(disabledHtml).toContain("disabled");
    expect(isTarget24(classOf(disabledHtml))).toBe(true);
  });

  // FR-001
  it("preserva o estado indeterminado via ref (propriedade DOM) no cliente", () => {
    const source = readFileSync(join(ROOT, "src/components/admin/ui/BulkCheckbox.tsx"), "utf8");
    expect(source).toContain("useRef<HTMLInputElement>");
    expect(source).toContain("indeterminate && !checked");
  });
});

describe("UX-11 — AdminTitleEditButton com alvo ≥ 24×24 (FR-002)", () => {
  // FR-002
  it("renderiza botão inline-flex com min-h-6 e min-w-6 (alvo ≥ 24×24) e mantém title e foco visível", () => {
    const html = renderToStaticMarkup(
      createElement(AdminTitleEditButton, {
        label: "ITALIA10",
        editTooltipPrefix: "Editar",
        onClick: () => undefined,
      }),
    );
    expect(html).toContain('type="button"');
    expect(html).toContain('title="Editar: ITALIA10"');
    const cls = classOf(html);
    expect(cls, "título clicável sem inline-flex").toMatch(/(?<![\w-])inline-flex(?![\w-])/u);
    expect(cls, "título clicável sem min-h-6 (24px)").toMatch(/(?<![\w-])min-h-6(?![\w-])/u);
    expect(cls, "título clicável sem min-w-6 (24px)").toMatch(/(?<![\w-])min-w-6(?![\w-])/u);
    expect(cls, "título clicável sem max-w-full").toMatch(/(?<![\w-])max-w-full(?![\w-])/u);
    expect(cls).toContain("focus-visible:outline-2");
    expect(isTarget24(cls), `classes do título: ${cls}`).toBe(true);
  });

  // FR-002
  it("no modo Lixeira (disabled) renderiza texto estático sem botão", () => {
    const html = renderToStaticMarkup(
      createElement(AdminTitleEditButton, {
        label: "Excluído",
        editTooltipPrefix: "Editar",
        disabled: true,
        onClick: () => undefined,
      }),
    );
    expect(html).not.toContain("<button");
    expect(html).toContain("<span");
    expect(html).toContain("Excluído");
  });
});

describe("UX-11 — checkbox/radio nativos do Estúdio ≥ 24×24 (FR-003)", () => {
  // FR-003
  it("classificador de alvo aceita h-6 w-6 / min-h-6 min-w-6 / h-control-* e reprova h-4 w-4 ou um eixo só", () => {
    for (const ok of [
      "h-6 w-6",
      "h-6 w-6 shrink-0 accent-[var(--admin-accent)]",
      "mt-0.5 h-6 w-6",
      "min-h-6 min-w-6",
      "h-control-sm w-control-sm",
      "h-[24px] w-[24px]",
      "sm:h-6 w-6",
    ]) {
      expect(isTarget24(ok), `deveria aceitar: ${ok}`).toBe(true);
    }
    for (const bad of [
      "h-4 w-4",
      "h-4 w-4 accent-[var(--admin-accent)]",
      "h-5 w-5",
      "h-6",
      "w-6",
      "min-h-6",
      "min-w-6",
      "h-control-md",
      "",
    ]) {
      expect(isTarget24(bad), `deveria reprovar: ${bad}`).toBe(false);
    }
  });

  // FR-003
  it("todo <input type=checkbox|radio> de src/components/admin/** tem alvo ≥ 24×24", () => {
    const inputs = collectSelectionInputs();
    const offenders = inputs
      .filter((input) => !isTarget24(input.className))
      .map(
        (input) =>
          `${input.file}:${input.line}: <input type="${input.type}" className="${input.className}">`,
      );
    expect(offenders, "controles de seleção com alvo < 24px (use h-6 w-6)").toEqual([]);
  });

  // FR-003
  it("a varredura cobre os 29 seletores do Estúdio (24 checkboxes + 5 radios, ≥ 15 arquivos) e o de /admin/whatsapp-contato", () => {
    const inputs = collectSelectionInputs();
    expect(inputs.length).toBeGreaterThanOrEqual(29);
    expect(inputs.filter((input) => input.type === "checkbox").length).toBeGreaterThanOrEqual(24);
    expect(inputs.filter((input) => input.type === "radio").length).toBeGreaterThanOrEqual(5);
    expect(new Set(inputs.map((input) => input.file)).size).toBeGreaterThanOrEqual(15);

    const whatsapp = inputs.find((input) => input.file.endsWith("AdminSettingsClient.tsx"));
    expect(whatsapp, "checkbox de /admin/whatsapp-contato ausente da varredura").toBeDefined();
    expect(isTarget24(whatsapp?.className ?? ""), "checkbox de /admin/whatsapp-contato < 24px").toBe(
      true,
    );
  });
});

describe("UX-11 — DS §5 e guarda de regressão (FR-004)", () => {
  // FR-004
  it("design-system.md §5 documenta o alvo mínimo 24×24 (WCAG 2.5.8), os utilitários e a guarda", () => {
    expect(designSystem).toContain("2.5.8");
    expect(designSystem).toContain("24×24");
    expect(designSystem).toContain("h-6 w-6");
    expect(designSystem).toContain("min-h-6");
    expect(designSystem).toContain("min-w-6");
    expect(designSystem).toContain("admin-target-size-guard.test.ts");
  });

  // FR-004
  it("a regra de alvo reprova o markup anterior (título sem min-h-6/min-w-6 e checkbox h-4 w-4)", () => {
    const legacyTitle =
      "cursor-pointer text-left font-semibold text-[var(--admin-text)] transition-colors hover:underline";
    expect(isTarget24(legacyTitle)).toBe(false);
    expect(isTarget24("h-4 w-4 cursor-pointer accent-[var(--admin-accent)]")).toBe(false);
  });
});
