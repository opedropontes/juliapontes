import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Guarda de acessibilidade residual (issue #52 — Squad Audit 26/12, ui-ux #8/#9/#10):
 * - `::placeholder` com `--color-secondary` (opacidade 1) e contraste AA nos 3 temas e no Estúdio;
 * - todo `<th>` com `scope="col"` e toda `<table>` com `<caption>` (visually-hidden);
 * - `role="tab"` com `aria-controls` + `aria-selected` dentro de `tablist` e `role="tabpanel"`
 *   controlado por `role="tab"` (UX-21: nenhum `tabpanel` órfão; controles de idioma usam
 *   `aria-pressed`);
 * - nenhum `<h1>` dentro de `<dialog>` (títulos de diálogo são `<h2>`);
 * - alvos de toque ≥ 24px (header, footer, pills e botões de tema);
 * - Playwright com projeto mobile, scans axe nos 3 temas e falha também para `moderate`.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const SRC_DIR = join(ROOT, "src");
const E2E_DIR = join(ROOT, "tests/e2e");
const GLOBALS_CSS = join(SRC_DIR, "app/globals.css");
const TOKENS_CSS = join(ROOT, "docs/design/tokens.css");

function collectFiles(dir: string, extension: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectFiles(full, extension);
    return entry.name.endsWith(extension) ? [full] : [];
  });
}

interface CssBlock {
  readonly selector: string;
  readonly vars: ReadonlyMap<string, string>;
}

/**
 * Lê um CSS simples (sem aninhamento de declarações) e devolve cada bloco `{ selector, vars }`.
 *
 * @param css Conteúdo textual do arquivo CSS (comentários `/* ... *\/` são ignorados).
 * @returns Lista de blocos na ordem em que aparecem (o seletor é o prelúdio imediato do bloco).
 * @throws Nunca lança — entradas malformadas apenas geram menos blocos/declarações.
 *
 * @example
 * parseCssBlocks(":root { --color-primary: #111; }")[0]?.vars.get("--color-primary"); // "#111"
 */
function parseCssBlocks(css: string): CssBlock[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//gu, "");
  const blocks: CssBlock[] = [];
  const stack: CssBlock[] = [];
  let buffer = "";

  const flush = (terminator: "{" | ";"): void => {
    const statement = buffer.trim();
    buffer = "";
    if (terminator === "{" ) {
      const block: CssBlock = { selector: statement, vars: new Map<string, string>() };
      stack.push(block);
      blocks.push(block);
      return;
    }
    const current = stack[stack.length - 1];
    if (!current || !statement.startsWith("--")) return;
    const colon = statement.indexOf(":");
    if (colon <= 0) return;
    (current.vars as Map<string, string>).set(
      statement.slice(0, colon).trim(),
      statement.slice(colon + 1).trim(),
    );
  };

  for (const ch of clean) {
    if (ch === "{") flush("{");
    else if (ch === "}") {
      flush(";");
      stack.pop();
    } else if (ch === ";") flush(";");
    else buffer += ch;
  }
  return blocks;
}

function hexToLuminance(hex: string): number {
  const normalized = hex.trim().replace(/^#/u, "");
  expect(normalized, `cor hex inválida: ${hex}`).toMatch(/^[0-9a-fA-F]{6}$/u);
  const channels = [0, 2, 4].map((start) => Number.parseInt(normalized.slice(start, start + 2), 16) / 255);
  const linear = channels.map((value) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

/**
 * Razão de contraste WCAG entre duas cores hexadecimais de 6 dígitos.
 *
 * @param foreground Cor do texto (`#RRGGBB`).
 * @param background Cor de fundo (`#RRGGBB`).
 * @returns Razão entre 1 e 21 (ex.: 7.5 para AAA).
 * @throws Se alguma cor não estiver no formato `#RRGGBB`.
 *
 * @example
 * contrastRatio("#595147", "#FCFBF7"); // ~7.53
 */
function contrastRatio(foreground: string, background: string): number {
  const a = hexToLuminance(foreground);
  const b = hexToLuminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

interface JsxElementInfo {
  readonly tag: string;
  readonly attrs: ReadonlyMap<string, string>;
  readonly opening: ts.JsxOpeningElement | ts.JsxSelfClosingElement;
  readonly element: ts.JsxElement | null;
}

function readAttrs(attrs: ts.JsxAttributes, sf: ts.SourceFile): Map<string, string> {
  const out = new Map<string, string>();
  for (const prop of attrs.properties) {
    if (!ts.isJsxAttribute(prop)) continue;
    const name = prop.name.getText(sf);
    const init = prop.initializer;
    if (!init) out.set(name, "");
    else if (ts.isStringLiteral(init)) out.set(name, init.text);
    else if (ts.isJsxExpression(init) && init.expression) out.set(name, init.expression.getText(sf));
    else out.set(name, init.getText(sf));
  }
  return out;
}

function collectJsx(sf: ts.SourceFile): JsxElementInfo[] {
  const out: JsxElementInfo[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node)) {
      out.push({
        tag: node.openingElement.tagName.getText(sf),
        attrs: readAttrs(node.openingElement.attributes, sf),
        opening: node.openingElement,
        element: node,
      });
    } else if (ts.isJsxSelfClosingElement(node)) {
      out.push({
        tag: node.tagName.getText(sf),
        attrs: readAttrs(node.attributes, sf),
        opening: node,
        element: null,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

interface ParsedFile {
  readonly abs: string;
  readonly relative: string;
  readonly sf: ts.SourceFile;
  readonly elements: readonly JsxElementInfo[];
}

const parsedFiles: readonly ParsedFile[] = collectFiles(SRC_DIR, ".tsx").map((abs) => {
  const source = readFileSync(abs, "utf8");
  const sf = ts.createSourceFile(abs, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  return {
    abs,
    relative: relative(ROOT, abs).replaceAll("\\", "/"),
    sf,
    elements: collectJsx(sf),
  };
});

function byRelative(path: string): ParsedFile {
  const found = parsedFiles.find((file) => file.relative === path);
  expect(found, `arquivo não analisado: ${path}`).toBeDefined();
  return found!;
}

/** `true` quando `candidate` está contido (em qualquer profundidade) em `ancestor`. */
function contains(ancestor: JsxElementInfo, candidate: JsxElementInfo): boolean {
  if (!ancestor.element || ancestor === candidate) return false;
  let current: ts.Node | undefined = candidate.opening.parent;
  while (current) {
    if (current === ancestor.element) return true;
    current = current.parent;
  }
  return false;
}

describe("A11y residual (issue #52)", () => {
  describe("placeholder acessível", () => {
    it("globals.css declara ::placeholder com --color-secondary e opacidade 1", () => {
      const css = readFileSync(GLOBALS_CSS, "utf8");
      const rule = /::placeholder\s*\{([^}]*)\}/u.exec(css);
      expect(rule, "globals.css deve declarar a regra ::placeholder").not.toBeNull();
      expect(rule?.[1]).toMatch(/color:\s*var\(--color-secondary\)/u);
      expect(rule?.[1]).toMatch(/opacity:\s*1\b/u);
    });

    it("nenhum .tsx sobrescreve placeholder com utilitário de opacidade", () => {
      const offenders = parsedFiles
        .filter((file) => /placeholder:text-/u.test(readFileSync(file.abs, "utf8")))
        .map((file) => file.relative);
      expect(offenders, "usar a regra global ::placeholder (sem placeholder:*/70)").toEqual([]);
    });

    it("contraste do placeholder >= 4.5:1 nos 3 temas e no Estúdio Admin", () => {
      const blocks = parseCssBlocks(readFileSync(TOKENS_CSS, "utf8"));
      const blockOf = (selector: string): CssBlock => {
        const found = blocks.find((block) => block.selector === selector);
        expect(found, `bloco CSS ausente em tokens.css: ${selector}`).toBeDefined();
        return found!;
      };

      const targets: ReadonlyArray<readonly [string, string, string, string]> = [
        ["claro", "@theme static", "--color-secondary", "--color-surface"],
        ["sepia", ':root[data-theme="sepia"]', "--color-secondary", "--color-surface"],
        ["escuro", ':root[data-theme="escuro"]', "--color-secondary", "--color-surface"],
        ["admin-claro", ".jp-admin-studio", "--admin-text-muted", "--admin-surface"],
        [
          "admin-sepia",
          ':root[data-theme="sepia"] .jp-admin-studio',
          "--admin-text-muted",
          "--admin-surface",
        ],
        [
          "admin-escuro",
          ':root[data-theme="escuro"] .jp-admin-studio',
          "--admin-text-muted",
          "--admin-surface",
        ],
      ];

      for (const [name, selector, fgToken, bgToken] of targets) {
        const vars = blockOf(selector).vars;
        const fg = vars.get(fgToken);
        const bg = vars.get(bgToken);
        expect(fg, `${name}: ${fgToken} ausente`).toBeTruthy();
        expect(bg, `${name}: ${bgToken} ausente`).toBeTruthy();
        expect(
          contrastRatio(fg!, bg!),
          `contraste do placeholder em ${name} (${fgToken} sobre ${bgToken})`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });
  });

  describe("tabelas", () => {
    // 43 células/11 tabelas até o item 4 + `ClientsListPanel` (item 6): 1 tabela e 6 <th scope="col">.
    // + item 11 (relatórios/assinaturas): 4 tabelas (`ReportsSalesTable` 8, `ReportsAbcTable` 9,
    //   `ReportsSubscriptionsSummary` coortes 4, `CommercialSubscriptionsPanel` 7) = 28 <th scope="col">.
    // − `CommercialStudentsPanel` (1 tabela, 4 <th>), removido na Fase 2 do Estúdio IA v2 (#107).
    // + Fase 5 (Estúdio IA v2, #113): `NewsletterPanel` (1 tabela, 6 <th scope="col">).
    // + Fase H bloco 1 (#128): coluna "Seleção" em `PagesListPanel` e `NewsletterPanel` (+2 <th>).
    it("todo <th> declara scope=\"col\" (81 células em 16 tabelas)", () => {
      const ths = parsedFiles.flatMap((file) =>
        file.elements.filter((el) => el.tag === "th").map((el) => ({ file: file.relative, el })),
      );
      expect(ths.length).toBe(81);
      for (const { file, el } of ths) {
        expect(el.attrs.get("scope"), `${file}: <th> sem scope="col"`).toBe("col");
      }
    });

    it("toda <table> tem <caption> filho direto (visually-hidden)", () => {
      const tables = parsedFiles.flatMap((file) =>
        file.elements
          .filter((el) => el.tag === "table")
          .map((el) => ({ file: file.relative, sf: file.sf, el })),
      );
      expect(tables.length).toBe(16);
      for (const { file, sf, el } of tables) {
        expect(el.element, `${file}: <table> deve ser um elemento JSX`).not.toBeNull();
        const hasCaption = el.element?.children.some(
          (child) => ts.isJsxElement(child) && child.openingElement.tagName.getText(sf) === "caption",
        );
        expect(hasCaption, `${file}: <table> sem <caption>`).toBe(true);
      }
    });
  });

  describe("abas e controles de idioma", () => {
    it("FR-002: todo role=\"tab\" tem aria-controls/aria-selected e todo tabpanel tem role=\"tab\" controlador em arquivo com tablist", () => {
      const tabs = parsedFiles.flatMap((file) =>
        file.elements
          .filter((el) => el.attrs.get("role") === "tab")
          .map((el) => ({ file: file.relative, el })),
      );
      const panels = parsedFiles.flatMap((file) =>
        file.elements
          .filter((el) => el.attrs.get("role") === "tabpanel")
          .map((el) => ({ file: file.relative, el })),
      );
      const tablists = parsedFiles.flatMap((file) =>
        file.elements
          .filter((el) => el.attrs.get("role") === "tablist")
          .map((el) => ({ file: file.relative, el })),
      );
      expect(tabs.length).toBeGreaterThan(0);
      expect(tablists.length).toBeGreaterThan(0);
      for (const { file, el } of tabs) {
        const controls = el.attrs.get("aria-controls");
        expect(controls, `${file}: role="tab" sem aria-controls`).toBeTruthy();
        expect(el.attrs.has("aria-selected"), `${file}: role="tab" sem aria-selected`).toBe(true);
        const panel = panels.find(
          (candidate) => candidate.file === file && candidate.el.attrs.get("id") === controls,
        );
        expect(panel, `${file}: aria-controls="${controls}" sem role="tabpanel" correspondente`).toBeDefined();
        expect(
          tablists.some((list) => list.file === file),
          `${file}: role="tab" fora de arquivo com role="tablist"`,
        ).toBe(true);
      }
      // `UX-21` (issue #150): nenhum `role="tabpanel"` fora do padrão `tablist`/`tab`/`tabpanel`.
      // O `EntityDetailTabs` assume o radiogroup do `SegmentedControl` + `<section aria-label>`;
      // painel sem `role="tab"` controlador (ou em arquivo sem `tablist`) reprova.
      for (const { file, el } of panels) {
        const id = el.attrs.get("id");
        expect(id, `${file}: role="tabpanel" sem id`).toBeTruthy();
        const controlledByTab = tabs.some(
          (tab) => tab.file === file && tab.el.attrs.get("aria-controls") === id,
        );
        expect(
          controlledByTab,
          `${file}: role="tabpanel" sem role="tab" controlador (padrão tablist/tab/tabpanel)`,
        ).toBe(true);
        expect(
          el.attrs.get("aria-label") ?? el.attrs.get("aria-labelledby"),
          `${file}: role="tabpanel" sem aria-label/aria-labelledby`,
        ).toBeTruthy();
        expect(
          tablists.some((list) => list.file === file),
          `${file}: role="tabpanel" em arquivo sem role="tablist"`,
        ).toBe(true);
      }
    });

    it("role=\"tablist\" tem nome acessível e os seletores PT/IT usam aria-pressed", () => {
      const tablists = parsedFiles.flatMap((file) =>
        file.elements
          .filter((el) => el.attrs.get("role") === "tablist")
          .map((el) => ({ file: file.relative, el })),
      );
      for (const { file, el } of tablists) {
        expect(
          el.attrs.get("aria-label") ?? el.attrs.get("aria-labelledby"),
          `${file}: role="tablist" sem aria-label`,
        ).toBeTruthy();
      }

      for (const path of [
        "src/components/admin/content/ContentBlogEditor.tsx",
        "src/components/admin/content/ContentMaterialForm.tsx",
        "src/components/admin/courses/CourseProductForm.tsx",
      ]) {
        const file = byRelative(path);
        expect(
          file.elements.some((el) => el.attrs.get("role") === "tab"),
          `${path}: seletores de idioma não podem usar role="tab"`,
        ).toBe(false);
        const toggleButtons = file.elements.filter((el) => el.tag === "button" && el.attrs.has("aria-pressed"));
        expect(toggleButtons.length, `${path}: botões PT/IT com aria-pressed`).toBeGreaterThanOrEqual(2);
      }
    });
  });

  describe("diálogos", () => {
    it("nenhum <h1> dentro de <dialog> e títulos de diálogo usam <h2>", () => {
      const dialogs = parsedFiles.flatMap((file) =>
        file.elements
          .filter((el) => el.tag === "dialog")
          .map((el) => ({ file, el })),
      );
      expect(dialogs.length).toBeGreaterThanOrEqual(3);
      for (const { file, el } of dialogs) {
        const descendants = file.elements.filter((candidate) => contains(el, candidate));
        const h1s = descendants.filter((candidate) => candidate.tag === "h1");
        expect(h1s.length, `${file.relative}: <h1> dentro de <dialog>`).toBe(0);
      }
      const cookieDialog = byRelative("src/components/privacy/CookieConsentProvider.tsx").elements.find(
        (el) => el.tag === "dialog",
      );
      expect(
        cookieDialog &&
          byRelative("src/components/privacy/CookieConsentProvider.tsx").elements.some(
            (candidate) => candidate.tag === "h2" && contains(cookieDialog, candidate),
          ),
        "cookie dialog deve ter <h2> de título",
      ).toBe(true);
    });
  });

  describe("alvos de toque ≥ 24px", () => {
    it("nenhum controle interativo com py-0.5 fica abaixo de 24px", () => {
      const interactiveTags = new Set(["button", "a", "Link"]);
      const offenders: string[] = [];
      for (const file of parsedFiles) {
        for (const el of file.elements) {
          const isInteractive = interactiveTags.has(el.tag) || el.attrs.has("onClick") || el.attrs.has("href");
          if (!isInteractive) continue;
          const cls = el.attrs.get("className") ?? "";
          if (/py-0\.5\b/u.test(cls) && !/min-h-6\b|min-h-\[24px\]/u.test(cls)) {
            offenders.push(`${file.relative}: <${el.tag}> ${cls.replace(/\s+/gu, " ").slice(0, 80)}`);
          }
        }
      }
      expect(offenders).toEqual([]);
    });

    it("links do header/footer e botões de tema têm alvo mínimo de 24px", () => {
      const header = byRelative("src/components/editorial/SiteHeader.tsx");
      const navs = header.elements.filter((el) => el.tag === "nav");
      const navLinks = header.elements.filter(
        (el) => el.tag === "Link" && navs.some((nav) => contains(nav, el)),
      );
      expect(navs.length).toBe(2);
      // Item 3 do PO: cada <nav> renderiza o menu configurável via `.map()` — 1 <Link> no
      // fonte por nav (desktop + mobile) em vez dos 5 links fixos anteriores.
      expect(navLinks.length).toBe(2);
      for (const link of navLinks) {
        expect(link.attrs.get("className") ?? "", "link do header sem min-h-6").toMatch(/\bmin-h-6\b/u);
      }

      const footer = byRelative("src/components/editorial/SiteFooter.tsx");
      const footerLinks = footer.elements.filter((el) => el.tag === "Link");
      // 1 <Link> do menu configurável (.map) + 3 links legais estáticos (privacidade/cookies/termos).
      expect(footerLinks.length).toBe(4);
      for (const link of footerLinks) {
        expect(link.attrs.get("className") ?? "", "link do footer sem min-h-6").toMatch(/\bmin-h-6\b/u);
      }

      const trigger = byRelative("src/components/privacy/CookiePreferencesTrigger.tsx");
      const triggerButton = trigger.elements.find((el) => el.tag === "button");
      expect(triggerButton?.attrs.get("className") ?? "", "CookiePreferencesTrigger sem min-h-6").toMatch(/min-h-6/u);

      const themeControl = byRelative("src/components/ui/ReadingThemeControl.tsx");
      const themeButtons = themeControl.elements.filter((el) => el.tag === "button");
      expect(themeButtons.length).toBe(1);
      for (const button of themeButtons) {
        const className = button.attrs.get("className") ?? "";
        expect(className, "botão de tema sem alvo ≥24px no tema editorial").toMatch(/min-h-6/u);
        expect(className, "botão de tema sem alvo ≥30px no Estúdio").toMatch(/min-h-\[30px\]/u);
      }
    });
  });

  describe("Playwright: mobile, 3 temas e moderate+", () => {
    it("configura projeto mobile focado em smoke/a11y", () => {
      const config = readFileSync(join(ROOT, "playwright.config.ts"), "utf8");
      expect(config).toMatch(/name:\s*"mobile"/u);
      expect(config).toMatch(/devices\[[^\]]+\]/u);
      expect(config).toMatch(/testMatch:[^\n]*(?:smoke|a11y)/u);
    });

    it("scans axe cobrem os 3 temas e bloqueiam impactos moderate+", () => {
      const themes = readFileSync(join(E2E_DIR, "a11y-themes.ts"), "utf8");
      for (const theme of ["claro", "escuro", "sepia"]) {
        expect(themes, `tema ${theme} fora do scan`).toContain(`"${theme}"`);
      }
      expect(themes).toContain("moderate");

      const e2eFiles = collectFiles(E2E_DIR, ".ts");
      for (const file of e2eFiles) {
        const source = readFileSync(file, "utf8");
        expect(
          source,
          `${relative(ROOT, file).replaceAll("\\", "/")}: ainda filtra só critical|serious`,
        ).not.toMatch(/impact === "critical" \|\| [^)]*impact === "serious"/u);
      }
    });
  });
});
