/**
 * Contrato do tema configurável (ADR-0011 §4 — item 4 do PO). O schema Zod vive no domínio
 * (`src/domain/content/theme-schema.ts`) para que `DEFAULT_UI_THEME` e o parser do valor
 * persistido usem exatamente o mesmo contrato; esta é a fronteira canônica de importação
 * para rotas, serviços e testes de contrato.
 */
export {
  hexColorSchema,
  uiAdminPaletteSchema,
  uiFontFamilySchema,
  uiPaletteSchema,
  uiThemeSchema,
  type UiAdminPalette,
  type UiFontFamily,
  type UiPalette,
  type UiThemeBrand,
  type UiThemeConfig,
  type UiThemeFonts,
  type UiThemePaletteName,
} from "@/domain/content/theme-schema";
