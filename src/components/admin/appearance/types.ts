import type {
  UiAdminPalette,
  UiFontFamily,
  UiPalette,
  UiThemeBrand,
  UiThemeConfig,
  UiThemePaletteName,
} from "@/domain/content/types";

/** Paleta editável no `/admin/aparencia`: as 3 do site público + a do admin. */
export type AppearancePaletteKey = UiThemePaletteName;

/** Chaves de cor da paleta do site público (ordem de exibição). */
export const SITE_TOKEN_KEYS: readonly (keyof UiPalette)[] = [
  "canvas",
  "surface",
  "subtle",
  "hairline",
  "primary",
  "secondary",
  "onbrand",
  "brandPrimary",
  "brandPrimaryHover",
  "brandSecondary",
  "brandAccent",
];

/** Chaves de cor da paleta do admin (ordem de exibição). */
export const ADMIN_TOKEN_KEYS: readonly (keyof UiAdminPalette)[] = [
  "bg",
  "surface",
  "surfaceMuted",
  "border",
  "borderStrong",
  "text",
  "textMuted",
  "accent",
  "accentHover",
  "onAccent",
];

/** Famílias tipográficas oferecidas nos selects (as duas do `next/font` + sistema). */
export const FONT_OPTIONS: readonly UiFontFamily[] = ["source-serif-4", "ibm-plex-sans", "system"];

/** `accept` do input de upload de marca: PNG, WEBP e SVG (regra do PO). */
export const BRAND_UPLOAD_ACCEPT = "image/png,image/webp,image/svg+xml";
/** Formatos aceitos como logo/favicon (o servidor revalida). */
export const BRAND_ASSET_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/webp",
  "image/svg+xml",
]);
/** Teto de 1 MB para logo/favicon (validado no cliente e no servidor). */
export const BRAND_MAX_UPLOAD_BYTES = 1024 * 1024;

/** Campo de asset da marca editável no painel de marca. */
export type BrandAssetSlot = "logoLightAssetId" | "logoDarkAssetId" | "faviconAssetId";

/**
 * Verifica se o texto é uma cor hexadecimal `#RRGGBB` válida.
 *
 * @param value Texto digitado no campo hex.
 * @returns `true` para `#` + 6 dígitos hexadecimais.
 * @throws Nunca lança.
 * @example
 * isHexColor(" #0055AA "); // true
 */
export function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/iu.test(value.trim());
}

/**
 * Converte o par de contraste (`primary×canvas`) na chave de mensagem `pairs.*`.
 *
 * @param pair Par no formato `frente×fundo` devolvido por `evaluateContrast`.
 * @returns Chave com `_` no lugar de `×` (ex.: `primary_canvas`).
 * @throws Nunca lança.
 * @example
 * contrastPairKey("text×bg"); // "text_bg"
 */
export function contrastPairKey(pair: string): string {
  return pair.replace("×", "_");
}

/**
 * Lista as chaves de cor da paleta selecionada (site × admin).
 *
 * @param palette Paleta ativa (`light` | `sepia` | `dark` | `admin`).
 * @returns Nomes de token na ordem de exibição.
 * @throws Nunca lança.
 * @example
 * paletteTokenKeys("admin").includes("onAccent"); // true
 */
export function paletteTokenKeys(palette: AppearancePaletteKey): readonly string[] {
  return palette === "admin" ? ADMIN_TOKEN_KEYS : SITE_TOKEN_KEYS;
}

/**
 * Lê a cor atual de um token da paleta selecionada.
 *
 * @param theme Tema em edição.
 * @param palette Paleta ativa.
 * @param token Nome do token (ex.: `brandPrimary`).
 * @returns Cor `#rrggbb`.
 * @throws Nunca lança.
 * @example
 * paletteColor(DEFAULT_UI_THEME, "light", "brandPrimary"); // "#8e3524"
 */
export function paletteColor(
  theme: UiThemeConfig,
  palette: AppearancePaletteKey,
  token: string,
): string {
  const source: Readonly<Record<string, string>> =
    palette === "admin"
      ? (theme.admin as unknown as Readonly<Record<string, string>>)
      : (theme.public[palette] as unknown as Readonly<Record<string, string>>);
  return source[token] ?? "#000000";
}

/**
 * Devolve uma cópia imutável do tema com uma cor alterada na paleta selecionada.
 *
 * @param theme Tema em edição.
 * @param palette Paleta ativa.
 * @param token Nome do token.
 * @param hex Nova cor `#rrggbb` (minúscula).
 * @returns Novo tema (não muta o original).
 * @throws Nunca lança.
 * @example
 * setPaletteColor(DEFAULT_UI_THEME, "light", "brandPrimary", "#0055aa").public.light.brandPrimary; // "#0055aa"
 */
export function setPaletteColor(
  theme: UiThemeConfig,
  palette: AppearancePaletteKey,
  token: string,
  hex: string,
): UiThemeConfig {
  if (palette === "admin") {
    const admin = { ...theme.admin, [token]: hex } as UiAdminPalette;
    return { ...theme, admin };
  }
  const nextPalette = { ...theme.public[palette], [token]: hex } as UiPalette;
  return { ...theme, public: { ...theme.public, [palette]: nextPalette } };
}

/**
 * Devolve uma cópia imutável do campo `brand` com o asset de um slot trocado (ou removido).
 *
 * @param brand Marca em edição.
 * @param slot Campo do asset (`logoLightAssetId` | `logoDarkAssetId` | `faviconAssetId`).
 * @param assetId UUID do asset ou `null` para remover.
 * @returns Nova marca.
 * @throws Nunca lança.
 * @example
 * withBrandAsset(DEFAULT_UI_THEME.brand, "faviconAssetId", null).faviconAssetId; // null
 */
export function withBrandAsset(
  brand: UiThemeBrand,
  slot: BrandAssetSlot,
  assetId: string | null,
): UiThemeBrand {
  return { ...brand, [slot]: assetId } as UiThemeBrand;
}
