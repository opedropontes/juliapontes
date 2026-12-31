// Spec: docs/specs/0015-ux-21-entity-detail-tabs-aria.md
// FR-005 (UX-21): painel das abas de detalhe escopado por região nomeada (getByRole("region")),
// zero role="tabpanel" em cena.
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
 * Cria uma conta pelo formulário público, promove a ADMIN e marca a sessão como 2FA
 * verificada diretamente no banco de teste (mesmo padrão dos demais specs do Estúdio).
 */
async function registerAdmin(page: Page, email: string, pool: Pool | null): Promise<void> {
  await page.goto("/pt/cadastro");
  await waitForStreamedPage(page);
  await page.getByLabel("Nome completo").fill("Júlia Admin Curso");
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
 * Estúdio IA v3 — Fase E3 (`juliapontes#125`): Cursos em abas de detalhe + `CourseModulesEditor`.
 * Cobre: criação só com `Dados` ativa (5 abas de relação desabilitadas + dica), edição com as 6
 * abas habilitadas, aba Módulos vinculando/desvinculando via `PATCH /api/admin/modules/[moduleId]`
 * (com conferência em `course_modules`), Pré-requisitos/Materiais/Quizzes montando os editores e
 * fechamento pela barra superior da aba ativa.
 */
test.describe("Cursos em abas + CourseModulesEditor (/admin/ensino/cursos)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.108.${((Date.now() + 157) % 200) + 10}`,
    },
  });

  test("edita curso com abas Dados/Pré-requisitos/Módulos/Materiais/Listas/Quizzes e gerencia módulos", async ({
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
    const adminEmail = `course-tabs-admin-e2e-${suffix}@juliapontes.test`;
    const productTitle = `Curso E2E Abas ${suffix}`;
    const moduleId = randomUUID();
    const moduleTitle = `Módulo E2E Abas ${suffix}`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await registerAdmin(page, adminEmail, pool);
      if (!pool) throw new Error("DATABASE_URL é obrigatório no e2e de Cursos em abas");
      await pool.query(
        `INSERT INTO modules (id, title_pt, title_it, slug, status, position)
         VALUES ($1, $2, $3, $4, 'PUBLISHED', 999)`,
        [moduleId, moduleTitle, `Modulo E2E Abas ${suffix}`, `modulo-e2e-abas-${suffix}`],
      );

      // 1. Criação: só a aba Dados fica ativa; as abas de relação ficam desabilitadas com a dica.
      await page.goto("/pt/admin/ensino/cursos");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Cursos", level: 1 })).toBeVisible();
      await page.getByRole("button", { name: "Novo curso ou produto" }).first().click();
      await expect(page.getByRole("radiogroup", { name: "Abas do item" })).toBeVisible();
      await expect(page.getByRole("radio", { name: "Dados", exact: true })).toBeEnabled();
      for (const label of [
        "Pré-requisitos",
        "Módulos",
        "Materiais de Apoio",
        "Listas de Exercícios",
        "Quizzes",
      ]) {
        await expect(page.getByRole("radio", { name: label, exact: true })).toBeDisabled();
      }
      await expect(page.getByText("Salve o item para configurar…")).toBeVisible();

      await page.locator("#prod-title-input").fill(productTitle);
      await page.locator("#prod-subtitle-input").fill(`Resumo do curso E2E ${suffix}`);
      await page.locator("main form").getByRole("button", { name: "Salvar alterações" }).click();

      const card = page.locator("article").filter({ hasText: productTitle });
      await expect(card).toBeVisible();

      const created = await pool.query<{ product_id: string; course_id: string }>(
        `SELECT p.id AS product_id, c.id AS course_id
         FROM products p
         JOIN product_translations t ON t.product_id = p.id
         LEFT JOIN courses c ON c.product_id = p.id
         WHERE t.locale = 'pt' AND t.title = $1 LIMIT 1`,
        [productTitle],
      );
      const productId = created.rows[0]?.product_id ?? null;
      const courseId = created.rows[0]?.course_id ?? null;
      expect(productId, "produto criado deve existir no banco").toBeTruthy();
      expect(courseId, "curso canônico deve ser criado junto com o produto").toBeTruthy();

      // 2. Edição: 6 abas habilitadas; sem dica de salvar.
      await card.getByRole("button", { name: "Editar", exact: true }).click();
      await expect(page.getByRole("tabpanel")).toHaveCount(0);
      const dataPanel = page.getByRole("region", { name: "Dados", exact: true });
      for (const label of [
        "Dados",
        "Pré-requisitos",
        "Módulos",
        "Materiais de Apoio",
        "Listas de Exercícios",
        "Quizzes",
      ]) {
        await expect(page.getByRole("radio", { name: label, exact: true })).toBeEnabled();
      }
      await expect(page.getByText("Salve o item para configurar…")).toHaveCount(0);
      await expect(dataPanel.getByRole("heading", { name: "Editar curso ou produto" })).toBeVisible();

      // 3. Pré-requisitos: `PrerequisitesEditor entityType="COURSE"` monta o bloco.
      await page.getByRole("radio", { name: "Pré-requisitos", exact: true }).click();
      const prerequisitesPanel = page.getByRole("region", { name: "Pré-requisitos", exact: true });
      await expect(prerequisitesPanel.getByText("Pré-requisitos configurados")).toBeVisible();
      await expect(page.locator("#prod-title-input")).toHaveCount(0);

      // 4. Módulos: lista do GET /api/admin/modules + vínculo/desvínculo via PATCH [moduleId].
      await page.getByRole("radio", { name: "Módulos", exact: true }).click();
      const modulesPanel = page.getByRole("region", { name: "Módulos", exact: true });
      await expect(modulesPanel.getByText("Módulos do curso", { exact: true })).toBeVisible();
      await expect(modulesPanel.getByText("Módulos vinculados: 0")).toBeVisible();
      const addModuleSelect = modulesPanel.getByLabel("Vincular módulo");
      await expect(addModuleSelect).toBeVisible();
      await addModuleSelect.selectOption(moduleId);

      const linkResponse = page.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/admin/modules/${moduleId}`) &&
          res.request().method() === "PATCH" &&
          res.status() === 200,
      );
      await modulesPanel.getByRole("button", { name: "Vincular", exact: true }).click();
      expect(await (await linkResponse).json()).toEqual({ ok: true });

      await expect(modulesPanel.getByText("Módulos vinculados: 1")).toBeVisible();
      const linkedList = modulesPanel.getByRole("list", { name: "Módulos vinculados" });
      await expect(linkedList.locator("li", { hasText: moduleTitle })).toBeVisible();
      await expect(page.getByRole("radio", { name: "Módulos", exact: true })).toBeChecked();

      const linkedRows = await pool.query<{ course_id: string }>(
        "SELECT course_id FROM course_modules WHERE module_id = $1",
        [moduleId],
      );
      expect(linkedRows.rows.map((row) => row.course_id)).toEqual([courseId]);

      const unlinkResponse = page.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/admin/modules/${moduleId}`) &&
          res.request().method() === "PATCH" &&
          res.status() === 200,
      );
      await modulesPanel
        .getByRole("button", { name: "Desvincular", exact: true })
        .click();
      expect(await (await unlinkResponse).json()).toEqual({ ok: true });

      await expect(modulesPanel.getByText("Módulos vinculados: 0")).toBeVisible();
      await expect(modulesPanel.getByText("Nenhum módulo vinculado ainda.")).toBeVisible();
      const unlinkedRows = await pool.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM course_modules WHERE module_id = $1",
        [moduleId],
      );
      expect(unlinkedRows.rows[0]?.count).toBe(0);

      // 5. Materiais/Listas/Quizzes: `ContentLinksEditor parentType="COURSE"` com o kind da aba.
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
        await pool.query("DELETE FROM course_modules WHERE module_id = $1", [moduleId]);
        await pool.query(
          `DELETE FROM products WHERE id IN (
             SELECT p.id FROM products p
             JOIN product_translations t ON t.product_id = p.id
             WHERE t.title = $1
           )`,
          [productTitle],
        );
        await pool.query("DELETE FROM modules WHERE id = $1", [moduleId]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
