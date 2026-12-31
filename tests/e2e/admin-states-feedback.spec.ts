// Spec: docs/specs/0006-ux-07-ux-10-ux-12-estados-feedback.md
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { blockingAxeViolations } from "./a11y-themes";
import { cleanupE2eTestUser } from "./db-cleanup";

/**
 * Aguarda a fronteira de Suspense do layout (`loading.tsx` + streaming RSC) assentar.
 */
async function waitForStreamedPage(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document.querySelectorAll('div[hidden][id^="S:"]').length === 0 &&
      document.querySelectorAll("main").length === 1 &&
      document.querySelector("h1") !== null,
  );
}

/**
 * Atrasa a resposta da rota (RSC ou API) por `delayMs` para observar o estado de carregamento.
 *
 * @param delayMs Milissegundos de atraso antes de continuar a requisição.
 * @returns Handler de rota do Playwright.
 * @throws Nunca lança (propaga falhas do `route.continue`).
 * @example
 * await page.route(slowNewsletterApi, delayed(2000));
 */
function delayed(delayMs: number): (route: Route) => Promise<void> {
  return async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.continue();
  };
}

/**
 * Issue #148 · UX v3 T-F — UX-07 (navegação com indicador acessível), UX-10 (estado vazio com CTA)
 * e UX-12 (busca/filtro com carregamento acessível) no Estúdio Administrativo.
 */
test.describe("Estados do Estúdio — navegação, vazio e busca (UX-07/UX-10/UX-12)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.118.${((Date.now() + 41) % 200) + 10}`,
    },
  });

  test("navegação mostra skeleton acessível; busca anuncia carregamento e o vazio filtrado tem CTA", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("status of 401")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const adminEmail = `states-admin-e2e-${suffix}@juliapontes.test`;
    const subscriberEmail = `states-news-e2e-${suffix}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;
    const slowNewsletterRoute = "**/pt/admin/site/newsletter**";
    const slowNewsletterApi = "**/api/admin/newsletter**";

    try {
      // 1. Admin com 2FA verificado (promoção + sessão direto no banco de teste)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Admin Estados Teste");
      await page.locator("#register-cpf").fill("529.982.247-25");
      await page.getByLabel("Endereço de e-mail").fill(adminEmail);
      await page.getByLabel("Criar senha").fill("SenhaForteAdmin2026!");
      await page.getByLabel("Data de nascimento").fill("1990-05-20");
      await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
      await page.getByRole("button", { name: "Criar conta" }).click();
      await expect(page).toHaveURL(/\/pt\/conta/);

      if (pool) {
        const uRes = await pool.query<{ id: string }>(
          "UPDATE users SET role = 'ADMIN' WHERE email = $1 RETURNING id",
          [adminEmail],
        );
        const adminId = uRes.rows[0]?.id;
        if (adminId) {
          await pool.query(
            "UPDATE sessions SET two_factor_verified_at = NOW() WHERE user_id = $1",
            [adminId],
          );
        }
        await pool.query(
          "INSERT INTO newsletter_subscribers (id, email, locale, status, source) VALUES ($1, $2, 'pt', 'CONFIRMED', 'page')",
          [randomUUID(), subscriberEmail],
        );
      }

      // 2. FR-001/UX-07 — com o RSC da rota atrasado, o link pendente (`useLinkStatus`) anuncia
      // "Carregando página…" e exibe a barra ultrafina `jp-route-progress` (data-pending=true).
      await page.route(slowNewsletterRoute, delayed(2200));
      await page.goto("/pt/admin/site/artigos");
      await waitForStreamedPage(page);
      await page.getByRole("link", { name: "Newsletter" }).first().click();

      const navPending = page.locator('[role="status"]', { hasText: "Carregando página" });
      await expect(navPending).toHaveCount(1);
      await expect(page.locator('.jp-route-progress[data-pending="true"]')).toHaveCount(1);

      await expect(page.getByRole("heading", { name: "Newsletter", level: 1 })).toBeVisible({
        timeout: 15_000,
      });
      await expect(navPending).toHaveCount(0);
      await page.unroute(slowNewsletterRoute);

      // 3. FR-003/UX-12 — busca com API atrasada anuncia o carregamento (role=status + aria-busy)
      await expect(page.getByRole("row", { name: new RegExp(subscriberEmail) })).toBeVisible();
      await page.route(slowNewsletterApi, delayed(2000));
      await page.getByLabel("Buscar por e-mail").fill(subscriberEmail);

      const listLoadingStatus = page.locator('[role="status"]', {
        hasText: "Carregando inscritos",
      });
      await expect(listLoadingStatus).toBeAttached();
      await expect(page.locator('.jp-table-wrap[aria-busy="true"]')).toBeVisible();
      await expect(page.getByRole("row", { name: new RegExp(subscriberEmail) })).toBeVisible();
      await expect(listLoadingStatus).toHaveCount(0);
      await page.unroute(slowNewsletterApi);

      // 4. FR-002/UX-10 — busca sem resultado mostra o vazio filtrado com CTA "Limpar filtros"
      await page.route(slowNewsletterApi, delayed(600));
      await page.getByLabel("Buscar por e-mail").fill(`nao-existe-${suffix}@juliapontes.test`);
      await expect(page.getByText("Nenhum inscrito encontrado com esses filtros")).toBeVisible();
      const clearFilters = page.getByRole("button", { name: "Limpar filtros" });
      await expect(clearFilters).toBeVisible();
      await expect(page.locator(".jp-skeleton")).toHaveCount(0);

      await clearFilters.click();
      await expect(page.getByLabel("Buscar por e-mail")).toHaveValue("");
      await expect(page.getByRole("row", { name: new RegExp(subscriberEmail) })).toBeVisible();
      await page.unroute(slowNewsletterApi);

      // 5. axe sem violações bloqueantes no painel com o novo CTA e anúncio
      const audit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(audit.violations)).toEqual([]);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.query("DELETE FROM newsletter_subscribers WHERE email = $1", [subscriberEmail]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
