import { uiThemeSchema, type UiFontFamily, type UiThemeConfig } from "./theme-schema";

/** Chave de `site_settings` que guarda o tema configurável (ADR-0011 §4). */
export const UI_THEME_SETTING_KEY = "ui_theme";

/**
 * Tema padrão da aparência (ADR-0011 §4): espelha `docs/design/tokens.css` (que segue
 * sendo o fallback estático importado por `globals.css`). Cores em minúsculas.
 */
export const DEFAULT_UI_THEME: UiThemeConfig = Object.freeze({
  public: Object.freeze({
    light: Object.freeze({
      canvas: "#f6f2ea",
      surface: "#fcfbf7",
      subtle: "#ece5d8",
      hairline: "#d9d0c1",
      primary: "#1c1917",
      secondary: "#595147",
      onbrand: "#fcfbf7",
      brandPrimary: "#8e3524",
      brandPrimaryHover: "#72281a",
      brandSecondary: "#2d4a3e",
      brandAccent: "#233d58",
    }),
    sepia: Object.freeze({
      canvas: "#efe6d5",
      surface: "#f6efe0",
      subtle: "#e4d8c1",
      hairline: "#cfc0a6",
      primary: "#241d15",
      secondary: "#5e5142",
      onbrand: "#fcfbf7",
      brandPrimary: "#842f1f",
      brandPrimaryHover: "#692316",
      brandSecondary: "#274237",
      brandAccent: "#1f364f",
    }),
    dark: Object.freeze({
      canvas: "#161412",
      surface: "#1e1b18",
      subtle: "#27231f",
      hairline: "#36302a",
      primary: "#eae3d7",
      secondary: "#b5aa9c",
      onbrand: "#161412",
      brandPrimary: "#df7a63",
      brandPrimaryHover: "#eb917c",
      brandSecondary: "#78a893",
      brandAccent: "#7fa6cc",
    }),
  }),
  admin: Object.freeze({
    bg: "#f1f0ec",
    surface: "#ffffff",
    surfaceMuted: "#f7f6f2",
    border: "#e5e3dc",
    borderStrong: "#87857d",
    text: "#1a1d21",
    textMuted: "#545b64",
    accent: "#213a57",
    accentHover: "#182b42",
    onAccent: "#ffffff",
  }),
  fonts: Object.freeze({ serif: "source-serif-4", sans: "ibm-plex-sans" }),
  brand: Object.freeze({
    logoLightAssetId: null,
    logoDarkAssetId: null,
    logoAltPt: "",
    logoAltIt: "",
    faviconAssetId: null,
  }),
});

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Mescla um valor parcial (ex.: `site_settings.ui_theme` de uma versão anterior) sobre o
 * tema padrão, chave a chave — só chaves existentes na base são consideradas.
 *
 * @param raw Valor desconhecido vindo do banco (`jsonb`).
 * @returns Cópia do tema padrão com as folhas válidas (string/null) substituídas pelo valor.
 * @throws Nunca lança.
 * @example
 * mergeUiThemeDefaults({ fonts: { serif: "system" } }); // sans continua "ibm-plex-sans"
 */
export function mergeUiThemeDefaults(raw: unknown): unknown {
  const merge = (base: unknown, override: unknown): unknown => {
    if (isPlainObject(base)) {
      const source = isPlainObject(override) ? override : {};
      const out: Record<string, unknown> = {};
      for (const [key, baseValue] of Object.entries(base)) {
        out[key] = Object.hasOwn(source, key) ? merge(baseValue, source[key]) : baseValue;
      }
      return out;
    }
    return typeof override === "string" || override === null ? override : base;
  };
  return merge(DEFAULT_UI_THEME, raw);
}

/**
 * Converte o valor persistido em `site_settings` (`key = 'ui_theme'`) no tema tipado,
 * mesclando sobre os defaults e validando com `uiThemeSchema`; qualquer inconsistência
 * (hex inválido, tipo errado, chave desconhecida) devolve `DEFAULT_UI_THEME`.
 *
 * @param raw Valor JSON lido do banco (pode ser `null`/`undefined`/qualquer coisa).
 * @returns Tema válido e completo — nunca parcial.
 * @throws Nunca lança.
 * @example
 * parseStoredUiTheme({ public: { light: { brandPrimary: "#0055AA" } } }).public.light.brandPrimary; // "#0055aa"
 */
export function parseStoredUiTheme(raw: unknown): UiThemeConfig {
  const parsed = uiThemeSchema.safeParse(mergeUiThemeDefaults(raw));
  return parsed.success ? parsed.data : DEFAULT_UI_THEME;
}

/**
 * Pilha de fontes para uma família configurável: `source-serif-4` e `ibm-plex-sans` apontam
 * para a variável do `next/font` carregada no `<html>` (`--font-*`) com fallbacks locais;
 * `system` não depende de download. Usada no CSS dinâmico e na pré-visualização do admin.
 *
 * @param family Família escolhida no `/admin/aparencia`.
 * @returns Valor CSS pronto para `--font-serif`/`--font-sans`.
 * @throws Nunca lança.
 * @example
 * uiFontStack("source-serif-4"); // "var(--font-source-serif-4), Georgia, serif"
 */
export function uiFontStack(family: UiFontFamily): string {
  if (family === "source-serif-4") return "var(--font-source-serif-4), Georgia, serif";
  if (family === "ibm-plex-sans") {
    return "var(--font-ibm-plex-sans), system-ui, -apple-system, sans-serif";
  }
  return "system-ui, sans-serif";
}
