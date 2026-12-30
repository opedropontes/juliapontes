import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { blockingAxeViolations } from "./a11y-themes";
import {
  cleanupE2eNavigationItems,
  cleanupE2eSiteTexts,
  cleanupE2eTestUser,
} from "./db-cleanup";

// Destino aponta para uma rota existente (`/sobre?…`) — evita prefetch 404 do Next no <Link>.
const MENU_HREF_PREFIX = "/sobre?e2e-menu";

/**
 * Aguarda a fronteira de Suspense do layout (`loading.tsx` + streaming RSC) assentar:
 * enquanto o chunk oculto `div[hidden][id^="S:"]` não é removido pela hidratação, o DOM
 * contém duas cópias dos campos e o modo estrito do Playwright acusa violação em `#register-cpf`.
 */
async function waitForStreamedPage(page: import("@playwright/test").Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document.querySelectorAll('div[hidden][id^="S:"]').length === 0 &&
      document.querySelectorAll("main").length === 1 &&
      document.querySelector("h1") !== null,
  );
}

/**
 * Item 3 do PO (issue #84) no fluxo da Fase F (#126): textos da UI e menu único com flags
 * Cabeçalho/Rodapé agora vivem nas abas `/admin/site/aparencia?tab=textos` e `?tab=menu`.
 * Edita `nav.catalog` PT → `/pt` exibe o novo rótulo no header → restaura o padrão.
 * Depois cria um item só no cabeçalho → aparece em `/pt` → tenta salvar sem nenhuma flag
 * (recusado) → liga Rodapé → aparece nos dois → exclui → volta ao fallback.
 */
test.describe("Textos e menus configuráveis — /admin/site/aparencia?tab= (item 3 do PO + Fase F)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.106.${((Date.now() + 91) % 200) + 10}`,
    },
  });

  test("edita nav.catalog PT e restaura; cria item no cabeçalho, valida flags e exclui", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("status of 401")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const uniqueEmail = `site-ui-e2e-${Date.now()}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await cleanupE2eSiteTexts(["nav.catalog"]);
      await cleanupE2eNavigationItems(MENU_HREF_PREFIX);

      // 1. Cria conta e promove a ADMIN com sessão verificada em 2FA (content:manage_site_ui)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Admin Textos Teste");
      await page.locator("#register-cpf").fill("529.982.247-25");
      await page.getByLabel("Endereço de e-mail").fill(uniqueEmail);
      await page.getByLabel("Criar senha").fill("SenhaForteAdmin2026!");
      await page.getByLabel("Data de nascimento").fill("1990-05-20");
      await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
      await page.getByRole("button", { name: "Criar conta" }).click();
      await expect(page).toHaveURL(/\/pt\/conta/);

      if (pool) {
        const uRes = await pool.query<{ id: string }>(
          "UPDATE users SET role = 'ADMIN' WHERE email = $1 RETURNING id",
          [uniqueEmail],
        );
        const userId = uRes.rows[0]?.id;
        if (userId) {
          await pool.query(
            "UPDATE sessions SET two_factor_verified_at = NOW() WHERE user_id = $1",
            [userId],
          );
        }
      }

      // 2. Aba Textos da Aparência: textos da UI com o namespace nav por padrão
      await page.goto("/pt/admin/site/aparencia?tab=textos");
      await waitForStreamedPage(page);
      await expect(
        page.getByRole("heading", { name: "Aparência do site e do admin", exact: true }),
      ).toBeVisible();
      const catalogPtInput = page.getByLabel("Texto personalizado de nav.catalog em Português");
      await expect(catalogPtInput).toBeVisible();
      const pageAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(pageAudit.violations)).toEqual([]);

      // 3. Edita o override PT de nav.catalog e salva em lote
      await catalogPtInput.fill("Cursos e Materiais E2E");
      await page.getByRole("button", { name: "Salvar alterações" }).click();
      await expect(page.getByText("Textos salvos.").last()).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Restaurar o padrão de nav.catalog em Português" }),
      ).toBeVisible();

      // 4. Site público /pt mostra o novo rótulo no header (IT continua com o padrão)
      await page.goto("/pt");
      const headerPt = page.getByRole("navigation", { name: "Navegação principal", exact: true });
      await expect(headerPt.getByRole("link", { name: "Cursos e Materiais E2E" })).toBeVisible();
      await page.goto("/it");
      const headerIt = page.getByRole("navigation", { name: "Navigazione principale", exact: true });
      await expect(headerIt.getByRole("link", { name: "Corsi & Materiali" })).toBeVisible();

      // 5. Restaura o padrão (value null) → /pt volta ao texto original
      await page.goto("/pt/admin/site/aparencia?tab=textos");
      await waitForStreamedPage(page);
      await page
        .getByRole("button", { name: "Restaurar o padrão de nav.catalog em Português" })
        .click();
      await expect(page.getByText("Texto restaurado ao padrão.").last()).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Restaurar o padrão de nav.catalog em Português" }),
      ).toHaveCount(0);
      await page.goto("/pt");
      await expect(headerPt.getByRole("link", { name: "Cursos & Materiais" })).toBeVisible();

      // 6. Aba Menu: lista única; adiciona item só no Cabeçalho (flags padrão: Cabeçalho on, Rodapé off)
      await page.goto("/pt/admin/site/aparencia?tab=menu");
      await waitForStreamedPage(page);
      const menuPanel = page
        .locator("main section")
        .filter({ has: page.getByRole("heading", { name: "Itens de menu", exact: true }) });
      await expect(menuPanel).toBeVisible();
      await menuPanel.getByRole("button", { name: "Adicionar item", exact: true }).click();
      const newRow = menuPanel.locator("li").last();
      await newRow.getByLabel("Rótulo em português").fill("Menu E2E");
      await newRow.getByLabel("Rótulo em italiano").fill("Menu E2E IT");
      await newRow
        .getByLabel("Destino (ex.: /cursos ou https://…)")
        .fill(`${MENU_HREF_PREFIX}-cabecalho`);
      await newRow.getByLabel("Posição").fill("5");
      await expect(newRow.getByLabel("Cabeçalho", { exact: true })).toBeChecked();
      await expect(newRow.getByLabel("Rodapé", { exact: true })).not.toBeChecked();
      const navAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(navAudit.violations)).toEqual([]);
      await newRow.getByRole("button", { name: "Salvar item" }).click();
      await expect(page.getByText("Item de menu salvo.").last()).toBeVisible();

      // 7. Com Cabeçalho=true/Rodapé=false, o item aparece só no header público (/pt e /it)
      await page.goto("/pt");
      await expect(headerPt.getByRole("link", { name: "Menu E2E" })).toBeVisible();
      await expect(page.locator("footer").getByRole("link", { name: "Menu E2E" })).toHaveCount(0);
      await page.goto("/it");
      await expect(headerIt.getByRole("link", { name: "Menu E2E IT" })).toBeVisible();

      // 8. Ambas as flags desmarcadas → validação recusa (FR-003); depois liga Rodapé → aparece nos dois
      await page.goto("/pt/admin/site/aparencia?tab=menu");
      await waitForStreamedPage(page);
      const savedRow = page
        .locator("main section li")
        .filter({ hasText: `${MENU_HREF_PREFIX}-cabecalho` });
      await expect(savedRow).toBeVisible();
      await savedRow.getByLabel("Cabeçalho", { exact: true }).uncheck();
      await savedRow.getByRole("button", { name: "Salvar item" }).click();
      await expect(page.getByText("marque Cabeçalho e/ou Rodapé", { exact: false })).toBeVisible();
      await savedRow.getByLabel("Cabeçalho", { exact: true }).check();
      await savedRow.getByLabel("Rodapé", { exact: true }).check();
      await savedRow.getByRole("button", { name: "Salvar item" }).click();
      await expect(page.getByText("Item de menu salvo.").last()).toBeVisible();

      await page.goto("/pt");
      await expect(headerPt.getByRole("link", { name: "Menu E2E" })).toBeVisible();
      await expect(page.locator("footer").getByRole("link", { name: "Menu E2E" })).toBeVisible();

      // 9. Exclui o item no Estúdio → header/footer voltam ao fallback padrão
      await page.goto("/pt/admin/site/aparencia?tab=menu");
      await waitForStreamedPage(page);
      const menuPanelAfter = page
        .locator("main section")
        .filter({ has: page.getByRole("heading", { name: "Itens de menu", exact: true }) });
      const navItemCard = menuPanelAfter.locator("li", {
        hasText: `${MENU_HREF_PREFIX}-cabecalho`,
      });
      await expect(navItemCard).toBeVisible();
      await navItemCard.getByRole("button", { name: "Excluir" }).click();
      await page.getByRole("button", { name: "Excluir item", exact: true }).click();
      await expect(page.getByText("Item de menu excluído.").last()).toBeVisible();
      await expect(navItemCard).toHaveCount(0);
      await expect(menuPanelAfter.getByText("Nenhum item configurado")).toBeVisible();

      await page.goto("/pt");
      await expect(headerPt.getByRole("link", { name: "Menu E2E" })).toHaveCount(0);
      await expect(page.locator("footer").getByRole("link", { name: "Menu E2E" })).toHaveCount(0);
      await expect(headerPt.getByRole("link", { name: "Cursos & Materiais" })).toBeVisible();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await cleanupE2eSiteTexts(["nav.catalog"]);
      await cleanupE2eNavigationItems(MENU_HREF_PREFIX);
      await cleanupE2eTestUser(uniqueEmail);
      if (pool) await pool.end();
    }
  });
});