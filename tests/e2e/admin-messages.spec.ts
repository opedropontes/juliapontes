import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { blockingAxeViolations } from "./a11y-themes";
import { cleanupE2eTestUser } from "./db-cleanup";

/**
 * Aguarda a fronteira de Suspense do layout (`loading.tsx` + streaming RSC) assentar:
 * sem chunk oculto `div[hidden][id^="S:"]`, um único `<main>` e `h1` presente.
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
 * Fase 2 do Estúdio IA v2 (issue #107): `/admin/mensagens` é a página canônica do inbox de
 * contato (fora do Comercial) — lista paginada no servidor, busca debounced e
 * marcar-como-lida via `PATCH /api/admin/contacts/:id`.
 */
test.describe("Visão geral — Mensagens (/admin/mensagens)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.107.${((Date.now() + 71) % 200) + 10}`,
    },
  });

  test("lista paginada com busca, paginação e marcar-como-lida via /api/admin/contacts", async ({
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
    const adminEmail = `messages-admin-e2e-${suffix}@juliapontes.test`;
    const alfaSubject = `Mensagem E2E Alfa ${suffix}`;
    const betaSubject = `Mensagem E2E Beta ${suffix}`;
    const pagePrefix = `Paginacao E2E ${suffix}`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      // 1. Admin com 2FA verificado (promoção + sessão direto no banco de teste)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Júlia Admin Mensagens");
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
          const insertMessage = async (subject: string, ageSeconds: number): Promise<void> => {
            await pool.query(
              `INSERT INTO contact_messages (id, name, email, locale, subject, message, ip_hash, created_at)
               VALUES ($1, $2, $3, 'pt', $4, $5, $6, $7)`,
              [
                randomUUID(),
                "Aluna E2E Mensagens",
                `aluna-mensagens-${suffix}@juliapontes.test`,
                subject,
                `Corpo da mensagem ${subject}`,
                `e2e-ip-${suffix}`,
                new Date(Date.now() - ageSeconds * 1000).toISOString(),
              ],
            );
          };
          // 2 mensagens para busca + 21 mensagens para a paginação (pageSize padrão 20)
          await insertMessage(alfaSubject, 1);
          await insertMessage(betaSubject, 2);
          for (let i = 1; i <= 21; i += 1) {
            await insertMessage(`${pagePrefix} #${String(i).padStart(2, "0")}`, 100 + (21 - i));
          }
        }
      }

      // 2. /admin/mensagens: pré-carregada no servidor (sem GET /api/admin/contacts no load)
      await page.goto("/pt/admin/mensagens");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Mensagens", exact: true })).toBeVisible();

      const alfaItem = page.locator("main li", { hasText: alfaSubject });
      const betaItem = page.locator("main li", { hasText: betaSubject });
      await expect(alfaItem).toBeVisible();
      await expect(betaItem).toBeVisible();
      await expect(alfaItem).toHaveAttribute("data-read", "false");
      await expect(alfaItem.getByText("Não lida", { exact: true })).toBeVisible();

      // 3. Busca debounced no servidor: só o termo "Alfa" volta da API
      const searchInput = page.locator('main input[type="search"]').first();
      const alfaSearchResponse = page.waitForResponse(
        (res) =>
          res.url().includes("/api/admin/contacts?") &&
          res.url().includes("q=Alfa") &&
          res.status() === 200,
      );
      await searchInput.fill(`Alfa ${suffix}`);
      await alfaSearchResponse;
      await expect(alfaItem).toBeVisible();
      await expect(betaItem).toHaveCount(0);

      // 4. Paginação no servidor: 21 resultados → página 2 traz o item mais antigo
      const paginationSearchResponse = page.waitForResponse(
        (res) =>
          res.url().includes("/api/admin/contacts?") &&
          res.url().includes("q=Paginacao") &&
          res.status() === 200,
      );
      await searchInput.fill(pagePrefix);
      await paginationSearchResponse;
      await expect(page.getByText("Mostrando 1–20 de 21")).toBeVisible();

      const page2Response = page.waitForResponse(
        (res) =>
          res.url().includes("/api/admin/contacts?") &&
          res.url().includes("page=2") &&
          res.status() === 200,
      );
      await page.getByRole("button", { name: "Próxima" }).click();
      await page2Response;
      await expect(page.getByText("Mostrando 21–21 de 21")).toBeVisible();
      await expect(page.locator("main li", { hasText: `${pagePrefix} #01` })).toBeVisible();

      // 5. Marcar como lida: PATCH /api/admin/contacts/:id e badge atualizado após reload
      const backToAlfaResponse = page.waitForResponse(
        (res) =>
          res.url().includes("/api/admin/contacts?") &&
          res.url().includes("q=Alfa") &&
          res.status() === 200,
      );
      await searchInput.fill(`Alfa ${suffix}`);
      await backToAlfaResponse;
      await expect(alfaItem).toBeVisible();

      const patchResponse = page.waitForResponse(
        (res) =>
          res.url().includes("/api/admin/contacts/") &&
          res.request().method() === "PATCH" &&
          res.status() === 200,
      );
      await alfaItem.getByRole("button", { name: "Marcar como lida" }).click();
      await patchResponse;
      await expect(page.getByText("Mensagem marcada como lida.")).toBeVisible();
      await expect(alfaItem).toHaveAttribute("data-read", "true");
      await expect(alfaItem.getByText("Lida", { exact: true })).toBeVisible();
      await expect(
        alfaItem.getByRole("button", { name: "Marcar como não lida" }),
      ).toBeVisible();

      // 6. Axe na página de Mensagens
      const messagesAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(messagesAudit.violations)).toEqual([]);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.query("DELETE FROM contact_messages WHERE ip_hash = $1", [`e2e-ip-${suffix}`]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
