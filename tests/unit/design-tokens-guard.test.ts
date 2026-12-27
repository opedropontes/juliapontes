import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const SRC_ROOT = join(ROOT, "src");
const SRC_APP = join(SRC_ROOT, "app");
const TOKENS_PATH = join(ROOT, "docs/design/tokens.css");
const DESIGN_SYSTEM_PATH = join(ROOT, "docs/design/design-system.md");

const tokensCss = readFileSync(TOKENS_PATH, "utf8");
const globalsCss = readFileSync(join(SRC_APP, "globals.css"), "utf8");
const designSystem = readFileSync(DESIGN_SYSTEM_PATH, "utf8");

function collectFiles(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectFiles(full, pattern);
    return pattern.test(entry.name) ? [full] : [];
  });
}

const sourceFiles = collectFiles(SRC_ROOT, /\.(?:ts|tsx)$/u).map((abs) => ({
  file: relative(ROOT, abs).replaceAll("\\", "/"),
  source: readFileSync(abs, "utf8"),
}));

const appFiles = collectFiles(SRC_APP, /\.(?:ts|tsx)$/u).map((abs) => ({
  file: relative(ROOT, abs).replaceAll("\\", "/"),
  source: readFileSync(abs, "utf8"),
}));

/** Lista as linhas que casam com o padrão, prefixadas com o número da linha (para diff legível). */
function matchingLines(source: string, pattern: RegExp): string[] {
  return source
    .split("\n")
    .flatMap((line, index) => {
      const flags = pattern.flags.replace("g", "");
      const regex = new RegExp(pattern.source, flags);
      return regex.test(line) ? [`${index + 1}: ${line.trim().slice(0, 140)}`] : [];
    });
}

/**
 * Guarda do Design System (issue #51 — Squad Audit ui-ux #5/#6):
 * - uma única fonte de tokens (`docs/design/tokens.css` importado por `src/app/globals.css`);
 * - identidade do Estúdio Admin ("Caderno Modular") dentro do DS e tokenizada;
 * - escala tipográfica `--text-*` e escala de raios `--radius-*` aplicadas em todo `src/`.
 */
describe("Design System — fonte única de tokens (issue #51)", () => {
  it("globals.css importa docs/design/tokens.css e não redeclara @theme, paleta ou tokens admin", () => {
    const tokensImport = globalsCss.match(/@import\s+["']([^"']*tokens\.css)["']\s*;/u);
    expect(tokensImport?.[1], "globals.css deve importar docs/design/tokens.css").toBeTruthy();
    expect(resolve(SRC_APP, tokensImport![1]!)).toBe(TOKENS_PATH);
    expect(globalsCss).not.toContain("@theme");
    for (const token of [
      "--color-canvas:",
      "--color-surface:",
      "--color-brand-primary:",
      "--admin-bg:",
      "--admin-accent:",
      "--font-serif:",
    ]) {
      expect(globalsCss, `globals.css não pode redeclarar ${token}`).not.toContain(token);
    }
    expect(tokensCss, "tokens.css é parcial importada por globals.css, não entrypoint Tailwind").not.toContain(
      '@import "tailwindcss"',
    );
  });

  it("tokens.css define a escala --text-* do DS (40/28/18/18/14/12) com line-height", () => {
    const scale: ReadonlyArray<readonly [string, string]> = [
      ["--text-display", "2.5rem"],
      ["--text-section", "1.75rem"],
      ["--text-reading", "1.125rem"],
      ["--text-block", "1.125rem"],
      ["--text-body", "0.875rem"],
      ["--text-meta", "0.75rem"],
    ];
    for (const [token, value] of scale) {
      expect(tokensCss, `${token} ausente em tokens.css`).toMatch(
        new RegExp(`${token}\\s*:\\s*${value}\\s*;`, "u"),
      );
      expect(tokensCss, `${token}--line-height ausente em tokens.css`).toMatch(
        new RegExp(`${token}--line-height\\s*:\\s*[0-9.]+\\s*;`, "u"),
      );
    }
  });

  it("tokens.css define a escala --radius-* do DS (público/EAD 4/8/pill + Estúdio 10/12/16)", () => {
    const scale: ReadonlyArray<readonly [string, string]> = [
      ["--radius-sm", "4px"],
      ["--radius-md", "8px"],
      ["--radius-control", "10px"],
      ["--radius-card", "12px"],
      ["--radius-bento", "16px"],
      ["--radius-pill", "999px"],
    ];
    for (const [token, value] of scale) {
      expect(tokensCss, `${token} ausente em tokens.css`).toMatch(
        new RegExp(`${token}\\s*:\\s*${value}\\s*;`, "u"),
      );
    }
  });

  it("tokens.css guarda os 3 temas + preferência do sistema e a identidade Caderno Modular do Estúdio", () => {
    for (const selector of [
      ':root[data-theme="sepia"] {',
      ':root[data-theme="escuro"] {',
      ":root:not([data-theme]) {",
      "@media (prefers-color-scheme: dark)",
      ".jp-admin-studio {",
      ':root[data-theme="sepia"] .jp-admin-studio {',
      ':root[data-theme="escuro"] .jp-admin-studio {',
      ":root:not([data-theme]) .jp-admin-studio {",
    ]) {
      expect(tokensCss, `seletor ausente em tokens.css: ${selector}`).toContain(selector);
    }

    const adminStart = tokensCss.indexOf(".jp-admin-studio {");
    const adminBlock = tokensCss.slice(adminStart, tokensCss.indexOf("}", adminStart));
    expect(adminBlock).toContain("--admin-bg: #F1F0EC;");
    expect(adminBlock).toContain("--admin-surface: #FFFFFF;");
    expect(adminBlock).toContain("--admin-accent: #213A57;");
    expect(adminBlock).toContain("--admin-alert: #A63D26;");
    expect(adminBlock).toContain("--admin-positive: #265D43;");
    expect(adminBlock).toContain("--color-brand-primary: var(--admin-accent);");
    expect(adminBlock).toContain("--color-canvas: var(--admin-bg);");
    expect(adminBlock, "admin não sobrescreve a escala global de raios").not.toMatch(
      /--radius-(?:sm|md|control|card|bento|pill)\s*:/u,
    );
  });
});

describe("Design System — tipografia e raios na escala (issue #51)", () => {
  const LEGACY_SIZE =
    /(?<![\w-])text-(?:xs|sm|base|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl|8xl|9xl)(?![\w-])/gu;
  const RAW_SIZE = /(?<![\w-])text-\[[0-9.]+(?:px|rem|em)\]/gu;
  const RADIUS_CLASS = /(?<![\w-])rounded(?:-[^\s"'`]+)?/gu;
  const ALLOWED_RADIUS = /^rounded-(?:sm|md|control|card|bento|pill|none)$/u;

  it("nenhum utilitário de tamanho fora dos tokens --text-* do DS em src/", () => {
    const offenders = sourceFiles.flatMap(({ file, source }) =>
      [LEGACY_SIZE, RAW_SIZE].flatMap((pattern) =>
        [...source.matchAll(pattern)].map((match) => `${file}: ${match[0]}`),
      ),
    );
    expect(offenders).toEqual([]);

    const semanticUses = sourceFiles.filter(({ source }) =>
      /(?<![\w-])text-(?:display|section|reading|block|body|meta)(?![\w-])/u.test(source),
    );
    expect(semanticUses.length, "tokens --text-* devem ser os utilitários de tipografia em uso").toBeGreaterThanOrEqual(20);
  });

  it("nenhum raio fora dos tokens --radius-* do DS em src/", () => {
    const offenders = sourceFiles.flatMap(({ file, source }) =>
      [...source.matchAll(RADIUS_CLASS)]
        .map((match) => match[0])
        .filter((cls) => !ALLOWED_RADIUS.test(cls))
        .map((cls) => `${file}: ${cls}`),
    );
    expect(offenders).toEqual([]);
  });

  it("família tipográfica usa utilitários do DS (font-serif/font-sans), sem família arbitrária", () => {
    const offenders = sourceFiles.flatMap(({ file, source }) =>
      [...source.matchAll(/font-\[family-name:[^\]]+\]/gu)].map((m) => `${file}: ${m[0]}`),
    );
    expect(offenders).toEqual([]);
  });

  it("h1 das páginas (src/app/**) usa o token Display (text-display)", () => {
    const pagesWithH1 = appFiles.filter(({ source }) => /<h1[\s>]/u.test(source));
    expect(pagesWithH1.length, "páginas com h1 devem existir").toBeGreaterThanOrEqual(15);
    const withoutDisplay = pagesWithH1
      .filter(({ source }) => !/(?<![\w-])text-display(?![\w-])/u.test(source))
      .map(({ file }) => file);
    expect(withoutDisplay).toEqual([]);
  });

  it("globals.css não fixa font-size/border-radius literais nem curvas/sombras fora dos tokens", () => {
    expect(matchingLines(globalsCss, /font-size:\s*[0-9.]+(?:px|rem)/u)).toEqual([]);
    expect(matchingLines(globalsCss, /border-radius:\s*[0-9.]+(?:px|rem)/u)).toEqual([]);
    expect(matchingLines(globalsCss, /cubic-bezier\(/u)).toEqual([]);
    expect(matchingLines(globalsCss, /rgba\(/u)).toEqual([]);
  });
});

describe("Design System — documentação reflete o Estúdio Admin (issue #51)", () => {
  it("design-system.md §3–§6 documenta tokens --text-*/--radius-*, o import de tokens.css e a identidade Caderno Modular", () => {
    for (const token of [
      "--text-display",
      "--text-section",
      "--text-reading",
      "--text-block",
      "--text-body",
      "--text-meta",
      "--radius-sm",
      "--radius-md",
      "--radius-control",
      "--radius-card",
      "--radius-bento",
      "--radius-pill",
      "--admin-bg",
      "--admin-accent",
      "--admin-shadow",
      "--admin-shadow-elevated",
    ]) {
      expect(designSystem, `design-system.md deve documentar ${token}`).toContain(token);
    }
    expect(designSystem).toContain("Caderno Modular");
    expect(designSystem).toContain("#213A57");
    expect(designSystem).toContain("importado por `src/app/globals.css`");
  });
});
