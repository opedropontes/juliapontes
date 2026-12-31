import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { blockingAxeViolations } from "./a11y-themes";
import { cleanupE2eTestUser } from "./db-cleanup";

/**
 * Aguarda a fronteira de Suspense do layout (`loading.tsx` + streaming RSC) assentar.
 * Enquanto o chunk oculto `div[hidden][id^="S:"]` não é removido pela hidratação, o DOM
 * contém duas cópias de campos e botões (visível + oculta).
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
 * Item 11 do PO (issue #92): abas Relatórios e Assinaturas no Comercial — período com presets
 * e comparação Δ%, KPIs de vendas, receita por produto, Curva ABC, export CSV e lista de
 * assinaturas com busca/status/paginação.
 */
test.describe("Comercial — relatórios comparados, Curva ABC e assinaturas (item 11 do PO)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.106.${((Date.now() + 43) % 200) + 10}`,
    },
  });

  test("abre a aba Relatórios, troca o período, exporta CSV, lista assinaturas e passa no axe", async ({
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
    const adminEmail = `reports-admin-e2e-${suffix}@juliapontes.test`;
    const productId = randomUUID();
    const productTitle = `Curso E2E Relatórios ${suffix}`;
    const planId = randomUUID();
    const planTitle = `Clube E2E Relatórios ${suffix}`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      // 1. Admin com 2FA verificado (promoção + sessão direto no banco de teste)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Júlia Admin Relatórios");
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
          // 2. Produtos (curso avulso + plano de assinatura) publicados e comprados agora
          await pool.query(
            `INSERT INTO products (id, product_type, discipline, level, price_cents, credits_granted, status)
             VALUES ($1, 'RECORDED_COURSE', 'ITALIAN', 'ALL', 19700, 1, 'PUBLISHED')`,
            [productId],
          );
          await pool.query(
            `INSERT INTO product_translations (id, product_id, locale, slug, title, subtitle, description, highlights_json)
             VALUES ($1, $2, 'pt', $3, $4, 'Subtítulo E2E', 'Descrição E2E', '[]'::jsonb)`,
            [randomUUID(), productId, `curso-e2e-relatorios-${suffix}`, productTitle],
          );
          await pool.query(
            `INSERT INTO products (id, product_type, discipline, level, price_cents, billing_interval, credits_granted, status)
             VALUES ($1, 'SUBSCRIPTION_PLAN', 'ITALIAN', 'ALL', 9970, 'MONTHLY', 1, 'PUBLISHED')`,
            [planId],
          );
          await pool.query(
            `INSERT INTO product_translations (id, product_id, locale, slug, title, subtitle, description, highlights_json)
             VALUES ($1, $2, 'pt', $3, $4, 'Subtítulo E2E', 'Descrição E2E', '[]'::jsonb)`,
            [randomUUID(), planId, `clube-e2e-relatorios-${suffix}`, planTitle],
          );
          const orderId = randomUUID();
          await pool.query(
            `INSERT INTO orders (id, user_id, status, subtotal_cents, discount_cents, total_cents, payment_method, idempotency_key, paid_at, created_at, updated_at)
             VALUES ($1, $2, 'PAID', 19700, 0, 19700, 'PIX', $3, NOW(), NOW(), NOW())`,
            [orderId, adminId, `idem-e2e-rel-${suffix}`],
          );
          await pool.query(
            `INSERT INTO order_items (id, order_id, product_id, cohort_id, unit_price_cents, quantity)
             VALUES ($1, $2, $3, NULL, 19700, 1)`,
            [randomUUID(), orderId, productId],
          );
          await pool.query(
            `INSERT INTO subscriptions (id, user_id, product_id, provider, provider_subscription_id, status, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at)
             VALUES ($1, $2, $3, 'ASAAS', $4, 'ACTIVE', NOW(), NOW() + INTERVAL '30 days', false, NOW(), NOW())`,
            [randomUUID(), adminId, planId, `sub-e2e-rel-${suffix}`],
          );
        }
      }

      // 3. /admin/relatorios → Relatórios comerciais (grupo Visão geral)
      const overviewResponse = page.waitForResponse(
        (res) => res.url().includes("/api/admin/reports/overview") && res.status() === 200,
      );
      await page.goto("/pt/admin/relatorios");
      await waitForStreamedPage(page);
      await overviewResponse;
      await expect(page.getByRole("heading", { name: "Relatórios", exact: true })).toBeVisible();

      await expect(page.getByRole("heading", { name: "Relatórios comerciais" })).toBeVisible();
      await expect(page.getByRole("radio", { name: "Mês atual" })).toBeChecked();
      await expect(page.getByRole("heading", { name: "Resumo de vendas" })).toBeVisible();
      await expect(page.getByText("Receita bruta")).toBeVisible();

      // Receita por produto (R2): linha do produto comprado no período
      const productRow = page.getByRole("row", { name: new RegExp(productTitle) });
      await expect(productRow).toBeVisible();
      await expect(productRow).toContainText("197,00");

      // Curva ABC (R10): cliente comprador aparece e classe A é exibida
      const abcRegion = page.getByRole("region", { name: "Curva ABC" });
      await expect(abcRegion).toBeVisible();
      const customerRow = abcRegion.getByRole("row", { name: /Júlia Admin Relatórios/ });
      await expect(customerRow).toBeVisible();
      await expect(customerRow).toContainText(/Classe [ABC]/);

      // UX-15 (issue #150): títulos de seção dos relatórios na escala do DS — h2/h3 ≥ 14px,
      // nunca em text-meta (12px). Spec: docs/specs/0012-ux-15-hierarquia-titulos.md — FR-006
      const smallReportHeadings = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>("main h2, main h3"))
          .map((el) => ({
            tag: el.tagName.toLowerCase(),
            text: (el.textContent ?? "").trim().slice(0, 60),
            fontSize: Number.parseFloat(getComputedStyle(el).fontSize),
          }))
          .filter((heading) => heading.text !== "" && heading.fontSize < 14),
      );
      expect(smallReportHeadings, "h2/h3 abaixo de 14px em /admin/relatorios").toEqual([]);

      // UX-16 (issue #150): raios do Estúdio tokenizados — todo elemento de <main> em
      // /admin/relatorios tem border-top-left-radius computado na escala {0, 10, 12, 16, 999}px
      // (rounded-none/control/card/bento/pill). Spec: docs/specs/0013-ux-16-raios-estudio.md — FR-005
      const STUDIO_RADII_PX: readonly number[] = [0, 10, 12, 16, 999];
      const offScaleRadii = await page.evaluate((allowedRadii) => {
        const main = document.querySelector("main");
        if (!main) return [{ tag: "main", radius: -1, className: "main ausente" }];
        return Array.from(main.querySelectorAll<HTMLElement>("*"))
          .map((el) => ({
            tag: el.tagName.toLowerCase(),
            radius: Math.round(Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0),
            className: (el.getAttribute("class") ?? "").slice(0, 120),
          }))
          .filter((item) => !allowedRadii.includes(item.radius));
      }, STUDIO_RADII_PX);
      expect(offScaleRadii, "raios fora da escala do Estúdio em /admin/relatorios").toEqual([]);

      // 4. Troca o preset para "Mês anterior" (refaz as consultas com o novo período)
      const previousMonthResponse = page.waitForResponse(
        (res) =>
          res.url().includes("/api/admin/reports/overview") &&
          res.url().includes("preset=previous_month") &&
          res.status() === 200,
      );
      await page.getByRole("radio", { name: "Mês anterior" }).click();
      await previousMonthResponse;
      await expect(page.getByRole("radio", { name: "Mês anterior" })).toBeChecked();

      // 5. Export CSV da receita por produto (download real do arquivo)
      const exportLink = page.locator('a[href*="kind=sales"][href*="format=csv"]').first();
      await expect(exportLink).toBeVisible();
      const [download] = await Promise.all([page.waitForEvent("download"), exportLink.click()]);
      expect(download.suggestedFilename()).toMatch(/^relatorio-sales-\d{8}-\d{8}\.csv$/u);

      // 6. Axe na aba Relatórios
      const reportsAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(reportsAudit.violations)).toEqual([]);

      // 7. /admin/comercial/assinaturas: lista (pré-carregada no servidor) traz o assinante e o status
      await page.goto("/pt/admin/comercial/assinaturas");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Assinaturas", exact: true })).toBeVisible();
      const subscriptionRow = page.getByRole("row", { name: new RegExp(planTitle) });
      await expect(subscriptionRow).toBeVisible();
      await expect(subscriptionRow).toContainText("Júlia Admin Relatórios");
      await expect(subscriptionRow.getByText("Ativa")).toBeVisible();

      const subsAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(subsAudit.violations)).toEqual([]);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.query(
          "DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE user_id IN (SELECT id FROM users WHERE email = $1))",
          [adminEmail],
        );
        await pool.query("DELETE FROM subscriptions WHERE user_id IN (SELECT id FROM users WHERE email = $1)", [
          adminEmail,
        ]);
        await pool.query("DELETE FROM orders WHERE user_id IN (SELECT id FROM users WHERE email = $1)", [
          adminEmail,
        ]);
        await pool.query("DELETE FROM product_translations WHERE product_id IN ($1, $2)", [productId, planId]);
        await pool.query("DELETE FROM products WHERE id IN ($1, $2)", [productId, planId]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
