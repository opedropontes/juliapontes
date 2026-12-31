// Spec: docs/specs/0003-ux-03-contraste-borda-hover.md
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_TOKEN_KEYS } from "@/components/admin/appearance/types";
import { DEFAULT_UI_THEME } from "@/domain/content/theme";
import { buildThemeCss } from "@/infrastructure/content/theme-css";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

const ROOT = resolve(import.meta.dirname, "../..");
const ADMIN_COMPONENTS = join(ROOT, "src/components/admin");
const globalsCss = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");
const tokensCss = readFileSync(join(ROOT, "docs/design/tokens.css"), "utf8");

function collectTsx(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectTsx(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

const adminSources = collectTsx(ADMIN_COMPONENTS).map((abs) => ({
  file: relative(ROOT, abs).replaceAll("\\", "/"),
  source: readFileSync(abs, "utf8"),
}));

function readSource(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), "utf8");
}

interface HairlineLine {
  readonly file: string;
  readonly number: number;
  readonly line: string;
  readonly text: string;
}

/** Linhas com `border-[var(--admin-border)]` sólido (sem `/NN` de opacidade). */
function hairlineBorderLines(): readonly HairlineLine[] {
  return adminSources.flatMap(({ file, source }) =>
    source
      .split("\n")
      .map((line, index) => ({ file, number: index + 1, line, text: line.trim().slice(0, 160) }))
      .filter(
        ({ line }) =>
          line.includes("border-[var(--admin-border)]") &&
          !/border-\[var\(--admin-border\)\]\/\d+/u.test(line),
      ),
  );
}

/** Linha que declara a borda hairline de um limite de componente interativo. */
function isInteractiveHairlineBorder({ line }: HairlineLine): boolean {
  const fullHairlineBorder = /(?:^|\s)border border-\[var\(--admin-border\)\](?!\/)/u.test(line);
  // Botão/toggle com borda 1px hairline + cursor-pointer (exclui separadores `border-t/b/l/r`).
  if (fullHairlineBorder && /cursor-pointer/u.test(line)) return true;
  // Borda hairline que só aparece no hover de um controle.
  if (/hover:border-\[var\(--admin-border\)\]/u.test(line)) return true;
  // Campo inline (input/select/textarea): borda 1px sobre a superfície com padding horizontal.
  return (
    fullHairlineBorder &&
    /bg-\[var\(--admin-surface\)\] px-/u.test(line) &&
    !/rounded-(?:card|pill)/u.test(line)
  );
}

/**
 * UX-03 (auditoria §3): o Estúdio troca a borda hairline (1,28–1,47:1, abaixo do 3:1 da WCAG
 * 1.4.11) por `--admin-border-strong` em limites de componente; o hairline fica só em
 * separadores/cartões decorativos. UX-22: o cabeçalho de grupo do menu usa o token de texto
 * cheio (sem `/85`, que media 4,49:1 no tema claro sobre a faixa suave).
 */
describe("UX-03 — borda interativa forte (--admin-border-strong) nos 3 temas", () => {
  it("FR-001: tokens.css define --admin-border-strong nos 3 temas do Estúdio e no fallback escuro", () => {
    const blocks = [
      ".jp-admin-studio {",
      ':root[data-theme="sepia"] .jp-admin-studio {',
      ':root[data-theme="escuro"] .jp-admin-studio {',
      ":root:not([data-theme]) .jp-admin-studio {",
    ];
    for (const selector of blocks) {
      const start = tokensCss.indexOf(selector);
      expect(start, `bloco ausente: ${selector}`).toBeGreaterThanOrEqual(0);
      const block = tokensCss.slice(start, tokensCss.indexOf("}", start));
      expect(block, `${selector} sem --admin-border-strong`).toMatch(
        /--admin-border-strong:\s*#[0-9A-Fa-f]{6}\s*;/u,
      );
    }
  });

  it("FR-002: paleta admin configurável expõe borderStrong no schema, CSS dinâmico, editor e i18n pt/it", () => {
    expect(DEFAULT_UI_THEME.admin.borderStrong).toMatch(/^#[0-9a-f]{6}$/u);
    expect(buildThemeCss(DEFAULT_UI_THEME)).toContain(
      `--admin-border-strong:${DEFAULT_UI_THEME.admin.borderStrong};`,
    );
    expect(ADMIN_TOKEN_KEYS).toContain("borderStrong");

    for (const messages of [ptMessages, itMessages]) {
      const appearance = messages.adminStudio.appearance as {
        readonly tokens: Record<string, unknown>;
        readonly pairs: Record<string, unknown>;
      };
      expect(typeof appearance.tokens["borderStrong"], "tokens.borderStrong").toBe("string");
      expect(typeof appearance.pairs["borderStrong_surface"], "pairs.borderStrong_surface").toBe(
        "string",
      );
      expect(typeof appearance.pairs["borderStrong_bg"], "pairs.borderStrong_bg").toBe("string");
    }
  });

  it("FR-003: .jp-admin-studio .jp-input usa --admin-border-strong (o .jp-input público mantém o hairline)", () => {
    const adminInputStart = globalsCss.indexOf(".jp-admin-studio .jp-input {");
    expect(adminInputStart, "bloco .jp-admin-studio .jp-input ausente em globals.css").toBeGreaterThanOrEqual(0);
    const adminInputBlock = globalsCss.slice(adminInputStart, globalsCss.indexOf("}", adminInputStart));
    expect(adminInputBlock).toContain("border-color: var(--admin-border-strong);");

    const baseInputStart = globalsCss.indexOf("  .jp-input {");
    expect(baseInputStart, "bloco base .jp-input ausente em globals.css").toBeGreaterThanOrEqual(0);
    const baseInputBlock = globalsCss.slice(baseInputStart, globalsCss.indexOf("}", baseInputStart));
    expect(baseInputBlock).toContain("border: 1px solid var(--color-hairline);");
  });

  it("FR-003: nenhum controle interativo do Estúdio fica com a borda hairline", () => {
    const offenders = hairlineBorderLines()
      .filter(isInteractiveHairlineBorder)
      .map(({ file, number, text }) => `${file}:${number}: ${text}`);
    expect(offenders).toEqual([]);
  });

  it("FR-003: primitivos compartilhados (botão outline, paginação, segmented, switch) usam --admin-border-strong", () => {
    const actionButton = readSource("src/components/admin/ui/AdminActionButton.tsx");
    expect(actionButton).toMatch(/outline:\s*\n?\s*"border-\[var\(--admin-border-strong\)\]/u);

    for (const file of [
      "src/components/admin/ui/AdminPagination.tsx",
      "src/components/admin/ui/SegmentedControl.tsx",
      "src/components/admin/ui/ModuleSwitch.tsx",
    ]) {
      const source = readSource(file);
      expect(source, `${file} sem --admin-border-strong`).toContain("--admin-border-strong");
      expect(source, `${file} ainda usa borda hairline de componente`).not.toMatch(
        /(?:^|[^\w:-])border border-\[var\(--admin-border\)\](?!\/)/u,
      );
    }
  });
});

describe("UX-22 — cabeçalho de grupo do menu sem opacidade no token de texto", () => {
  it("FR-004: AdminStudioFrame usa --admin-text-muted cheio (sem /85) no cabeçalho de grupo", () => {
    const frame = readSource("src/components/admin/ui/AdminStudioFrame.tsx");
    expect(frame).not.toMatch(/text-\[var\(--admin-text-muted\)\]\/\d+/u);
    expect(frame).toContain("text-[var(--admin-text-muted)]");
  });
});