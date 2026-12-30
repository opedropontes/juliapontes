// Spec: docs/specs/ux-03-contraste-borda-hover.md
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_UI_THEME } from "@/domain/content/theme";
import type { UiThemeConfig } from "@/domain/content/types";
import { contrastRatio } from "@/domain/design/color";
import { findContrastViolations } from "@/domain/design/theme-contrast";

const tokensCss = readFileSync(resolve(import.meta.dirname, "../../docs/design/tokens.css"), "utf8");

/** Blocos do Estúdio Administrativo em `docs/design/tokens.css` (3 temas + fallback do sistema). */
const ADMIN_THEME_BLOCKS = [
  { name: "claro", selector: ".jp-admin-studio {" },
  { name: "sepia", selector: ':root[data-theme="sepia"] .jp-admin-studio {' },
  { name: "escuro", selector: ':root[data-theme="escuro"] .jp-admin-studio {' },
  { name: "sistema-escuro", selector: ":root:not([data-theme]) .jp-admin-studio {" },
] as const;

/** Lê os tokens `--admin-*` hex de um bloco de `tokens.css` (mesmo parser de site-theme-domain). */
function readAdminTokens(selector: string): ReadonlyMap<string, string> {
  const start = tokensCss.indexOf(selector);
  expect(start, `bloco ausente em docs/design/tokens.css: ${selector}`).toBeGreaterThanOrEqual(0);
  const open = tokensCss.indexOf("{", start);
  const close = tokensCss.indexOf("}", open);
  const vars = new Map<string, string>();
  for (const match of tokensCss.slice(open + 1, close).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/gu)) {
    vars.set(match[1]!, match[2]!.trim().toLowerCase());
  }
  return vars;
}

/**
 * Validação de contraste AA do tema configurável (ADR-0011 §4): o tema padrão (tokens.css)
 * não pode ter violações e qualquer cor fora do mínimo (4.5 texto / 3.0 UI) precisa ser
 * apontada com `{ theme, pair, ratio, min }` para o `/admin/aparencia` listar o par.
 */
describe("theme-contrast — findContrastViolations", () => {
  it("o tema padrão (espelho de tokens.css) não tem nenhuma violação de contraste", () => {
    expect(findContrastViolations(DEFAULT_UI_THEME)).toEqual([]);
  });

  it("aponta texto amarelo sobre fundo claro como violação de texto (4.5) com theme/pair/ratio/min", () => {
    const broken: UiThemeConfig = {
      ...DEFAULT_UI_THEME,
      public: {
        ...DEFAULT_UI_THEME.public,
        light: { ...DEFAULT_UI_THEME.public.light, primary: "#FFFF00" },
      },
    };

    const violations = findContrastViolations(broken);

    expect(violations.length).toBeGreaterThan(0);
    const primaryOnCanvas = violations.find((v) => v.theme === "light" && v.pair === "primary×canvas");
    expect(primaryOnCanvas).toBeDefined();
    expect(primaryOnCanvas?.min).toBe(4.5);
    expect(primaryOnCanvas?.ratio).toBeLessThan(4.5);
    expect(violations.every((v) => v.theme === "light")).toBe(true);
  });

  it("valida a paleta admin (text×bg, textMuted×surface, onAccent×accent) com mínimo 4.5", () => {
    const broken: UiThemeConfig = {
      ...DEFAULT_UI_THEME,
      // textMuted claro demais sobre superfícies claras e onAccent azul-médio sobre o accent escuro.
      admin: { ...DEFAULT_UI_THEME.admin, textMuted: "#DDDDDD", onAccent: "#336699" },
    };

    const violations = findContrastViolations(broken);
    const pairs = violations.map((v) => `${v.theme}:${v.pair}:${v.min}`);

    expect(pairs).toContain("admin:textMuted×surface:4.5");
    expect(pairs).toContain("admin:textMuted×bg:4.5");
    expect(pairs).toContain("admin:onAccent×accent:4.5");
    expect(violations.every((v) => v.theme === "admin")).toBe(true);
  });

  it("pares não-textuais usam mínimo 3.0 (ex.: brandPrimary sobre subtle)", () => {
    const broken: UiThemeConfig = {
      ...DEFAULT_UI_THEME,
      public: {
        ...DEFAULT_UI_THEME.public,
        sepia: { ...DEFAULT_UI_THEME.public.sepia, brandPrimary: "#C8B8A0" },
      },
    };

    const violations = findContrastViolations(broken);
    const uiPair = violations.find((v) => v.theme === "sepia" && v.pair === "brandPrimary×subtle");
    expect(uiPair).toBeDefined();
    expect(uiPair?.min).toBe(3);
    expect(uiPair?.ratio).toBeLessThan(3);
  });

  it("valida os 3 temas públicos (light, sepia, dark) de forma independente", () => {
    const broken: UiThemeConfig = {
      ...DEFAULT_UI_THEME,
      public: {
        light: { ...DEFAULT_UI_THEME.public.light, secondary: "#F0F0F0" },
        sepia: { ...DEFAULT_UI_THEME.public.sepia, secondary: "#F0F0F0" },
        dark: { ...DEFAULT_UI_THEME.public.dark, secondary: "#101010" },
      },
    };
    const themes = new Set(findContrastViolations(broken).map((v) => v.theme));
    expect([...themes].sort()).toEqual(["dark", "light", "sepia"]);
  });
});

describe("theme-contrast — borda interativa e hover medidos em tokens.css (UX-03 / UX-22)", () => {
  it("FR-001: --admin-border-strong mede ≥3:1 contra superfície, fundo e faixa suave nos 3 temas", () => {
    for (const theme of ADMIN_THEME_BLOCKS) {
      const vars = readAdminTokens(theme.selector);
      const strong = vars.get("--admin-border-strong");
      expect(strong, `${theme.name}: --admin-border-strong ausente`).toMatch(/^#[0-9a-f]{6}$/u);
      for (const bgToken of ["--admin-surface", "--admin-bg", "--admin-surface-muted"]) {
        const bg = vars.get(bgToken);
        expect(bg, `${theme.name}: ${bgToken} ausente`).toMatch(/^#[0-9a-f]{6}$/u);
        const ratio = contrastRatio(strong!, bg!);
        expect(ratio, `${theme.name}: --admin-border-strong sobre ${bgToken}`).not.toBeNull();
        expect(ratio!, `${theme.name}: --admin-border-strong sobre ${bgToken}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("FR-004: --admin-text-muted cheio mede ≥4.5:1 sobre superfície e faixa suave nos 3 temas", () => {
    for (const theme of ADMIN_THEME_BLOCKS) {
      const vars = readAdminTokens(theme.selector);
      const muted = vars.get("--admin-text-muted");
      expect(muted, `${theme.name}: --admin-text-muted ausente`).toMatch(/^#[0-9a-f]{6}$/u);
      for (const bgToken of ["--admin-surface", "--admin-surface-muted"]) {
        const bg = vars.get(bgToken);
        expect(bg, `${theme.name}: ${bgToken} ausente`).toMatch(/^#[0-9a-f]{6}$/u);
        const ratio = contrastRatio(muted!, bg!);
        expect(ratio, `${theme.name}: --admin-text-muted sobre ${bgToken}`).not.toBeNull();
        expect(ratio!, `${theme.name}: --admin-text-muted sobre ${bgToken}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("FR-002: paleta admin configurável tem borderStrong e aponta borderStrong×surface/bg abaixo de 3:1", () => {
    const strong = (DEFAULT_UI_THEME.admin as { borderStrong?: string }).borderStrong;
    expect(strong).toMatch(/^#[0-9a-f]{6}$/u);
    expect(
      findContrastViolations(DEFAULT_UI_THEME).filter((v) => v.pair.startsWith("borderStrong")),
    ).toEqual([]);

    const broken: UiThemeConfig = {
      ...DEFAULT_UI_THEME,
      admin: { ...DEFAULT_UI_THEME.admin, border: "#e5e3dc", borderStrong: "#e5e3dc" } as UiThemeConfig["admin"],
    };
    const pairs = findContrastViolations(broken).map((v) => `${v.theme}:${v.pair}:${v.min}`);

    expect(pairs).toContain("admin:borderStrong×surface:3");
    expect(pairs).toContain("admin:borderStrong×bg:3");
  });
});
