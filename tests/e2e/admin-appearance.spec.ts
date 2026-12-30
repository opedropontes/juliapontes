import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { blockingAxeViolations } from "./a11y-themes";
import { cleanupE2eTestUser, cleanupE2eUiTheme } from "./db-cleanup";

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
 * Item 4 do PO (issue #85): aparência configurável em `/admin/aparencia`.
 * Salva a paleta clara com `--color-brand-primary` = #0055AA → o site público serve a nova
 * cor no CSS dinâmico (`getComputedStyle`). Tenta salvar texto amarelo sobre o fundo claro
 * → o servidor recusa (contraste AA) com a mensagem de erro. Por fim restaura os padrões e
 * a cor original volta ao HTML público.
 */
test.describe("Aparência configurável — /admin/site/aparencia (item 4 do PO)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.107.${((Date.now() + 37) % 200) + 10}`,
    },
  });

  test("salva cor da marca, bloqueia contraste insuficiente e restaura os padrões", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      // 401 (redirect de login) e 422 (recusa esperada de contraste) são respostas previstas.
      if (
        msg.type() === "error" &&
        !msg.text().includes("status of 401") &&
        !msg.text().includes("status of 422")
      ) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const uniqueEmail = `appearance-e2e-${Date.now()}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await cleanupE2eUiTheme();

      // 1. Conta nova promovida a ADMIN com sessão verificada em 2FA (content:manage_site_ui).
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Admin Aparência Teste");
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

      // 2. /admin/aparencia: título, paleta clara ativa, CSS do admin aplicado e axe limpo.
      await page.goto("/pt/admin/site/aparencia");
      await expect(page.locator("main")).toHaveCount(1);
      await expect(
        page.getByRole("heading", { name: "Aparência do site e do admin", exact: true }),
      ).toBeVisible();
      const adminAccent = await page.evaluate(() => {
        const el = document.querySelector(".jp-admin-studio");
        return el ? getComputedStyle(el).getPropertyValue("--admin-accent").trim() : "";
      });
      expect(adminAccent).toBe("#213a57");
      const pageAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(pageAudit.violations)).toEqual([]);

      // 3. Troca a cor da marca (paleta clara) para #0055AA e salva (aba Cores — Fase F).
      await page.goto("/pt/admin/site/aparencia?tab=cores");
      await expect(page.locator("main")).toHaveCount(1);
      const brandPrimaryInput = page.getByLabel("Cor da marca", { exact: true });
      await expect(brandPrimaryInput).toHaveValue("#8e3524");
      await brandPrimaryInput.fill("#0055AA");
      await page.getByRole("button", { name: "Salvar aparência" }).click();
      await expect(page.getByText("Aparência salva.")).toBeVisible();

      // 4. O site público /pt recebe o CSS dinâmico com a nova cor.
      await page.goto("/pt");
      const publicBrandPrimary = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue("--color-brand-primary").trim(),
      );
      expect(publicBrandPrimary).toBe("#0055aa");

      // 5. Contraste insuficiente (texto amarelo sobre o fundo claro) é recusado com mensagem.
      await page.goto("/pt/admin/site/aparencia?tab=cores");
      await expect(page.getByLabel("Cor da marca", { exact: true })).toHaveValue("#0055aa");
      await page.getByLabel("Texto principal", { exact: true }).fill("#ffff00");
      await page.getByRole("button", { name: "Salvar aparência" }).click();
      await expect(
        page.getByText("Contraste insuficiente em alguns pares de cores", { exact: false }).first(),
      ).toBeVisible();
      const violationsAlert = page.getByRole("alert").filter({
        hasText: "Pares com contraste insuficiente",
      });
      await expect(violationsAlert).toBeVisible();
      await expect(violationsAlert).toContainText("Texto principal sobre fundo da página");

      // 6. Restaurar padrões + salvar devolve o site à cor original de tokens.css.
      await page.getByRole("button", { name: "Restaurar padrões" }).click();
      await expect(
        page.getByText("Padrões restaurados no formulário. Salve para aplicar."),
      ).toBeVisible();
      await expect(page.getByLabel("Texto principal", { exact: true })).toHaveValue("#1c1917");
      await page.getByRole("button", { name: "Salvar aparência" }).click();
      await expect(page.getByText("Aparência salva.")).toBeVisible();

      await page.goto("/pt");
      const restoredBrandPrimary = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue("--color-brand-primary").trim(),
      );
      expect(restoredBrandPrimary).toBe("#8e3524");

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await cleanupE2eUiTheme();
      await cleanupE2eTestUser(uniqueEmail);
      if (pool) await pool.end();
    }
  });
});
