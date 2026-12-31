// Spec: docs/specs/0008-ux-05-densidade-tabela.md
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Guarda de densidade de tabela do Estúdio (issue #145 · auditoria UX v3, §3 UX-05):
 * as 5 alturas de linha medidas na auditoria (36/40/56/62/66px) viram uma única densidade
 * *comfortable* — linha de 44px e cabeçalho sticky de 48px — tokenizada no DS
 * (`--spacing-row-*`) e aplicada pelo CSS compartilhado `.jp-table-wrap`; as células não têm
 * `py-*`/altura própria (ratchet 0) e o select de papel de Usuários usa o controle `md` (40px)
 * para caber na linha.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const ADMIN_COMPONENTS = join(ROOT, "src/components/admin");
const tokensCss = readFileSync(join(ROOT, "docs/design/tokens.css"), "utf8");
const designSystem = readFileSync(join(ROOT, "docs/design/design-system.md"), "utf8");
const globalsCss = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");

/** Os 2 tokens de densidade de tabela do Estúdio (FR-001). */
const ROW_TOKENS: ReadonlyArray<readonly [string, string]> = [
  ["comfortable", "44px"],
  ["header", "48px"],
];

/** Faixa que a auditoria (§3 UX-05) aceita para a altura de linha de dados (px). */
const COMFORTABLE_RANGE = { min: 40, max: 48 } as const;

/** `py-*`/`pt-*`/`pb-*` (valor numérico, `px` ou arbitrário) — proibidos em `<td>`/`<th>`. */
const VERTICAL_PADDING = /(?<![\w-])(?:py|pt|pb)-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])(?![\w-])/u;

/** `h-[NNpx]`/`min-h-[NNpx]`/`h-row-*` — a altura da célula vem do CSS, não de classe. */
const CELL_HEIGHT = /(?<![\w-])(?:min-)?h-(?:\[\d+px\]|row-[a-z0-9-]+)(?![\w-])/u;

interface AdminSource {
  readonly file: string;
  readonly source: string;
}

interface CellUsage {
  readonly file: string;
  readonly line: number;
  readonly tag: string;
  readonly className: string;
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
 * Devolve o corpo do primeiro bloco CSS cujo seletor é exatamente `selector` (sem aninhamento).
 *
 * @param selector Seletor como aparece no CSS (ex.: `.jp-admin-studio .jp-table-wrap tbody td`).
 * @returns Texto entre `{` e `}` do bloco, ou string vazia quando o seletor não existe.
 * @throws Nunca lança.
 * @example
 * cssRuleBody(".jp-table-wrap thead th").includes("position: sticky"); // => true
 */
function cssRuleBody(selector: string): string {
  const start = globalsCss.indexOf(`${selector} {`);
  if (start < 0) return "";
  const open = globalsCss.indexOf("{", start);
  const close = globalsCss.indexOf("}", open);
  if (open < 0 || close < 0) return "";
  return globalsCss.slice(open + 1, close);
}

/**
 * Lê um atributo JSX textual (string literal, template sem interpolação ou expressão simples).
 *
 * @param attrs Atributos do elemento JSX (`openingElement.attributes` ou `attributes`).
 * @param name Nome do atributo (`className`, `data-density`, …).
 * @param sf SourceFile para recuperar o texto de expressões não literais.
 * @returns O valor textual do atributo ou `null` quando ausente.
 * @throws Nunca lança.
 * @example
 * // <td className="px-4 py-3"> → "px-4 py-3"
 */
function readTextAttr(attrs: ts.JsxAttributes, name: string, sf: ts.SourceFile): string | null {
  for (const prop of attrs.properties) {
    if (!ts.isJsxAttribute(prop)) continue;
    if (prop.name.getText(sf) !== name) continue;
    const init = prop.initializer;
    if (!init) return "";
    if (ts.isStringLiteral(init)) return init.text;
    if (ts.isJsxExpression(init) && init.expression) {
      if (ts.isNoSubstitutionTemplateLiteral(init.expression)) return init.expression.text;
      return init.expression.getText(sf);
    }
    return init.getText(sf);
  }
  return null;
}

/**
 * Coleta todo `<td>`/`<th>` (nunca `<thead>`) dos componentes do Estúdio, com arquivo, linha e
 * `className`.
 *
 * @returns Lista de células encontradas (pode ser vazia se não houver tabela).
 * @throws Erro de parse do TypeScript se um arquivo não for TSX válido.
 * @example
 * collectCells().filter((c) => VERTICAL_PADDING.test(c.className)); // => [] (após UX-05)
 */
function collectCells(): CellUsage[] {
  const cells: CellUsage[] = [];
  for (const { file, source } of collectAdminSources()) {
    if (!source.includes("<table")) continue;
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node): void => {
      const opening =
        ts.isJsxElement(node)
          ? node.openingElement
          : ts.isJsxSelfClosingElement(node)
            ? node
            : null;
      if (opening) {
        const tag = opening.tagName.getText(sf);
        if (tag === "td" || tag === "th") {
          cells.push({
            file,
            line: sf.getLineAndCharacterOfPosition(opening.getStart(sf)).line + 1,
            tag,
            className: readTextAttr(opening.attributes, "className", sf) ?? "",
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return cells;
}

/**
 * Coleta os `<select>` de um arquivo TSX com arquivo, linha, `className` e `aria-label`.
 *
 * @param file Caminho relativo para o relatório de falha.
 * @param source Conteúdo textual do arquivo TSX.
 * @returns Lista de selects (linha, classe e rótulo acessível) na ordem de aparição.
 * @throws Erro de parse do TypeScript se o conteúdo não for TSX válido.
 * @example
 * collectSelects("AdminTeamClient.tsx", source).filter((s) => s.ariaLabel.includes("roleChangeLabel"));
 */
function collectSelects(
  file: string,
  source: string,
): ReadonlyArray<{
  readonly file: string;
  readonly line: number;
  readonly className: string;
  readonly ariaLabel: string;
}> {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: { file: string; line: number; className: string; ariaLabel: string }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      if (opening.tagName.getText(sf) === "select") {
        found.push({
          file,
          line: sf.getLineAndCharacterOfPosition(opening.getStart(sf)).line + 1,
          className: readTextAttr(opening.attributes, "className", sf) ?? "",
          ariaLabel: readTextAttr(opening.attributes, "aria-label", sf) ?? "",
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe("UX-05 — tokens de densidade de tabela (FR-001)", () => {
  // FR-001
  it("tokens.css declara exatamente 2 tokens --spacing-row-* (comfortable 44 · header 48)", () => {
    const declared = [...tokensCss.matchAll(/--spacing-row-([a-z0-9-]+)\s*:\s*([^;]+);/gu)].map(
      (match) => [match[1] ?? "", (match[2] ?? "").trim()],
    );

    expect(declared, "um terceiro token --spacing-row-* (ex.: compact) reprova a guarda").toHaveLength(2);
    expect(declared).toEqual(ROW_TOKENS);

    const comfortablePx = Number.parseInt(
      declared.find(([name]) => name === "comfortable")?.[1] ?? "",
      10,
    );
    expect(Number.isNaN(comfortablePx), "valor px inválido em --spacing-row-comfortable").toBe(false);
    expect(comfortablePx).toBeGreaterThanOrEqual(COMFORTABLE_RANGE.min);
    expect(comfortablePx).toBeLessThanOrEqual(COMFORTABLE_RANGE.max);
  });

  // FR-001
  it("design-system.md documenta os 2 tokens e os utilitários h-row-*", () => {
    for (const [name] of ROW_TOKENS) {
      expect(designSystem, `--spacing-row-${name}`).toContain(`--spacing-row-${name}`);
      expect(designSystem, `h-row-${name}`).toContain(`h-row-${name}`);
    }
  });
});

describe("UX-05 — densidade única no CSS compartilhado (FR-002)", () => {
  // FR-002
  it("thead th usa height var(--spacing-row-header) e padding-block 0 (cabeçalho 48px)", () => {
    const body = cssRuleBody(".jp-admin-studio .jp-table-wrap thead th");
    expect(body, "bloco .jp-admin-studio .jp-table-wrap thead th ausente em globals.css").not.toBe("");
    expect(body).toMatch(/height:\s*var\(--spacing-row-header\);/u);
    expect(body).toMatch(/padding-block:\s*0;/u);
    expect(body).not.toMatch(/height:\s*\d+px/u);
  });

  // FR-002
  it("tbody td usa height var(--spacing-row-comfortable) e padding-block 0 (linha 44px)", () => {
    const body = cssRuleBody(".jp-admin-studio .jp-table-wrap tbody td");
    expect(body, "bloco .jp-admin-studio .jp-table-wrap tbody td ausente em globals.css").not.toBe("");
    expect(body).toMatch(/height:\s*var\(--spacing-row-comfortable\);/u);
    expect(body).toMatch(/padding-block:\s*0;/u);
    expect(body).not.toMatch(/height:\s*\d+px/u);
  });

  // FR-002
  it("o cabeçalho sticky do contêiner .jp-table-wrap continua declarado", () => {
    const body = cssRuleBody(".jp-table-wrap thead th");
    expect(body).toMatch(/position:\s*sticky;/u);
  });
});

describe("UX-05 — células sem espaçamento vertical nem altura própria (FR-003)", () => {
  // FR-003
  it("nenhum <td>/<th> do Estúdio usa py-*/pt-*/pb-* (o respiro vertical vem do token)", () => {
    const offenders = collectCells()
      .filter((cell) => VERTICAL_PADDING.test(cell.className))
      .map((cell) => `${cell.file}:${cell.line}: <${cell.tag} className="${cell.className}">`);
    expect(offenders).toEqual([]);
  });

  // FR-003
  it("nenhum <td>/<th> do Estúdio fixa altura (h-[NNpx] · min-h-[NNpx] · h-row-*)", () => {
    const offenders = collectCells()
      .filter((cell) => CELL_HEIGHT.test(cell.className))
      .map((cell) => `${cell.file}:${cell.line}: <${cell.tag} className="${cell.className}">`);
    expect(offenders).toEqual([]);
  });

  // FR-003
  it("a guarda analisa as tabelas do Estúdio (≥ 140 células em ≥ 13 arquivos)", () => {
    const cells = collectCells();
    expect(cells.length).toBeGreaterThanOrEqual(140);
    expect(new Set(cells.map((cell) => cell.file)).size).toBeGreaterThanOrEqual(13);
  });

  // FR-003
  it("o select de papel de Usuários usa controle md (40px) e cabe na linha de 44px", () => {
    const file = "src/components/admin/team/AdminTeamClient.tsx";
    const source = readFileSync(join(ROOT, file), "utf8");
    const selects = collectSelects(file, source).filter(
      (select) => select.ariaLabel.includes("roleChangeLabel") && select.className.includes("jp-input"),
    );
    expect(selects.length, "select .jp-input do papel ausente em AdminTeamClient").toBe(1);
    const cls = selects[0]!.className;
    expect(cls, "select de papel sem h-control-md (40px)").toMatch(/(?<![\w-])h-control-md(?![\w-])/u);
    expect(cls, "select de papel sem py-0 (padding vertical do .jp-input estouraria 40px)").toMatch(
      /(?<![\w-])py-0(?![\w-])/u,
    );
  });
});

describe("UX-05 — guarda de ratchet (FR-004)", () => {
  // FR-004
  it("a guarda reprova célula com py-*/pt-*/pb-* ou altura, e aceita célula só com px-4", () => {
    for (const offender of [
      "px-4 py-3",
      "px-4 py-2.5 font-semibold",
      "px-4 pt-2",
      "px-4 pb-1.5",
      "px-4 h-[44px]",
      "px-4 min-h-[44px]",
      "px-4 h-row-comfortable",
    ]) {
      expect(
        VERTICAL_PADDING.test(offender) || CELL_HEIGHT.test(offender),
        `classe deveria reprovar: ${offender}`,
      ).toBe(true);
    }
    for (const allowed of ["px-4", "px-4 font-semibold", "px-4 align-top", "px-4 tabular-nums"]) {
      expect(VERTICAL_PADDING.test(allowed), `py/pt/pb em: ${allowed}`).toBe(false);
      expect(CELL_HEIGHT.test(allowed), `altura em: ${allowed}`).toBe(false);
    }
  });
});
