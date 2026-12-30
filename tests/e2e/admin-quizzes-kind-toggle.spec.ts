import { expect, test, type Page } from "@playwright/test";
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
 * Cria uma conta pelo formulário público, promove a ADMIN e marca a sessão como 2FA
 * verificada diretamente no banco de teste (mesmo padrão dos demais specs do Estúdio).
 */
async function registerAdmin(page: Page, email: string, pool: Pool | null): Promise<void> {
  await page.goto("/pt/cadastro");
  await waitForStreamedPage(page);
  await page.getByLabel("Nome completo").fill("Júlia Admin Toggle Quiz");
  await page.locator("#register-cpf").fill("529.982.247-25");
  await page.getByLabel("Endereço de e-mail").fill(email);
  await page.getByLabel("Criar senha").fill("SenhaForteAdmin2026!");
  await page.getByLabel("Data de nascimento").fill("1990-05-20");
  await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/pt\/conta/);
  if (!pool) return;
  const uRes = await pool.query<{ id: string }>(
    "UPDATE users SET role = 'ADMIN' WHERE email = $1 RETURNING id",
    [email],
  );
  const adminId = uRes.rows[0]?.id;
  if (adminId) {
    await pool.query("UPDATE sessions SET two_factor_verified_at = NOW() WHERE user_id = $1", [
      adminId,
    ]);
  }
}

/**
 * Estúdio IA v3 — Fase E8 (`juliapontes#125`): página única Quiz / Lista de Exercícios com toggle.
 * Cobre: `/admin/ensino/quizzes` abre em Quiz (título "Quiz" e toggle "Quiz" marcado), cria um quiz
 * e mostra a linha; o toggle "Listas de Exercício" troca `?kind=EXERCISE_LIST` via router.replace,
 * atualiza o título/h1 para "Listas de Exercício", esconde o quiz da listagem e trava o formulário
 * em EXERCISE_LIST; voltar para Quiz restaura `?kind=QUIZ` e a listagem de quizzes.
 */
test.describe("Toggle Quiz / Lista de Exercícios (/admin/ensino/quizzes)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.113.${((Date.now() + 37) % 200) + 10}`,
    },
  });

  test("troca Quiz ↔ Listas de Exercício via ?kind= mantendo o resto da página", async ({ page }) => {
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
    const adminEmail = `quiz-toggle-admin-e2e-${suffix}@juliapontes.test`;
    const quizTitle = `Quiz E2E Toggle ${suffix}`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await registerAdmin(page, adminEmail, pool);

      // 1. Página única abre em Quiz: título h1 "Quiz" e toggle com "Quiz" marcado.
      await page.goto("/pt/admin/ensino/quizzes");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Quiz", level: 1, exact: true })).toBeVisible();

      const toggle = page.getByRole("radiogroup", { name: "Tipo de avaliação" });
      await expect(toggle).toBeVisible();
      await expect(toggle.getByRole("radio", { name: "Quiz", exact: true })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expect(
        toggle.getByRole("radio", { name: "Listas de Exercício", exact: true }),
      ).toHaveAttribute("aria-checked", "false");

      // 2. Cria um quiz na página (tipo travado em QUIZ) e confirma a linha na listagem.
      await page.getByRole("button", { name: "Nova lista ou quiz" }).click();
      await expect(page.locator("#a-kind")).toBeDisabled();
      await expect(page.locator("#a-kind")).toHaveValue("QUIZ");
      await page.locator("#a-title").fill(quizTitle);
      await page.locator("#a-mode").selectOption("RANDOM_PER_ATTEMPT");
      await page.locator("main form").getByRole("button", { name: "Salvar alterações" }).click();
      await expect(page.locator("main li", { hasText: quizTitle })).toBeVisible();

      // 3. Toggle → Listas de Exercício: URL, título/h1, toggle e listagem atualizam.
      await toggle.getByRole("radio", { name: "Listas de Exercício", exact: true }).click();
      await expect(page).toHaveURL(/\/pt\/admin\/ensino\/quizzes\?kind=EXERCISE_LIST$/u);
      await waitForStreamedPage(page);
      await expect(
        page.getByRole("heading", { name: "Listas de Exercício", level: 1, exact: true }),
      ).toBeVisible();
      const listToggle = page.getByRole("radiogroup", { name: "Tipo de avaliação" });
      await expect(
        listToggle.getByRole("radio", { name: "Listas de Exercício", exact: true }),
      ).toHaveAttribute("aria-checked", "true");
      await expect(listToggle.getByRole("radio", { name: "Quiz", exact: true })).toHaveAttribute(
        "aria-checked",
        "false",
      );
      // O quiz criado é do tipo QUIZ: some da listagem de Listas.
      await expect(page.locator("main li", { hasText: quizTitle })).toHaveCount(0);
      // O formulário da página agora trava o tipo em EXERCISE_LIST.
      await page.getByRole("button", { name: "Nova lista ou quiz" }).click();
      await expect(page.locator("#a-kind")).toBeDisabled();
      await expect(page.locator("#a-kind")).toHaveValue("EXERCISE_LIST");
      await page.locator("main").getByRole("button", { name: "Cancelar" }).click();

      if (pool) {
        const aRes = await pool.query<{ kind: string }>(
          "SELECT kind FROM assessments WHERE title_pt = $1 AND deleted_at IS NULL LIMIT 1",
          [quizTitle],
        );
        expect(aRes.rows[0]?.kind).toBe("QUIZ");
      }

      // 4. Voltar para Quiz: URL e listagem do quiz reaparecem.
      await listToggle.getByRole("radio", { name: "Quiz", exact: true }).click();
      await expect(page).toHaveURL(/\/pt\/admin\/ensino\/quizzes\?kind=QUIZ$/u);
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Quiz", level: 1, exact: true })).toBeVisible();
      const backToggle = page.getByRole("radiogroup", { name: "Tipo de avaliação" });
      await expect(backToggle.getByRole("radio", { name: "Quiz", exact: true })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expect(page.locator("main li", { hasText: quizTitle })).toBeVisible();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        const aRes = await pool.query<{ id: string }>(
          "SELECT id FROM assessments WHERE title_pt = $1",
          [quizTitle],
        );
        const ids = aRes.rows.map((r) => r.id);
        if (ids.length > 0) {
          await pool.query(
            "DELETE FROM prerequisites WHERE entity_id = ANY($1::uuid[]) OR prerequisite_id = ANY($1::uuid[])",
            [ids],
          );
          for (const table of ["entity_categories", "entity_tags", "entity_disciplines"]) {
            await pool.query(`DELETE FROM ${table} WHERE entity_id = ANY($1::uuid[])`, [ids]);
          }
          await pool.query("DELETE FROM assessments WHERE id = ANY($1::uuid[])", [ids]);
        }
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
