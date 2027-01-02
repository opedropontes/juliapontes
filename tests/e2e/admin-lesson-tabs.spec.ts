// Spec: docs/specs/0015-ux-21-entity-detail-tabs-aria.md
// FR-005 (UX-21): painel das abas de detalhe escopado por região nomeada (getByRole("region")),
// zero role="tabpanel" em cena.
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
  await page.getByLabel("Nome completo").fill("Júlia Admin Aula");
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
 * Estúdio IA v3 — Fase E5 (`juliapontes#125`): Aulas em abas de detalhe.
 * Cobre: criação só com `Dados` ativa (4 abas de relação desabilitadas + dica), edição com as 5
 * abas habilitadas (Dados, Pré-requisitos, Materiais de Apoio, Listas de Exercícios, Quizzes),
 * Pré-requisitos montando o `PrerequisitesEditor entityType="LESSON"`, Materiais/Listas/Quizzes
 * montando o `ContentLinksEditor parentType="LESSON"` com o kind de cada aba, troca de aba
 * preservando os campos de Dados e fechamento pela barra superior da aba de relação.
 */
test.describe("Aulas em abas (/admin/ensino/aulas)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.111.${((Date.now() + 137) % 200) + 10}`,
    },
  });

  test("cria aula em Dados e edita com abas Dados/Pré-requisitos/Materiais/Listas/Quizzes", async ({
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
    const adminEmail = `lesson-tabs-admin-e2e-${suffix}@juliapontes.test`;
    const lessonTitle = `Aula E2E Abas ${suffix}`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;
    let lessonId: string | null = null;

    try {
      await registerAdmin(page, adminEmail, pool);
      if (!pool) throw new Error("DATABASE_URL é obrigatório no e2e de Aulas em abas");

      // 1. Criação: só a aba Dados fica ativa; as abas de relação ficam desabilitadas com a dica.
      await page.goto("/pt/admin/ensino/aulas");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Aulas", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Nova aula" }).click();
      await expect(page.getByRole("radiogroup", { name: "Abas do item" })).toBeVisible();
      await expect(page.getByRole("radio", { name: "Dados", exact: true })).toBeEnabled();
      for (const label of [
        "Pré-requisitos",
        "Materiais de Apoio",
        "Listas de Exercícios",
        "Quizzes",
      ]) {
        await expect(page.getByRole("radio", { name: label, exact: true })).toBeDisabled();
      }
      await expect(page.getByText("Salve o item para configurar…")).toBeVisible();

      await page.locator("#lesson-form-title-pt").fill(lessonTitle);
      await page.locator("#lesson-form-title-it").fill(`Lezione E2E Abas ${suffix}`);
      await page.locator("#lesson-form-summary-pt").fill("Resumo da aula E2E em abas.");
      await page.locator("#lesson-form-summary-it").fill("Riassunto della lezione E2E in tab.");
      await page.locator("#lesson-form-notes-pt").fill("Notas didáticas da aula E2E em abas.");
      await page.locator("#lesson-form-notes-it").fill("Note didattiche della lezione E2E in tab.");
      await page.locator("#lesson-form-video-provider").selectOption("YOUTUBE");
      await page.locator("#lesson-form-video-id").fill("M7lc1UVf-VE");
      await page.getByRole("button", { name: "Salvar aula" }).click();

      const libraryList = page.getByRole("list", { name: "Biblioteca de Aulas" });
      const lessonItem = libraryList.locator("li", { hasText: lessonTitle });
      await expect(lessonItem).toBeVisible();

      const created = await pool.query<{ id: string }>(
        `SELECT l.id FROM lessons l
         JOIN lesson_translations lt ON lt.lesson_id = l.id
         WHERE lt.title = $1 LIMIT 1`,
        [lessonTitle],
      );
      lessonId = created.rows[0]?.id ?? null;
      expect(lessonId, "aula criada deve existir no banco").toBeTruthy();

      // 2. Edição: 5 abas habilitadas; sem dica de salvar; Dados ativa com o formulário atual.
      await lessonItem.getByRole("button", { name: "Editar aula" }).click();
      await expect(page.getByRole("tabpanel")).toHaveCount(0);
      const dataPanel = page.getByRole("region", { name: "Dados", exact: true });
      for (const label of [
        "Dados",
        "Pré-requisitos",
        "Materiais de Apoio",
        "Listas de Exercícios",
        "Quizzes",
      ]) {
        await expect(page.getByRole("radio", { name: label, exact: true })).toBeEnabled();
      }
      await expect(page.getByText("Salve o item para configurar…")).toHaveCount(0);
      await expect(dataPanel.getByRole("heading", { name: "Editar aula da biblioteca" })).toBeVisible();
      await expect(dataPanel.locator("#lesson-form-title-pt")).toHaveValue(lessonTitle);

      // 3. Pré-requisitos: `PrerequisitesEditor entityType="LESSON"` monta o bloco.
      await page.getByRole("radio", { name: "Pré-requisitos", exact: true }).click();
      await expect(
        page
          .getByRole("region", { name: "Pré-requisitos", exact: true })
          .getByText("Pré-requisitos configurados"),
      ).toBeVisible();
      await expect(page.locator("#lesson-form-title-pt")).toHaveCount(0);

      // 4. Voltar para Dados preserva os campos preenchidos (estado local do formulário).
      await page.getByRole("radio", { name: "Dados", exact: true }).click();
      await expect(dataPanel.locator("#lesson-form-title-pt")).toHaveValue(lessonTitle);

      // 5. Materiais/Listas/Quizzes: `ContentLinksEditor parentType="LESSON"` com o kind da aba.
      await page.getByRole("radio", { name: "Materiais de Apoio", exact: true }).click();
      await expect(
        page
          .getByRole("region", { name: "Materiais de Apoio", exact: true })
          .getByText("Nenhum item vinculado."),
      ).toBeVisible();
      await page.getByRole("radio", { name: "Listas de Exercícios", exact: true }).click();
      await expect(
        page
          .getByRole("region", { name: "Listas de Exercícios", exact: true })
          .getByText("Nenhum item vinculado."),
      ).toBeVisible();
      await page.getByRole("radio", { name: "Quizzes", exact: true }).click();
      const quizzesPanel = page.getByRole("region", { name: "Quizzes", exact: true });
      await expect(quizzesPanel.getByText("Nenhum item vinculado.")).toBeVisible();
      await expect(page.getByRole("radio", { name: "Quizzes", exact: true })).toBeChecked();

      // 6. Fecha pela barra superior da aba ativa (sem alterações pendentes em Dados).
      await page.getByRole("button", { name: "Fechar", exact: true }).click();
      await expect(quizzesPanel).toHaveCount(0);
      await expect(page.getByRole("tabpanel")).toHaveCount(0);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        if (lessonId) {
          await pool.query("DELETE FROM prerequisites WHERE entity_id = $1 OR prerequisite_id = $1", [
            lessonId,
          ]);
        }
        await pool.query(
          `DELETE FROM lessons WHERE id IN (
             SELECT lesson_id FROM lesson_translations WHERE title = $1
           )`,
          [lessonTitle],
        );
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
