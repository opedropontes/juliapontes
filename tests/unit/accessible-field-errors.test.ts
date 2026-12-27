import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { buildDescribedBy, nextInvalidFields } from "@/components/ui/use-field-validation";

/**
 * Regressão da issue #43 (Squad Audit ui-ux #3/#4):
 * - 19/20 `FieldError` sem `aria-describedby`/`aria-invalid` (só `:user-invalid` via CSS);
 * - contraste do tema Escuro no `SegmentedControl` (`text-white` sobre `--admin-positive` = 2.10:1)
 *   e no `AdminStudioFrame` (`text-white` sobre `--admin-alert` = 2.34:1);
 * - ausência de scans axe em `data-theme="escuro"` e `data-theme="sepia"`.
 */

const SRC_ROOT = resolve(process.cwd(), "src");

interface JsxAttrValue {
  readonly text: string;
  readonly dynamic: boolean;
}

interface FieldNodeInfo {
  readonly tag: string;
  readonly attrs: ReadonlyMap<string, JsxAttrValue>;
}

interface FileAnalysis {
  readonly file: string;
  readonly source: string;
  readonly fieldErrors: ReadonlyArray<{ readonly id: string | null }>;
  readonly fields: ReadonlyArray<FieldNodeInfo>;
}

function readAttr(prop: ts.JsxAttribute, sf: ts.SourceFile): JsxAttrValue {
  const init = prop.initializer;
  if (!init) return { text: "", dynamic: false };
  if (ts.isStringLiteral(init)) return { text: init.text, dynamic: false };
  if (ts.isJsxExpression(init)) return { text: init.expression?.getText(sf) ?? "", dynamic: true };
  return { text: init.getText(sf), dynamic: true };
}

function analyzeFile(path: string): FileAnalysis {
  const source = readFileSync(path, "utf8");
  const sf = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fieldErrors: Array<{ id: string | null }> = [];
  const fields: FieldNodeInfo[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf);
      const attrs = new Map<string, JsxAttrValue>();
      for (const prop of node.attributes.properties) {
        if (!ts.isJsxAttribute(prop)) continue;
        attrs.set(prop.name.getText(sf), readAttr(prop, sf));
      }
      if (tag === "FieldError") {
        const idAttr = attrs.get("id");
        fieldErrors.push({
          id: idAttr && !idAttr.dynamic && idAttr.text.trim().length > 0 ? idAttr.text : null,
        });
      }
      if (attrs.has("aria-describedby") || attrs.has("aria-invalid")) {
        fields.push({ tag, attrs });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  return {
    file: relative(process.cwd(), path).replaceAll("\\", "/"),
    source,
    fieldErrors,
    fields,
  };
}

function collectTsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectTsxFiles(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

const analyzedFiles = collectTsxFiles(SRC_ROOT).map(analyzeFile);
const filesWithFieldError = analyzedFiles.filter((file) => file.fieldErrors.length > 0);

describe("FieldError acessível — aria-describedby + aria-invalid em todos os formulários", () => {
  it("cobre todos os formulários que renderizam FieldError", () => {
    const paths = filesWithFieldError.map((file) => file.file);
    for (const expected of [
      "src/components/admin/schedule/SchedulePolicyPanel.tsx",
      "src/components/admin/integrations/TutorAiDrawer.tsx",
      "src/components/ai-tutor/StudentTutorClient.tsx",
      "src/components/auth/LoginForm.tsx",
      "src/components/auth/PasswordResetClient.tsx",
      "src/components/auth/RegisterForm.tsx",
      "src/components/billing/CheckoutForm.tsx",
      "src/components/editorial/ContactForm.tsx",
      "src/components/lms/CourseWorkspaceClient.tsx",
    ]) {
      expect(paths, `formulário sem FieldError: ${expected}`).toContain(expected);
    }
  });

  it("todo FieldError tem id estático e está ligado a um campo com aria-describedby dinâmico + aria-invalid", () => {
    let checked = 0;
    for (const file of filesWithFieldError) {
      for (const error of file.fieldErrors) {
        expect(error.id, `${file.file}: <FieldError> sem id estático`).not.toBeNull();
        const errorId = error.id ?? "";
        const linked = file.fields.find((field) => {
          const describedBy = field.attrs.get("aria-describedby");
          const ariaInvalid = field.attrs.get("aria-invalid");
          return (
            describedBy?.dynamic === true &&
            describedBy.text.includes(errorId) &&
            ariaInvalid?.dynamic === true
          );
        });
        expect(
          linked,
          `${file.file}: ${errorId} sem campo ligado por aria-describedby dinâmico + aria-invalid`,
        ).toBeDefined();
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(20);
  });

  it("aria-invalid nunca é literal fixo — precisa refletir o estado de validação", () => {
    for (const file of filesWithFieldError) {
      for (const field of file.fields) {
        const ariaInvalid = field.attrs.get("aria-invalid");
        if (!ariaInvalid) continue;
        const text = ariaInvalid.text.trim();
        expect(
          ["true", '"true"', "false", '"false"'].includes(text),
          `${file.file}: aria-invalid fixo em <${field.tag}>`,
        ).toBe(false);
      }
    }
  });

  it("todo campo que referencia um id de erro em aria-describedby também expõe aria-invalid dinâmico", () => {
    for (const file of filesWithFieldError) {
      for (const field of file.fields) {
        const describedBy = field.attrs.get("aria-describedby");
        if (!describedBy || !/-error\b/.test(describedBy.text)) continue;
        expect(
          field.attrs.get("aria-invalid")?.dynamic,
          `${file.file}: <${field.tag}> referencia erro em aria-describedby sem aria-invalid`,
        ).toBe(true);
      }
    }
  });

  it("FieldError exige id no contrato de props e documenta o pareamento acessível", () => {
    const fieldError = readFileSync(
      resolve(process.cwd(), "src/components/ui/FieldError.tsx"),
      "utf8",
    );
    expect(fieldError).toMatch(/readonly id: string;/);
    expect(fieldError).toContain("aria-describedby");
    expect(fieldError).toContain("aria-invalid");
    expect(fieldError).toContain("@example");
  });
});

describe("useFieldValidation — helpers puros de estado acessível", () => {
  it("buildDescribedBy combina hint e id do erro somente quando o campo está inválido", () => {
    expect(buildDescribedBy(false, "campo-error", "campo-hint")).toBe("campo-hint");
    expect(buildDescribedBy(true, "campo-error", "campo-hint")).toBe("campo-hint campo-error");
    expect(buildDescribedBy(false, "campo-error", "campo-hint", "campo-aviso")).toBe(
      "campo-hint campo-aviso",
    );
    expect(buildDescribedBy(true, "campo-error", "campo-hint", "campo-aviso")).toBe(
      "campo-hint campo-error campo-aviso",
    );
    expect(buildDescribedBy(false, "campo-error")).toBeUndefined();
    expect(buildDescribedBy(true, "campo-error")).toBe("campo-error");
    expect(buildDescribedBy(true, "campo-error", "   ")).toBe("campo-error");
  });

  it("nextInvalidFields preserva a referência sem mudança e cria novo conjunto quando muda", () => {
    const empty: ReadonlySet<string> = new Set();
    expect(nextInvalidFields(empty, "campo", false)).toBe(empty);

    const withField = nextInvalidFields(empty, "campo", true);
    expect(withField).not.toBe(empty);
    expect([...withField]).toEqual(["campo"]);
    expect(nextInvalidFields(withField, "campo", true)).toBe(withField);

    const cleared = nextInvalidFields(withField, "campo", false);
    expect(cleared.has("campo")).toBe(false);
    expect(withField.has("campo")).toBe(true);
  });
});

function relativeLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(foreground: string, background: string): number {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function readAdminThemeTokens(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  expect(start, `seletor ausente em docs/design/tokens.css: ${selector}`).toBeGreaterThanOrEqual(0);
  const block = css.slice(start, css.indexOf("}", start));
  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    const [, name, value] = match;
    if (name && value) tokens[name] = value.toUpperCase();
  }
  return tokens;
}

describe("Contraste do tema Escuro no Estúdio Administrativo (≥ 4.5:1)", () => {
  // Issue #51: a identidade "Caderno Modular" (--admin-*) vive na fonte única docs/design/tokens.css.
  const css = readFileSync(resolve(process.cwd(), "docs/design/tokens.css"), "utf8");
  const THEME_BLOCKS = [
    { name: "claro", selector: ".jp-admin-studio {" },
    { name: "sepia", selector: ':root[data-theme="sepia"] .jp-admin-studio {' },
    { name: "escuro", selector: ':root[data-theme="escuro"] .jp-admin-studio {' },
    { name: "sistema-escuro", selector: ":root:not([data-theme]) .jp-admin-studio {" },
  ] as const;

  it("--admin-on-accent tem contraste AA sobre --admin-positive e --admin-alert em todos os temas", () => {
    for (const theme of THEME_BLOCKS) {
      const tokens = readAdminThemeTokens(css, theme.selector);
      const onAccent = tokens["admin-on-accent"];
      const positive = tokens["admin-positive"];
      const alert = tokens["admin-alert"];
      expect(onAccent, `${theme.name}: --admin-on-accent ausente`).toBeTruthy();
      expect(positive, `${theme.name}: --admin-positive ausente`).toBeTruthy();
      expect(alert, `${theme.name}: --admin-alert ausente`).toBeTruthy();

      expect(
        contrastRatio(onAccent ?? "", positive ?? ""),
        `${theme.name}: --admin-on-accent sobre --admin-positive`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(onAccent ?? "", alert ?? ""),
        `${theme.name}: --admin-on-accent sobre --admin-alert`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("SegmentedControl e AdminStudioFrame usam text-[var(--admin-on-accent)] no acento e não text-white", () => {
    const segmented = readFileSync(
      resolve(process.cwd(), "src/components/admin/ui/SegmentedControl.tsx"),
      "utf8",
    );
    expect(segmented).toContain("bg-[var(--admin-positive)] text-[var(--admin-on-accent)]");
    expect(segmented).not.toMatch(/\btext-white\b/);

    const frame = readFileSync(
      resolve(process.cwd(), "src/components/admin/ui/AdminStudioFrame.tsx"),
      "utf8",
    );
    expect(frame).toContain("bg-[var(--admin-alert)] text-[var(--admin-on-accent)]");
    expect(frame).not.toMatch(/\btext-white\b/);
  });
});

describe("Scans axe nos 3 temas (Claro, Escuro e Sépia)", () => {
  const readE2e = (name: string): string =>
    readFileSync(resolve(process.cwd(), "tests/e2e", name), "utf8");

  it("helper compartilhado roda AxeBuilder em data-theme claro, escuro e sepia (moderate+)", () => {
    const helper = readE2e("a11y-themes.ts");
    expect(helper).toContain('["claro", "escuro", "sepia"]');
    expect(helper).toContain("new AxeBuilder({ page }).analyze()");
    expect(helper).toContain("data-theme");
    expect(helper).toContain("moderate");
  });

  it("smoke E2E audita /pt nos 3 temas alternando o tema real da UI", () => {
    const smoke = readE2e("smoke.spec.ts");
    expect(smoke).toContain("THEME_AXE_SCAN_TARGETS");
    expect(smoke).toContain('toHaveAttribute("data-theme"');
    expect(smoke).toMatch(/new AxeBuilder\(\{ page \}\)\.analyze\(\)/);
  });

  it("admin-studio E2E roda scans temáticos (claro, escuro e sepia) nas telas do Caderno Modular", () => {
    const adminStudio = readE2e("admin-studio.spec.ts");
    expect(adminStudio).toContain("expectAxeCleanInThemes(page)");
    expect(adminStudio).toContain("a11y-themes");
  });
});
