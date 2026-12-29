import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { blockingAxeViolations } from "./a11y-themes";
import { cleanupE2eTestUser } from "./db-cleanup";

/**
 * Aguarda a fronteira de Suspense do layout (`loading.tsx` + streaming RSC) assentar.
 * Enquanto o chunk oculto `div[hidden][id^="S:"]` não é removido pela hidratação, o DOM
 * contém duas cópias dos campos (visível + oculta) e o modo estrito do Playwright acusa
 * violação em `#register-cpf` e afins. Exigir `main` + `h1` garante que o conteúdo real
 * (não o skeleton) já está renderizado.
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
 * Item 6 do PO (issue #87): menu Clientes (`/admin/comercial/clientes`) — criar cliente manualmente
 * (CPF obrigatório + convite), filtrar Todos/Alunos/Gratuitos, abrir o detalhe, liberar acesso
 * à Área do Aluno (matrícula manual em produto) e revogar.
 */
test.describe("Clientes — criar manualmente e liberar Área do Aluno (item 6 do PO)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.105.${((Date.now() + 31) % 200) + 10}`,
    },
  });

  test("cria cliente, vê em Gratuitos, concede acesso (vira Aluno) e revoga", async ({ page }) => {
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
    const adminEmail = `clients-admin-e2e-${suffix}@juliapontes.test`;
    const clientEmail = `clients-client-e2e-${suffix}@juliapontes.test`;
    const clientName = `Cliente E2E ${suffix}`;
    const productId = randomUUID();
    const productTitle = `Curso E2E Clientes ${suffix}`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      // 1. Admin com 2FA verificado (promoção + sessão direto no banco de teste)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Júlia Admin Clientes");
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
        // 2. Produto publicado para a matrícula manual (limpo no finally)
        await pool.query(
          `INSERT INTO products (id, product_type, discipline, level, price_cents, credits_granted, status)
           VALUES ($1, 'RECORDED_COURSE', 'ITALIAN', 'ALL', 49700, 1, 'PUBLISHED')`,
          [productId],
        );
        await pool.query(
          `INSERT INTO product_translations (id, product_id, locale, slug, title, subtitle, description, highlights_json)
           VALUES ($1, $2, 'pt', $3, $4, $5, $6, $7::jsonb)`,
          [
            randomUUID(),
            productId,
            `curso-e2e-clientes-${suffix}`,
            productTitle,
            "Subtítulo do curso E2E",
            "Descrição do curso E2E",
            "[]",
          ],
        );
      }

      // 3. /admin/clientes: heading, axe e criação manual
      await page.goto("/pt/admin/comercial/clientes");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Clientes", exact: true }).first()).toBeVisible();
      const listAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(listAudit.violations)).toEqual([]);

      await page.getByRole("button", { name: "Novo cliente" }).click();
      await page.locator("#client-create-name").fill(clientName);
      await page.locator("#client-create-email").fill(clientEmail);
      await page.locator("#client-create-cpf").fill("529.982.247-25");
      await page.locator("#client-create-phone").fill("+55 (11) 99999-0000");
      await page.getByRole("button", { name: "Criar cliente e enviar convite" }).click();

      const clientRow = page.getByRole("row", { name: new RegExp(clientName) });
      await expect(clientRow).toBeVisible();
      await expect(clientRow.getByText("Gratuito")).toBeVisible();

      // 4. Filtro Gratuitos mostra; filtro Alunos ainda não mostra
      await page.getByRole("radio", { name: "Gratuitos" }).click();
      await expect(clientRow).toBeVisible();
      await page.getByRole("radio", { name: "Alunos" }).click();
      await expect(page.getByRole("row", { name: new RegExp(clientName) })).toHaveCount(0);
      await page.getByRole("radio", { name: "Gratuitos" }).click();
      await expect(clientRow).toBeVisible();

      // 5. Detalhe: sem entitlements → concede acesso ao produto
      await clientRow.getByRole("button", { name: "Ver detalhe" }).click();
      const drawer = page.locator("dialog[open]");
      await expect(drawer).toBeVisible();
      await expect(drawer.getByRole("heading", { name: clientName })).toBeVisible();
      await expect(drawer.getByText("Nenhum acesso concedido ainda.")).toBeVisible();

      await drawer.locator("#client-grant-product").selectOption(productId);
      await drawer.getByRole("button", { name: "Conceder acesso" }).click();
      const accessRegion = drawer.getByRole("region", { name: "Acessos (entitlements)" });
      await expect(accessRegion.getByText(productTitle, { exact: true })).toBeVisible();
      await expect(drawer.getByText("Aluno", { exact: true })).toBeVisible();

      const drawerAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(drawerAudit.violations)).toEqual([]);

      await drawer.getByRole("button", { name: "Fechar detalhe do cliente" }).click();
      await expect(page.locator("dialog[open]")).toHaveCount(0);

      // 6. Passa a aparecer no filtro Alunos com badge Aluno
      await page.getByRole("radio", { name: "Alunos" }).click();
      const studentRow = page.getByRole("row", { name: new RegExp(clientName) });
      await expect(studentRow).toBeVisible();
      await expect(studentRow.getByText("Aluno", { exact: true })).toBeVisible();

      // 7. Revoga o acesso no detalhe → volta a Gratuito
      await studentRow.getByRole("button", { name: "Ver detalhe" }).click();
      const drawer2 = page.locator("dialog[open]");
      await expect(drawer2.getByRole("button", { name: "Revogar" })).toBeVisible();
      await drawer2.getByRole("button", { name: "Revogar" }).click();
      await drawer2.getByRole("button", { name: "Confirmar revogação" }).click();
      await expect(
        drawer2.getByRole("region", { name: "Acessos (entitlements)" }).getByText("Revogado", { exact: false }),
      ).toBeVisible();
      await expect(drawer2.getByText("Gratuito", { exact: true })).toBeVisible();
      await drawer2.getByRole("button", { name: "Fechar detalhe do cliente" }).click();

      await page.getByRole("radio", { name: "Gratuitos" }).click();
      await expect(page.getByRole("row", { name: new RegExp(clientName) })).toBeVisible();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.query(
          "DELETE FROM lesson_credit_ledger WHERE user_id IN (SELECT id FROM users WHERE email = $1)",
          [clientEmail],
        );
        await pool.query(
          "DELETE FROM entitlements WHERE user_id IN (SELECT id FROM users WHERE email = $1)",
          [clientEmail],
        );
        await pool.query(
          "DELETE FROM password_reset_tokens WHERE user_id IN (SELECT id FROM users WHERE email = $1)",
          [clientEmail],
        );
        await pool.query("DELETE FROM users WHERE email = $1", [clientEmail]);
        await pool.query("DELETE FROM product_translations WHERE product_id = $1", [productId]);
        await pool.query("DELETE FROM products WHERE id = $1", [productId]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
