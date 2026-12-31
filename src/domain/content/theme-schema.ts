import { z } from "zod";

/**
 * Cor hexadecimal `#RRGGBB` normalizada em minúsculas (a saída do contrato é sempre
 * minúscula — o CSS gerado e o `getComputedStyle` do E2E comparam sem ambiguidade).
 */
export const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-f]{6}$/iu, { message: "Cor deve estar no formato #RRGGBB." })
  .transform((value) => value.toLowerCase());

/** Paleta do site público (`light`/`sepia`/`dark`) — espelha os tokens de `tokens.css`. */
export const uiPaletteSchema = z
  .object({
    canvas: hexColorSchema,
    surface: hexColorSchema,
    subtle: hexColorSchema,
    hairline: hexColorSchema,
    primary: hexColorSchema,
    secondary: hexColorSchema,
    onbrand: hexColorSchema,
    brandPrimary: hexColorSchema,
    brandPrimaryHover: hexColorSchema,
    brandSecondary: hexColorSchema,
    brandAccent: hexColorSchema,
  })
  .strict();

/** Paleta própria do Estúdio Administrativo (bloco `.jp-admin-studio`). */
export const uiAdminPaletteSchema = z
  .object({
    bg: hexColorSchema,
    surface: hexColorSchema,
    surfaceMuted: hexColorSchema,
    border: hexColorSchema,
    borderStrong: hexColorSchema,
    text: hexColorSchema,
    textMuted: hexColorSchema,
    accent: hexColorSchema,
    accentHover: hexColorSchema,
    onAccent: hexColorSchema,
  })
  .strict();

/** Famílias tipográficas disponíveis — as duas carregadas por `next/font` + fallback do sistema. */
export const uiFontFamilySchema = z.enum(["source-serif-4", "ibm-plex-sans", "system"]);

/**
 * Tema completo configurável no `/admin/aparencia` (ADR-0011 §4): paletas dos 3 temas do
 * site público + paleta do admin, famílias de fonte e marca (logo claro/escuro + favicon).
 *
 * @example
 * uiThemeSchema.parse({ ...DEFAULT_UI_THEME, fonts: { serif: "ibm-plex-sans", sans: "system" } });
 */
export const uiThemeSchema = z
  .object({
    public: z
      .object({
        light: uiPaletteSchema,
        sepia: uiPaletteSchema,
        dark: uiPaletteSchema,
      })
      .strict(),
    admin: uiAdminPaletteSchema,
    fonts: z
      .object({
        serif: uiFontFamilySchema,
        sans: uiFontFamilySchema,
      })
      .strict(),
    brand: z
      .object({
        logoLightAssetId: z.string().uuid().nullable(),
        logoDarkAssetId: z.string().uuid().nullable(),
        logoAltPt: z.string().trim().max(200).default(""),
        logoAltIt: z.string().trim().max(200).default(""),
        faviconAssetId: z.string().uuid().nullable(),
      })
      .strict(),
  })
  .strict();

/** Paleta do site público (`light` | `sepia` | `dark`). */
export type UiPalette = z.infer<typeof uiPaletteSchema>;
/** Paleta do Estúdio Administrativo (`.jp-admin-studio`). */
export type UiAdminPalette = z.infer<typeof uiAdminPaletteSchema>;
/** Família tipográfica configurável (`source-serif-4` | `ibm-plex-sans` | `system`). */
export type UiFontFamily = z.infer<typeof uiFontFamilySchema>;
/** Par de famílias tipográficas (títulos em `serif`, interface em `sans`). */
export type UiThemeFonts = UiThemeConfig["fonts"];
/** Marca configurável: logo claro/escuro, textos alternativos PT/IT e favicon. */
export type UiThemeBrand = UiThemeConfig["brand"];
/** Tema completo da aparência (site público + admin + fontes + marca). */
export type UiThemeConfig = z.infer<typeof uiThemeSchema>;
/** Nome de paleta do tema (usado nos pares de contraste). */
export type UiThemePaletteName = "light" | "sepia" | "dark" | "admin";
