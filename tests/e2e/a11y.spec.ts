import { expect, test } from "@playwright/test";
import { expectAxeCleanInThemes } from "./a11y-themes";

/**
 * Páginas públicas estáveis (sem depender de dados semeados) para o scan axe
 * em desktop e mobile, nos 3 temas (issue #52 — Squad Audit ui-ux #8/#9/#10).
 */
const PUBLIC_PAGES = [
  "/pt",
  "/pt/cursos",
  "/pt/blog",
  "/pt/gratis",
  "/pt/contato",
  "/pt/cookies",
] as const;

test.describe("A11y — axe moderate+ nos 3 temas (desktop e mobile)", () => {
  for (const path of PUBLIC_PAGES) {
    test(`página ${path} sem violações moderate+ em claro, escuro e sépia`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      // O `loading.tsx` (Suspense) também renderiza <main>; aguarda o streaming assentar.
      await expect(page.locator("main")).toHaveCount(1);
      await expect(page.locator("main")).toBeVisible();
      await expectAxeCleanInThemes(page);
    });
  }
});
