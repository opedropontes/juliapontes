import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** Temas que precisam de scan axe dedicado (issue #43: contraste do tema Escuro). */
export const THEME_AXE_SCAN_TARGETS = ["escuro", "sepia"] as const;

export type ThemeAxeTarget = (typeof THEME_AXE_SCAN_TARGETS)[number];

/**
 * Executa o axe na página atual sob cada tema informado (aplica `data-theme` no `<html>`),
 * falhando em violações `critical`/`serious` (inclui `color-contrast`), e restaura o atributo.
 *
 * @param page Página Playwright já carregada no estado a auditar.
 * @param targets Temas a percorrer (padrão: escuro e sepia).
 * @returns Promise resolvida quando todos os temas passam sem violações bloqueantes.
 * @throws Se algum tema tiver violação axe `critical` ou `serious`.
 *
 * @example
 * await expectAxeCleanInThemes(page); // audita em data-theme="escuro" e "sepia"
 */
export async function expectAxeCleanInThemes(
  page: Page,
  targets: readonly ThemeAxeTarget[] = THEME_AXE_SCAN_TARGETS,
): Promise<void> {
  const previousTheme = await page.evaluate(() =>
    document.documentElement.getAttribute("data-theme"),
  );

  try {
    for (const theme of targets) {
      await page.evaluate((next) => {
        document.documentElement.setAttribute("data-theme", next);
      }, theme);
      await page.waitForTimeout(400);

      const audit = await new AxeBuilder({ page }).analyze();
      const blocking = audit.violations.filter(
        (violation) => violation.impact === "critical" || violation.impact === "serious",
      );
      expect(
        blocking,
        `violações axe no tema ${theme}: ${blocking
          .map((violation) => `${violation.id} (${violation.nodes.length} nó(s))`)
          .join("; ")}`,
      ).toEqual([]);
    }
  } finally {
    await page.evaluate((previous) => {
      if (previous === null) document.documentElement.removeAttribute("data-theme");
      else document.documentElement.setAttribute("data-theme", previous);
    }, previousTheme);
  }
}
