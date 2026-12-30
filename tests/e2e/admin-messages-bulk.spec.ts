import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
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
 * Estúdio IA v3 — Fase C2 (issue #123): seleção múltipla em `/admin/mensagens` +
 * `BulkActionsBar` → `POST /api/admin/contacts/bulk` (`mark_read` / `mark_unread`).
 * Cobre: checkbox por linha, "selecionar todos" com estado indeterminado, barra de lote
 * com contador, toast, estado visual das linhas (`data-read`) e limpeza da seleção após sucesso.
 */
test.describe("Mensagens — ações em lote (/admin/mensagens)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.108.${((Date.now() + 53) % 200) + 10}`,
    },
  });

  test("seleciona 2 mensagens e marca como lida/não lida em lote via /api/admin/contacts/bulk", async ({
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
    const adminEmail = `messages-bulk-admin-e2e-${suffix}@juliapontes.test`;
    const alfaSubject = `Lote E2E Alfa ${suffix}`;
    const betaSubject = `Lote E2E Beta ${suffix}`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      // 1. Admin com 2FA verificado (promoção + sessão direto no banco de teste)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Júlia Admin Lote");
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
          for (const [subject, ageSeconds] of [
            [alfaSubject, 1],
            [betaSubject, 2],
          ] as const) {
            await pool.query(
              `INSERT INTO contact_messages (id, name, email, locale, subject, message, ip_hash, created_at)
               VALUES ($1, $2, $3, 'pt', $4, $5, $6, $7)`,
              [
                randomUUID(),
                "Aluna E2E Lote",
                `aluna-lote-${suffix}@juliapontes.test`,
                subject,
                `Corpo da mensagem ${subject}`,
                `e2e-ip-bulk-${suffix}`,
                new Date(Date.now() - ageSeconds * 1000).toISOString(),
              ],
            );
          }
        }
      }

      // 2. /admin/mensagens: as duas mensagens aparecem como não lidas
      await page.goto("/pt/admin/mensagens");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Mensagens", exact: true })).toBeVisible();

      const alfaItem = page.locator("main li", { hasText: alfaSubject });
      const betaItem = page.locator("main li", { hasText: betaSubject });
      await expect(alfaItem).toBeVisible();
      await expect(betaItem).toBeVisible();
      await expect(alfaItem).toHaveAttribute("data-read", "false");
      await expect(betaItem).toHaveAttribute("data-read", "false");

      const selectAll = page.getByRole("checkbox", { name: "Selecionar todos da página" });
      const bulkBar = page.getByRole("region", { name: "Ações em lote" });
      const rowCheckboxes = page.locator('main li[data-read] input[type="checkbox"]');
      const rowsTotal = await rowCheckboxes.count();
      expect(rowsTotal).toBeGreaterThanOrEqual(2);
      await expect(selectAll).toBeVisible();
      await expect(selectAll).not.toBeChecked();
      await expect(bulkBar).toHaveCount(0);

      // 3. Seleção parcial: 1 de N → "selecionar todos" fica indeterminado e a barra mostra 1
      const alfaCheckbox = alfaItem.getByRole("checkbox");
      const betaCheckbox = betaItem.getByRole("checkbox");
      await expect(alfaCheckbox).toHaveAttribute("aria-label", `Selecionar item: ${alfaSubject}`);
      await alfaCheckbox.check();
      await expect(selectAll).toHaveJSProperty("indeterminate", true);
      await expect(bulkBar).toBeVisible();
      await expect(bulkBar.getByText("1 selecionados")).toBeVisible();

      // 4. Seleciona a 2ª mensagem → contador 2 (a página pode ter outras mensagens antigas)
      await betaCheckbox.check();
      await expect(bulkBar.getByText("2 selecionados")).toBeVisible();
      if (rowsTotal === 2) {
        await expect(selectAll).toBeChecked();
      } else {
        await expect(selectAll).toHaveJSProperty("indeterminate", true);
      }

      // 5. Marcar como lida em lote → POST /api/admin/contacts/bulk { ids, action: "mark_read" }
      const markReadResponse = page.waitForResponse(
        (res) =>
          res.url().endsWith("/api/admin/contacts/bulk") &&
          res.request().method() === "POST" &&
          res.status() === 200,
      );
      await bulkBar.getByRole("button", { name: "Marcar como lida", exact: true }).click();
      const markReadPayload = await (await markReadResponse).json();
      expect(markReadPayload).toEqual({ updated: 2, failed: [] });

      await expect(page.getByText("Mensagem marcada como lida.")).toBeVisible();
      await expect(alfaItem).toHaveAttribute("data-read", "true");
      await expect(betaItem).toHaveAttribute("data-read", "true");
      await expect(alfaItem.getByText("Lida", { exact: true })).toBeVisible();
      await expect(betaItem.getByText("Lida", { exact: true })).toBeVisible();

      // Sucesso limpa a seleção: barra some e "selecionar todos" volta desmarcado
      await expect(bulkBar).toHaveCount(0);
      await expect(selectAll).not.toBeChecked();

      // 6. Marcar como não lida em lote → action "mark_unread" e linhas voltam a não lida
      await alfaCheckbox.check();
      await betaCheckbox.check();
      await expect(bulkBar.getByText("2 selecionados")).toBeVisible();

      const markUnreadResponse = page.waitForResponse(
        (res) =>
          res.url().endsWith("/api/admin/contacts/bulk") &&
          res.request().method() === "POST" &&
          res.status() === 200,
      );
      await bulkBar.getByRole("button", { name: "Marcar como não lida", exact: true }).click();
      const markUnreadPayload = await (await markUnreadResponse).json();
      expect(markUnreadPayload).toEqual({ updated: 2, failed: [] });

      await expect(page.getByText("Mensagem marcada como não lida.")).toBeVisible();
      await expect(alfaItem).toHaveAttribute("data-read", "false");
      await expect(betaItem).toHaveAttribute("data-read", "false");
      await expect(alfaItem.getByText("Não lida", { exact: true })).toBeVisible();
      await expect(bulkBar).toHaveCount(0);

      // 7. "Selecionar todos" marca a página inteira; desmarcar 1 volta a indeterminado;
      //    "Limpar seleção" zera tudo (nenhuma ação é disparada).
      await selectAll.check();
      await expect(selectAll).toBeChecked();
      await expect(rowCheckboxes).toHaveCount(rowsTotal);
      await expect(page.locator('main li[data-read] input[type="checkbox"]:checked')).toHaveCount(
        rowsTotal,
      );
      await expect(bulkBar.getByText(`${rowsTotal} selecionados`)).toBeVisible();

      await alfaCheckbox.uncheck();
      await expect(selectAll).toHaveJSProperty("indeterminate", true);
      await expect(selectAll).not.toBeChecked();

      await bulkBar.getByRole("button", { name: "Limpar seleção" }).click();
      await expect(bulkBar).toHaveCount(0);
      await expect(selectAll).not.toBeChecked();
      await expect(page.locator('main li[data-read] input[type="checkbox"]:checked')).toHaveCount(0);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.query("DELETE FROM contact_messages WHERE ip_hash = $1", [`e2e-ip-bulk-${suffix}`]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
