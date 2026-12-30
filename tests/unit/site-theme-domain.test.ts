import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_UI_THEME,
  mergeUiThemeDefaults,
  parseStoredUiTheme,
} from "@/domain/content/theme";
import { uiThemeSchema } from "@/application/contracts/site-theme.contracts";

const ROOT = resolve(import.meta.dirname, "../..");
const tokensCss = readFileSync(join(ROOT, "docs/design/tokens.css"), "utf8");

/** Extrai `--nome: valor;` de um bloco CSS delimitado por `selector { … }`. */
function cssVarsOfBlock(selector: string): ReadonlyMap<string, string> {
  const start = tokensCss.indexOf(selector);
  expect(start, `bloco ausente em tokens.css: ${selector}`).toBeGreaterThanOrEqual(0);
  const open = tokensCss.indexOf("{", start);
  const close = tokensCss.indexOf("}", open);
  const block = tokensCss.slice(open + 1, close);
  const vars = new Map<string, string>();
  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/gu)) {
    vars.set(match[1]!, match[2]!.trim());
  }
  return vars;
}

/**
 * Defaults do tema configurável (`DEFAULT_UI_THEME`): espelham `docs/design/tokens.css`
 * (o CSS estático continua sendo o fallback) e o parser tolerante do valor salvo em
 * `site_settings` (`ui_theme`) sempre devolve um tema completo e válido.
 */
describe("domain/content/theme — DEFAULT_UI_THEME espelha tokens.css", () => {
  it("paleta clara/sépia/escura é idêntica (case-insensitive) aos tokens do CSS", () => {
    const blocks: ReadonlyArray<readonly [string, keyof typeof DEFAULT_UI_THEME.public]> = [
      ["@theme static", "light"],
      [':root[data-theme="sepia"]', "sepia"],
      [':root[data-theme="escuro"]', "dark"],
    ];
    const tokenMap: Record<string, string> = {
      canvas: "--color-canvas",
      surface: "--color-surface",
      subtle: "--color-subtle",
      hairline: "--color-hairline",
      primary: "--color-primary",
      secondary: "--color-secondary",
      onbrand: "--color-onbrand",
      brandPrimary: "--color-brand-primary",
      brandPrimaryHover: "--color-brand-primary-hover",
      brandSecondary: "--color-brand-secondary",
      brandAccent: "--color-brand-accent",
    };
    for (const [selector, paletteName] of blocks) {
      const vars = cssVarsOfBlock(selector);
      for (const [key, token] of Object.entries(tokenMap)) {
        const cssValue = vars.get(token)?.toLowerCase();
        expect(
          DEFAULT_UI_THEME.public[paletteName][key as keyof typeof DEFAULT_UI_THEME.public.light],
          `${selector} ${token}`,
        ).toBe(cssValue);
      }
    }
  });

  it("paleta admin espelha o bloco .jp-admin-studio claro de tokens.css", () => {
    const vars = cssVarsOfBlock(".jp-admin-studio");
    const expected: Record<keyof typeof DEFAULT_UI_THEME.admin, string> = {
      bg: "--admin-bg",
      surface: "--admin-surface",
      surfaceMuted: "--admin-surface-muted",
      border: "--admin-border",
      borderStrong: "--admin-border-strong",
      text: "--admin-text",
      textMuted: "--admin-text-muted",
      accent: "--admin-accent",
      accentHover: "--admin-accent-hover",
      onAccent: "--admin-on-accent",
    };
    for (const [key, token] of Object.entries(expected)) {
      expect(DEFAULT_UI_THEME.admin[key as keyof typeof DEFAULT_UI_THEME.admin]).toBe(
        vars.get(token)?.toLowerCase(),
      );
    }
  });

  it("fontes padrão são Source Serif 4 + IBM Plex Sans e a marca nasce vazia (sem logo/favicon)", () => {
    expect(DEFAULT_UI_THEME.fonts).toEqual({ serif: "source-serif-4", sans: "ibm-plex-sans" });
    expect(DEFAULT_UI_THEME.brand).toEqual({
      logoLightAssetId: null,
      logoDarkAssetId: null,
      logoAltPt: "",
      logoAltIt: "",
      faviconAssetId: null,
    });
    expect(uiThemeSchema.safeParse(DEFAULT_UI_THEME).success).toBe(true);
  });
});

describe("domain/content/theme — parseStoredUiTheme (valor salvo em site_settings.ui_theme)", () => {
  it("objeto parcial (ex.: só uma cor da paleta clara) é mesclado sobre os defaults", () => {
    const merged = mergeUiThemeDefaults({
      public: { light: { brandPrimary: "#0055AA" } },
      brand: { faviconAssetId: "01950000-0000-7000-8000-000000000101" },
    }) as { public: { light: { brandPrimary: string; canvas: string } }; brand: { faviconAssetId: string | null; logoAltPt: string } };

    expect(merged.public.light.brandPrimary).toBe("#0055AA");
    expect(merged.public.light.canvas).toBe(DEFAULT_UI_THEME.public.light.canvas);
    expect(merged.brand.faviconAssetId).toBe("01950000-0000-7000-8000-000000000101");
    expect(merged.brand.logoAltPt).toBe("");
  });

  it("valor válido completo é devolvido com hex normalizado em minúsculas", () => {
    const custom = {
      ...DEFAULT_UI_THEME,
      public: {
        ...DEFAULT_UI_THEME.public,
        light: { ...DEFAULT_UI_THEME.public.light, brandPrimary: "#0055AA" },
      },
    };
    const parsed = parseStoredUiTheme(custom);
    expect(parsed.public.light.brandPrimary).toBe("#0055aa");
    expect(parsed.public.dark).toEqual(DEFAULT_UI_THEME.public.dark);
  });

  it("valor inválido (hex quebrado, tipo errado, chave desconhecida, null) cai no DEFAULT_UI_THEME", () => {
    const invalidValues: unknown[] = [
      null,
      undefined,
      "texto",
      42,
      { public: { light: { brandPrimary: "azul" } } },
      { ...DEFAULT_UI_THEME, extra: true },
      { ...DEFAULT_UI_THEME, brand: { ...DEFAULT_UI_THEME.brand, faviconAssetId: "nao-e-uuid" } },
    ];
    for (const invalid of invalidValues) {
      expect(parseStoredUiTheme(invalid), JSON.stringify(invalid)).toEqual(DEFAULT_UI_THEME);
    }
  });
});
