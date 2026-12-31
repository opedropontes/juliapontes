// Spec: docs/specs/0012-ux-15-hierarquia-titulos.md
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Guarda de hierarquia de títulos de seção do Estúdio (issue #150 · auditoria UX v3, §3 UX-15):
 * nenhum `h1`–`h6` de `src/components/admin/**` pode usar `text-meta` (12px — tamanho de rótulo,
 * chip e metadado) e toda heading visível declara um token da escala de títulos do DS
 * (`text-body` 14px, `text-block` 18px, `text-reading` 18px, `text-section` 28px ou `text-display`
 * 40px). Headings `visually-hidden` (sr-only) são isentas de token.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const ADMIN_COMPONENTS = join(ROOT, "src/components/admin");
const designSystem = readFileSync(join(ROOT, "docs/design/design-system.md"), "utf8");
const commercialE2e = readFileSync(join(ROOT, "tests/e2e/admin-commercial.spec.ts"), "utf8");
const uiuxAuditE2e = readFileSync(join(ROOT, "tests/e2e/admin-uiux-screens.spec.ts"), "utf8");

/** `text-meta` como token base (aceita variante `md:text-meta`) — proibido em heading. */
const META_TEXT = /(?<![\w-])(?:(?:[a-z][a-z-]*:)+)?text-meta(?![\w-])/u;

/** Token de título da escala fechada do DS §3 (14px ou maior). */
const HEADING_SCALE =
  /(?<![\w-])(?:(?:[a-z][a-z-]*:)+)?text-(?:body|block|reading|section|display)(?![\w-])/u;

/** Classe sr-only que isenta a heading de token (título invisível não é caption visual). */
const VISUALLY_HIDDEN = /(?<![\w-])visually-hidden(?![\w-])/u;

/**
 * Regra da guarda para uma string de classes de heading.
 *
 * @param className Classe Tailwind da heading (constantes já resolvidas).
 * @returns `true` quando a heading está na escala do DS e não usa `text-meta`.
 * @throws Nunca lança.
 * @example
 * isHeadingOnScale("text-body font-semibold text-[var(--admin-text)]"); // => true
 * isHeadingOnScale("text-meta font-semibold");                          // => false
 */
function isHeadingOnScale(className: string): boolean {
  if (META_TEXT.test(className)) return false;
  return HEADING_SCALE.test(className);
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
 * literalText(node); // => "h-6 w-6" (a partir do nó StringLiteral)
 */
function literalText(node: ts.Expression): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isParenthesizedExpression(node)) return literalText(node.expression);
  return null;
}

/**
 * Mapa `nome → texto` das constantes de string declaradas no arquivo.
 *
 * @param sf SourceFile do arquivo TSX.
 * @returns Constantes de string literal do arquivo (vazio se não houver).
 * @throws Nunca lança.
 * @example
 * fileStringConstants(sf).get("H3_CLASS"); // => "text-body font-semibold"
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
 * Lê um atributo textual (`className`, `id`, …), resolvendo `{CONST}` para a constante de string
 * do próprio arquivo.
 *
 * @param attrs Atributos do elemento JSX (`opening.attributes`).
 * @param name Nome do atributo (`className`, `id`, …).
 * @param sf SourceFile para recuperar o texto de expressões não literais.
 * @param constants Constantes de string do arquivo (`fileStringConstants`).
 * @returns O valor textual do atributo ou `null` quando ausente.
 * @throws Nunca lança.
 * @example
 * // <h3 className={H3_CLASS} /> → "text-body font-semibold"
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

interface HeadingElement {
  readonly file: string;
  readonly line: number;
  readonly tag: string;
  readonly className: string;
  readonly id: string | null;
}

/**
 * Coleta todas as headings (`h1`–`h6`) dos componentes do Estúdio com arquivo, linha e `className`.
 *
 * @returns Lista de headings encontradas em `src/components/admin/**`.
 * @throws Erro de parse do TypeScript se um arquivo não for TSX válido.
 * @example
 * collectHeadings().filter((h) => META_TEXT.test(h.className)); // => [] depois da UX-15
 */
function collectHeadings(): HeadingElement[] {
  const found: HeadingElement[] = [];
  for (const { file, source } of collectAdminSources()) {
    if (!/<h[1-6][\s>]/u.test(source)) continue;
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const constants = fileStringConstants(sf);
    const visit = (node: ts.Node): void => {
      const opening: ts.JsxOpeningElement | ts.JsxSelfClosingElement | null = ts.isJsxElement(node)
        ? node.openingElement
        : ts.isJsxSelfClosingElement(node)
          ? node
          : null;
      const tag = opening?.tagName.getText(sf) ?? "";
      if (opening && /^h[1-6]$/u.test(tag)) {
        found.push({
          file,
          line: sf.getLineAndCharacterOfPosition(opening.getStart(sf)).line + 1,
          tag,
          className: readTextAttr(opening.attributes, "className", sf, constants) ?? "",
          id: readTextAttr(opening.attributes, "id", sf, constants),
        });
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return found;
}

/** Headings de um arquivo pelo sufixo do caminho. */
function headingsOf(headings: readonly HeadingElement[], file: string): HeadingElement[] {
  return headings.filter((h) => h.file.endsWith(`/${file}`));
}

const HEADINGS = collectHeadings();

describe("UX-15 — nenhuma heading do Estúdio em text-meta (FR-001)", () => {
  // FR-001
  it("classificador aceita text-body/block/reading/section/display e reprova text-meta (inclusive em variante)", () => {
    for (const ok of [
      "text-body font-semibold text-[var(--admin-text)]",
      "text-block font-semibold",
      "font-serif text-reading",
      "text-section font-semibold",
      "text-display",
      "sm:text-body font-semibold",
    ]) {
      expect(isHeadingOnScale(ok), `deveria aceitar: ${ok}`).toBe(true);
    }
    for (const bad of [
      "text-meta font-semibold text-[var(--admin-text)]",
      "text-meta font-semibold uppercase tracking-wide text-[var(--admin-text-muted)]",
      "md:text-meta font-semibold",
      "font-semibold text-[var(--admin-text)]",
      "",
    ]) {
      expect(isHeadingOnScale(bad), `deveria reprovar: ${bad}`).toBe(false);
    }
    expect(VISUALLY_HIDDEN.test("visually-hidden")).toBe(true);
    expect(VISUALLY_HIDDEN.test("text-block font-semibold")).toBe(false);
  });

  // FR-001
  it("nenhum h1–h6 de src/components/admin/** usa text-meta e toda heading visível tem token da escala", () => {
    const offenders = HEADINGS.filter(
      (h) => !VISUALLY_HIDDEN.test(h.className) && !isHeadingOnScale(h.className),
    ).map((h) => `${h.file}:${h.line}: <${h.tag} className="${h.className}">`);
    expect(
      offenders,
      "títulos de seção em text-meta (12px) ou sem token da escala (use text-body font-semibold)",
    ).toEqual([]);
  });

  // FR-001
  it("varre as headings do Estúdio (≥ 50) incluindo os 9 arquivos corrigidos", () => {
    expect(HEADINGS.length).toBeGreaterThanOrEqual(50);
    for (const file of [
      "commercial/reports/ReportsSalesTable.tsx",
      "commercial/reports/ReportsRevenueChart.tsx",
      "commercial/reports/ReportsAbcTable.tsx",
      "commercial/reports/ReportsSubscriptionsSummary.tsx",
      "teaching/FormationCoursesEditor.tsx",
      "teaching/ModuleCoursesEditor.tsx",
      "teaching/ModuleLessonsEditor.tsx",
      "clients/ClientDetailDrawer.tsx",
      "commercial/leads/LeadDrawer.tsx",
    ]) {
      expect(headingsOf(HEADINGS, file).length, `${file} sem headings na varredura`).toBeGreaterThan(0);
    }
  });
});

describe("UX-15 — relatórios com h3 de seção em text-body font-semibold (FR-002)", () => {
  const reportsFiles = [
    "commercial/reports/ReportsSalesTable.tsx",
    "commercial/reports/ReportsRevenueChart.tsx",
    "commercial/reports/ReportsAbcTable.tsx",
    "commercial/reports/ReportsSubscriptionsSummary.tsx",
  ] as const;

  // FR-002
  it.each(reportsFiles)("%s não tem h3 em text-meta e usa text-body font-semibold", (file) => {
    const h3s = headingsOf(HEADINGS, file).filter((h) => h.tag === "h3");
    expect(h3s.length).toBeGreaterThan(0);
    for (const h3 of h3s) {
      expect(META_TEXT.test(h3.className), `${h3.file}:${h3.line} ainda em text-meta`).toBe(false);
      expect(h3.className, `${h3.file}:${h3.line} sem text-body`).toMatch(
        /(?<![\w-])text-body(?![\w-])/u,
      );
      expect(h3.className, `${h3.file}:${h3.line} sem font-semibold`).toMatch(
        /(?<![\w-])font-semibold(?![\w-])/u,
      );
    }
  });

  // FR-002
  it("preserva caption sr-only, aria-label da região e link de export CSV", () => {
    const sales = collectAdminSources().find((s) =>
      s.file.endsWith("ReportsSalesTable.tsx"),
    )?.source;
    expect(sales).toContain('caption className="visually-hidden"');
    expect(sales).toContain('aria-label={t("adminStudio.reports.salesTitle")}');
    expect(sales).toContain("download");
  });
});

describe("UX-15 — editores de Ensino com h3 em text-body font-semibold (FR-003)", () => {
  const teachingFiles = [
    "teaching/FormationCoursesEditor.tsx",
    "teaching/ModuleCoursesEditor.tsx",
    "teaching/ModuleLessonsEditor.tsx",
  ] as const;

  // FR-003
  it.each(teachingFiles)("%s usa text-body font-semibold no h3 e mantém aria-label da section", (file) => {
    const h3s = headingsOf(HEADINGS, file).filter((h) => h.tag === "h3");
    expect(h3s.length).toBeGreaterThan(0);
    for (const h3 of h3s) {
      expect(isHeadingOnScale(h3.className), `${h3.file}:${h3.line} fora da escala`).toBe(true);
      expect(h3.className).toMatch(/(?<![\w-])text-body(?![\w-])/u);
      expect(h3.className).toMatch(/(?<![\w-])font-semibold(?![\w-])/u);
    }
    const source = collectAdminSources().find((s) => s.file.endsWith(file))?.source ?? "";
    expect(source).toContain("aria-label={`${t(");
  });
});

describe("UX-15 — drawers com títulos de seção legíveis (FR-004)", () => {
  // FR-004
  it("ClientDetailDrawer: 4 h3 em text-body font-semibold, sem uppercase/tracking/muted, ids preservados", () => {
    const h3s = headingsOf(HEADINGS, "clients/ClientDetailDrawer.tsx").filter((h) => h.tag === "h3");
    expect(h3s.length).toBeGreaterThanOrEqual(4);
    for (const h3 of h3s) {
      expect(isHeadingOnScale(h3.className), `${h3.file}:${h3.line} fora da escala`).toBe(true);
      expect(h3.className, `${h3.file}:${h3.line} com uppercase`).not.toMatch(
        /(?<![\w-])uppercase(?![\w-])/u,
      );
      expect(h3.className, `${h3.file}:${h3.line} com tracking`).not.toMatch(
        /(?<![\w-])tracking-/u,
      );
      expect(h3.className, `${h3.file}:${h3.line} muted`).not.toContain("--admin-text-muted");
    }
    const ids = h3s.map((h3) => h3.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "client-detail-profile",
        "client-detail-access",
        "client-detail-grant",
        "client-detail-orders",
      ]),
    );
  });

  // FR-004
  it("LeadDrawer: 5 h3 em text-body font-semibold, sem uppercase/tracking/muted", () => {
    const h3s = headingsOf(HEADINGS, "commercial/leads/LeadDrawer.tsx").filter((h) => h.tag === "h3");
    expect(h3s.length).toBeGreaterThanOrEqual(5);
    for (const h3 of h3s) {
      expect(isHeadingOnScale(h3.className), `${h3.file}:${h3.line} fora da escala`).toBe(true);
      expect(h3.className, `${h3.file}:${h3.line} com uppercase`).not.toMatch(
        /(?<![\w-])uppercase(?![\w-])/u,
      );
      expect(h3.className, `${h3.file}:${h3.line} com tracking`).not.toMatch(
        /(?<![\w-])tracking-/u,
      );
      expect(h3.className, `${h3.file}:${h3.line} muted`).not.toContain("--admin-text-muted");
    }
  });
});

describe("UX-15 — DS §3 e prova de runtime (FR-005, FR-006)", () => {
  // FR-005
  it("design-system.md §3 registra a hierarquia de títulos e a guarda", () => {
    expect(designSystem).toContain("UX-15");
    expect(designSystem).toContain("text-meta");
    expect(designSystem).toContain("text-body font-semibold");
    expect(designSystem).toContain("admin-heading-hierarchy-guard.test.ts");
  });

  // FR-006
  it("e2e admin-commercial mede font-size ≥ 14px em todo h2/h3 de /admin/relatorios e a auditoria coleta metaHeadings", () => {
    expect(commercialE2e).toContain("main h2, main h3");
    expect(commercialE2e).toContain("fontSize < 14");
    expect(uiuxAuditE2e).toContain("metaHeadings");
    expect(uiuxAuditE2e).toContain("fontSize < 14");
  });
});
