import { uiFontStack } from "@/domain/content/theme";
import type { UiAdminPalette, UiPalette, UiThemeConfig } from "@/domain/content/types";

function paletteVars(palette: UiPalette): string {
  return (
    [
      `--color-canvas:${palette.canvas}`,
      `--color-surface:${palette.surface}`,
      `--color-subtle:${palette.subtle}`,
      `--color-hairline:${palette.hairline}`,
      `--color-primary:${palette.primary}`,
      `--color-secondary:${palette.secondary}`,
      `--color-onbrand:${palette.onbrand}`,
      `--color-brand-primary:${palette.brandPrimary}`,
      `--color-brand-primary-hover:${palette.brandPrimaryHover}`,
      `--color-brand-secondary:${palette.brandSecondary}`,
      `--color-brand-accent:${palette.brandAccent}`,
    ].join(";") + ";"
  );
}

function adminVars(palette: UiAdminPalette): string {
  return (
    [
      `--admin-bg:${palette.bg}`,
      `--admin-surface:${palette.surface}`,
      `--admin-surface-muted:${palette.surfaceMuted}`,
      `--admin-border:${palette.border}`,
      `--admin-border-strong:${palette.borderStrong}`,
      `--admin-text:${palette.text}`,
      `--admin-text-muted:${palette.textMuted}`,
      `--admin-accent:${palette.accent}`,
      `--admin-accent-hover:${palette.accentHover}`,
      `--admin-on-accent:${palette.onAccent}`,
    ].join(";") + ";"
  );
}

/**
 * Monta o CSS dinâmico do tema configurável (`/admin/aparencia` — ADR-0011 §4), injetado
 * no `<head>` do layout `[locale]` (vale para site público e admin):
 * - `:root:root` e `:root:root[data-theme="…"]` dobram a especificidade para vencer o
 *   `@theme static`/`:root[data-theme=…]` de `tokens.css` sem `!important`;
 * - `.jp-admin-studio.jp-admin-studio` (0,2,0) vence o bloco claro de `tokens.css` (0,1,0)
 *   independentemente da ordem no `<head>`, mas perde para os blocos de leitura
 *   Sépia/Escuro (`:root[data-theme=…] .jp-admin-studio` = 0,3,0): neles o Estúdio mantém a
 *   paleta escura/sépia do design system (com os tokens derivados `--admin-alert-soft`,
 *   `--admin-positive-soft`, etc. coerentes — a paleta configurável do admin é uma só);
 * - o bloco do admin recebe somente variáveis `--admin-*`.
 *
 * @param theme Tema validado (`uiThemeSchema`, hex em minúsculas).
 * @returns Texto CSS pronto para `<style nonce>`.
 * @throws Nunca lança.
 * @example
 * const css = buildThemeCss(DEFAULT_UI_THEME);
 * css.startsWith(":root:root{--color-canvas:#f6f2ea;"); // true
 */
export function buildThemeCss(theme: UiThemeConfig): string {
  return [
    `:root:root{${paletteVars(theme.public.light)}}`,
    `:root:root[data-theme="sepia"]{${paletteVars(theme.public.sepia)}}`,
    `:root:root[data-theme="escuro"]{${paletteVars(theme.public.dark)}}`,
    `@media (prefers-color-scheme: dark){:root:root:not([data-theme]){${paletteVars(theme.public.dark)}}}`,
    `.jp-admin-studio.jp-admin-studio{${adminVars(theme.admin)}}`,
    `:root:root{--font-serif:${uiFontStack(theme.fonts.serif)};--font-sans:${uiFontStack(theme.fonts.sans)}}`,
  ].join("\n");
}
