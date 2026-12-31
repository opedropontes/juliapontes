// Spec: docs/specs/0008-ux-05-densidade-tabela.md
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { cleanupE2eTestUser } from "./db-cleanup";

/**
 * UX-05 (issue #145) — densidade única de linha nas tabelas do Estúdio: as rotas com tabela
 * populada da auditoria (Registro 36px · Relatórios/Aulas 101 40px · Pedidos 56px ·
 * Clientes/Cupons 62px · Usuários 66px) passam a medir **44px por linha de dados** (`tbody tr`) e
 * **48px de cabeçalho sticky** (`thead th`).
 */

const EXPECTED_ROW_PX = 44;
const MIN_ROW_PX = 40;
const MAX_ROW_PX = 48;
const EXPECTED_HEADER_PX = 48;

/**
 * Aguarda a fronteira de Suspense do layout (`loading.tsx` + streaming RSC) assentar.
 *
 * @param page Página do Playwright.
 * @returns Promessa resolvida quando existe 1 `<main>`, 1 `<h1>` e nenhum chunk oculto de streaming.
 * @throws Timeout do Playwright (30s) se a página não hidratar.
 * @example
 * await waitForStreamedPage(page);
 */
async function waitForStreamedPage(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document.querySelectorAll('div[hidden][id^="S:"]').length === 0 &&
      document.querySelectorAll("main").length === 1 &&
      document.querySelector("h1") !== null,
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(300);
}

interface TableMetrics {
  readonly headers: readonly number[];
  readonly rows: readonly number[];
}

/**
 * Mede a altura (px arredondado) dos cabeçalhos e das primeiras 8 linhas de cada tabela de `main`.
 *
 * @param page Página do Playwright já com a tabela renderizada.
 * @returns Lista `{ headers, rows }` por tabela encontrada em `<main>`.
 * @throws Nunca lança — retorna lista vazia quando não há tabela.
 * @example
 * await measureTables(page); // => [{ headers: [48, 48], rows: [44, 44] }]
 */
async function measureTables(page: Page): Promise<TableMetrics[]> {
  return page.evaluate(() => {
    const tables = Array.from(document.querySelectorAll("main table"));
    return tables.map((table) => ({
      headers: Array.from(table.querySelectorAll("thead th")).map((th) =>
        Math.round(th.getBoundingClientRect().height),
      ),
      rows: Array.from(table.querySelectorAll("tbody tr"))
        .slice(0, 8)
        .map((tr) => Math.round(tr.getBoundingClientRect().height)),
    }));
  });
}

/**
 * Valida a densidade única das tabelas visíveis de uma rota: cabeçalho 48px e cada linha de
 * dados 44px (dentro da faixa 40–48 da auditoria).
 *
 * @param page Página na rota medida.
 * @param route Rótulo da rota para as mensagens de falha.
 * @returns Quantidade de linhas de dados medidas (sempre ≥ 1).
 * @throws `expect` do Playwright quando cabeçalho/linha fogem do token ou não há linha de dados.
 * @example
 * await expectTableDensity(page, "/admin/comercial/pedidos"); // => 4
 */
async function expectTableDensity(page: Page, route: string): Promise<number> {
  const tables = await measureTables(page);
  let measured = 0;

  for (const [index, table] of tables.entries()) {
    if (table.rows.length === 0) continue;
    measured += table.rows.length;

    for (const header of table.headers) {
      expect(
        header,
        `${route} · tabela ${index + 1}: cabeçalho deveria medir ${EXPECTED_HEADER_PX}px`,
      ).toBe(EXPECTED_HEADER_PX);
    }
    for (const row of table.rows) {
      expect(
        row,
        `${route} · tabela ${index + 1}: linha fora da faixa comfortable [${MIN_ROW_PX},${MAX_ROW_PX}]px`,
      ).toBeGreaterThanOrEqual(MIN_ROW_PX);
      expect(
        row,
        `${route} · tabela ${index + 1}: linha fora da faixa comfortable [${MIN_ROW_PX},${MAX_ROW_PX}]px`,
      ).toBeLessThanOrEqual(MAX_ROW_PX);
      expect(
        row,
        `${route} · tabela ${index + 1}: linha deveria usar o token de ${EXPECTED_ROW_PX}px`,
      ).toBe(EXPECTED_ROW_PX);
    }
  }

  expect(measured, `${route}: nenhuma linha de dados medida (tabela vazia?)`).toBeGreaterThan(0);
  return measured;
}

test.describe("UX-05 — densidade única de linha nas tabelas do Estúdio", () => {
  test.use({
    viewport: { width: 1600, height: 900 },
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.107.${((Date.now() + 57) % 200) + 10}`,
    },
  });

  // FR-003, FR-004
  test("rotas com tabela populada medem 44px por linha e 48px de cabeçalho (sticky)", async ({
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

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const adminEmail = `table-density-admin-e2e-${suffix}@juliapontes.test`;
    const adminName = `Admin Densidade ${suffix}`;
    const studentId = randomUUID();
    const studentEmail = `table-density-student-e2e-${suffix}@juliapontes.test`;
    const studentName = `Cliente Densidade ${suffix}`;
    const productId = randomUUID();
    const productTitle = `Curso E2E Densidade ${suffix}`;
    const planId = randomUUID();
    const planTitle = `Clube E2E Densidade ${suffix}`;
    const orderId = randomUUID();
    const subscriptionId = randomUUID();
    const bookingId = randomUUID();
    const auditLogId = randomUUID();
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      if (!pool) {
        throw new Error("DATABASE_URL precisa estar no env do processo do Playwright");
      }

      // 1. Admin novo com 2FA verificado (promoção + sessão direto no banco de teste)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill(adminName);
      await page.locator("#register-cpf").fill("529.982.247-25");
      await page.getByLabel("Endereço de e-mail").fill(adminEmail);
      await page.getByLabel("Criar senha").fill("SenhaForteAdmin2026!");
      await page.getByLabel("Data de nascimento").fill("1990-05-20");
      await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
      await page.getByRole("button", { name: "Criar conta" }).click();
      await expect(page).toHaveURL(/\/pt\/conta/);

      // 2. Fixtures que populam as tabelas medidas (cliente, pedido, assinatura, aula 101, auditoria)
      const userRes = await pool.query<{ id: string }>(
        "UPDATE users SET role = 'ADMIN' WHERE email = $1 RETURNING id",
        [adminEmail],
      );
      const adminId = userRes.rows[0]?.id;
      expect(adminId, "admin e2e sem id").toBeTruthy();
      await pool.query("UPDATE sessions SET two_factor_verified_at = NOW() WHERE user_id = $1", [
        adminId,
      ]);
      await pool.query("INSERT INTO users (id, email, name, role) VALUES ($1, $2, $3, 'STUDENT')", [
        studentId,
        studentEmail,
        studentName,
      ]);
      await pool.query(
        `INSERT INTO products (id, product_type, discipline, level, price_cents, credits_granted, status)
         VALUES ($1, 'RECORDED_COURSE', 'ITALIAN', 'ALL', 19700, 1, 'PUBLISHED')`,
        [productId],
      );
      await pool.query(
        `INSERT INTO product_translations (id, product_id, locale, slug, title, subtitle, description, highlights_json)
         VALUES ($1, $2, 'pt', $3, $4, 'Subtítulo E2E', 'Descrição E2E', '[]'::jsonb)`,
        [randomUUID(), productId, `curso-e2e-densidade-${suffix}`, productTitle],
      );
      await pool.query(
        `INSERT INTO products (id, product_type, discipline, level, price_cents, billing_interval, credits_granted, status)
         VALUES ($1, 'SUBSCRIPTION_PLAN', 'ITALIAN', 'ALL', 9970, 'MONTHLY', 1, 'PUBLISHED')`,
        [planId],
      );
      await pool.query(
        `INSERT INTO product_translations (id, product_id, locale, slug, title, subtitle, description, highlights_json)
         VALUES ($1, $2, 'pt', $3, $4, 'Subtítulo E2E', 'Descrição E2E', '[]'::jsonb)`,
        [randomUUID(), planId, `clube-e2e-densidade-${suffix}`, planTitle],
      );
      await pool.query(
        `INSERT INTO orders (id, user_id, status, subtotal_cents, discount_cents, total_cents, payment_method, idempotency_key, paid_at, created_at, updated_at)
         VALUES ($1, $2, 'PAID', 19700, 0, 19700, 'PIX', $3, NOW(), NOW(), NOW())`,
        [orderId, adminId, `idem-e2e-density-${suffix}`],
      );
      await pool.query(
        `INSERT INTO order_items (id, order_id, product_id, cohort_id, unit_price_cents, quantity)
         VALUES ($1, $2, $3, NULL, 19700, 1)`,
        [randomUUID(), orderId, productId],
      );
      await pool.query(
        `INSERT INTO subscriptions (id, user_id, product_id, provider, provider_subscription_id, status, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at)
         VALUES ($1, $2, $3, 'ASAAS', $4, 'ACTIVE', NOW(), NOW() + INTERVAL '30 days', false, NOW(), NOW())`,
        [subscriptionId, adminId, planId, `sub-e2e-density-${suffix}`],
      );
      const startsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
      await pool.query(
        `INSERT INTO private_lesson_bookings (id, student_user_id, discipline, starts_at, ends_at, slot_range, student_timezone, status, meeting_provider, idempotency_key, created_at, updated_at)
         VALUES ($1, $2, 'ITALIAN', $3, $4, $5::tstzrange, 'America/Sao_Paulo', 'CONFIRMED', 'ZOOM', $6, NOW(), NOW())`,
        [
          bookingId,
          studentId,
          startsAt.toISOString(),
          endsAt.toISOString(),
          `[${startsAt.toISOString()},${endsAt.toISOString()})`,
          randomUUID(),
        ],
      );
      await pool.query(
        `INSERT INTO audit_logs (id, actor_user_id, action, resource_type, metadata_safe, created_at)
         VALUES ($1, $2, 'e2e.table_density_check', 'USER', '{}'::jsonb, NOW())`,
        [auditLogId, adminId],
      );

      // 3. Registro de Atividades — 36px → 44px
      await page.goto("/pt/admin/registro-atividades");
      await waitForStreamedPage(page);
      await expect(page.getByRole("cell", { name: "e2e.table_density_check" })).toBeVisible();
      await expectTableDensity(page, "/admin/registro-atividades");

      // 4. Relatórios — vendas (40px) e Curva ABC (56px) → 44px
      const overviewResponse = page.waitForResponse(
        (res) => res.url().includes("/api/admin/reports/overview") && res.status() === 200,
      );
      await page.goto("/pt/admin/relatorios");
      await waitForStreamedPage(page);
      await overviewResponse;
      await expect(page.getByRole("row", { name: new RegExp(productTitle) })).toBeVisible();
      await expect(page.getByRole("row", { name: new RegExp(adminName) })).toBeVisible();
      await expectTableDensity(page, "/admin/relatorios");

      // 5. Aulas 101 › Reservas — 40px → 44px
      await page.goto("/pt/admin/ensino/aulas-101");
      await waitForStreamedPage(page);
      await expect(page.getByRole("row", { name: new RegExp(studentName) })).toBeVisible();
      await expectTableDensity(page, "/admin/ensino/aulas-101");

      // 6. Pedidos — 56px → 44px
      await page.goto("/pt/admin/comercial/pedidos");
      await waitForStreamedPage(page);
      await expect(page.getByRole("row", { name: new RegExp(adminName) })).toBeVisible();
      await expectTableDensity(page, "/admin/comercial/pedidos");

      // 7. Clientes — 62px → 44px
      await page.goto("/pt/admin/comercial/clientes");
      await waitForStreamedPage(page);
      await expect(page.getByRole("row", { name: new RegExp(studentEmail) })).toBeVisible();
      await expectTableDensity(page, "/admin/comercial/clientes");

      // 8. Cupons — 62px → 44px (cupom semeado ITALIA10)
      await page.goto("/pt/admin/comercial/cupons");
      await waitForStreamedPage(page);
      await expect(page.getByRole("row", { name: /ITALIA10/ })).toBeVisible();
      await expectTableDensity(page, "/admin/comercial/cupons");

      // 9. Assinaturas — linha de dois textos → 44px
      await page.goto("/pt/admin/comercial/assinaturas");
      await waitForStreamedPage(page);
      await expect(page.getByRole("row", { name: new RegExp(planTitle) })).toBeVisible();
      await expectTableDensity(page, "/admin/comercial/assinaturas");

      // 10. Usuários — 66px → 44px (select de papel com controle md de 40px)
      await page.goto("/pt/admin/usuarios");
      await waitForStreamedPage(page);
      await expect(page.getByRole("row", { name: new RegExp(adminEmail) })).toBeVisible();
      await expectTableDensity(page, "/admin/usuarios");

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.query("DELETE FROM order_items WHERE order_id = $1", [orderId]);
        await pool.query("DELETE FROM subscriptions WHERE id = $1", [subscriptionId]);
        await pool.query("DELETE FROM orders WHERE id = $1", [orderId]);
        await pool.query("DELETE FROM private_lesson_bookings WHERE id = $1", [bookingId]);
        await pool.query("DELETE FROM audit_logs WHERE id = $1", [auditLogId]);
        await pool.query("DELETE FROM product_translations WHERE product_id IN ($1, $2)", [
          productId,
          planId,
        ]);
        await pool.query("DELETE FROM products WHERE id IN ($1, $2)", [productId, planId]);
        await pool.query("DELETE FROM users WHERE id = $1", [studentId]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
