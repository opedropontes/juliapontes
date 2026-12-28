import { describe, expect, it } from "vitest";
import { DEFAULT_UI_THEME } from "@/domain/content/theme";
import type { UiThemeConfig } from "@/domain/content/types";
import { findContrastViolations } from "@/domain/design/theme-contrast";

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
