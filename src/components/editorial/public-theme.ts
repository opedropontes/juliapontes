import { cache } from "react";
import { DEFAULT_UI_THEME } from "@/domain/content/theme";
import type { UiThemeConfig } from "@/domain/content/types";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { logger } from "@/infrastructure/logging/logger";

/**
 * Carrega o tema configurável do site/admin (`site_settings` key `ui_theme` — ADR-0011 §4)
 * para o render público. Envolvido em `cache()` do React: o layout `[locale]`
 * (`generateMetadata` + `<style>` dinâmico) e o `SiteHeader` (logo) compartilham a mesma
 * consulta dentro de uma requisição. Em falha de banco/ambiente registra `site_theme.fallback`
 * e devolve `DEFAULT_UI_THEME` — o CSS estático de `tokens.css` continua valendo.
 *
 * @returns Tema completo (sempre válido; default = espelho de `tokens.css`).
 * @throws Nunca lança — falhas do serviço caem no tema padrão.
 * @example
 * const theme = await loadPublicUiTheme();
 * theme.brand.logoLightAssetId; // null | uuid do asset de mídia
 */
export const loadPublicUiTheme = cache(async (): Promise<UiThemeConfig> => {
  const container = createContentContainer();
  if (container.ok) {
    try {
      return await container.data.contentService.getUiTheme();
    } catch (error) {
      logger.warn("site_theme.fallback", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return DEFAULT_UI_THEME;
});
