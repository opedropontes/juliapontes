import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/**
 * Temas que precisam de scan axe dedicado (issue #43: contraste do tema Escuro;
 * issue #52: os 3 temas Claro, Escuro e Sépia, em desktop e mobile).
 */
export const THEME_AXE_SCAN_TARGETS = ["claro", "escuro", "sepia"] as const;

export type ThemeAxeTarget = (typeof THEME_AXE_SCAN_TARGETS)[number];

/**
 * Impactos do axe considerados bloqueantes a partir da issue #52 (moderate+).
 */
export const BLOCKING_AXE_IMPACTS = ["moderate", "serious", "critical"] as const;

interface AxeViolationLike {
  readonly impact?: string | null;
}

/**
 * Indica se uma violação axe é bloqueante (impacto `moderate`, `serious` ou `critical`).
 *
 * @param violation Violação (ou objeto com `impact`) do axe.
 * @returns `true` para `moderate`, `serious` ou `critical`.
 * @throws Nunca lança.
 *
 * @example
 * blockingAxeViolation({ impact: "moderate" }); // true
 */
export function blockingAxeViolation(violation: AxeViolationLike): boolean {
  return (BLOCKING_AXE_IMPACTS as readonly string[]).includes(violation.impact ?? "");
}

/**
 * Filtra as violações bloqueantes (moderate+) de um resultado axe.
 *
 * @param violations Lista `audit.violations`.
 * @returns Somente as violações com impacto `moderate`, `serious` ou `critical`.
 * @throws Nunca lança.
 *
 * @example
 * const blocking = blockingAxeViolations(audit.violations);
 */
export function blockingAxeViolations<T extends AxeViolationLike>(violations: readonly T[]): T[] {
  return violations.filter(blockingAxeViolation);
}

/**
 * Executa o axe na página atual sob cada tema informado (aplica `data-theme` no `<html>`),
 * falhando em violações `moderate`, `serious` ou `critical` (inclui `color-contrast`),
 * e restaura o atributo.
 *
 * @param page Página Playwright já carregada no estado a auditar.
 * @param targets Temas a percorrer (padrão: claro, escuro e sepia).
 * @returns Promise resolvida quando todos os temas passam sem violações bloqueantes.
 * @throws Se algum tema tiver violação axe `moderate+`.
 *
 * @example
 * await expectAxeCleanInThemes(page); // audita em data-theme="claro", "escuro" e "sepia"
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
      const blocking = blockingAxeViolations(audit.violations);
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
