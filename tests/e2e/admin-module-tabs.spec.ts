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
  await page.getByLabel("Nome completo").fill("Júlia Admin Módulo");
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
 * Estúdio IA v3 — Fase E4 (`juliapontes#125`): Módulos em abas de detalhe.
 * Cobre: criação só com `Dados` ativa (5 abas de relação desabilitadas + dica), edição com as 6
 * abas habilitadas, aba Aulas vinculando/desvinculando via `/api/admin/modules/[moduleId]/lessons`
 * (com conferência em `module_lessons`), Pré-requisitos/Materiais/Listas/Quizzes montando os
 * editores e fechamento pela barra superior da aba ativa.
 */
test.describe("Módulos em abas (/admin/ensino/modulos)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.108.${((Date.now() + 173) % 200) + 10}`,
    },
  });

  test("edita módulo com abas Dados/Pré-requisitos/Aulas/Materiais/Listas/Quizzes e gerencia aulas", async ({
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
    const adminEmail = `module-tabs-admin-e2e-${suffix}@juliapontes.test`;
    const moduleTitle = `Módulo E2E Abas ${suffix}`;
    const lessonId = randomUUID();
    const lessonTitle = `Aula E2E Abas ${suffix}`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;
    let moduleId: string | null = null;

    try {
      await registerAdmin(page, adminEmail, pool);
      if (!pool) throw new Error("DATABASE_URL é obrigatório no e2e de Módulos em abas");
      await pool.query("INSERT INTO lessons (id) VALUES ($1)", [lessonId]);
      await pool.query(
        `INSERT INTO lesson_translations (id, lesson_id, locale, title, summary, content_notes)
         VALUES ($1, $2, 'pt', $3, 'Resumo da aula E2E.', 'Notas da aula E2E.'),
                ($4, $2, 'it', $5, 'Riassunto della lezione E2E.', 'Note della lezione E2E.')`,
        [randomUUID(), lessonId, lessonTitle, randomUUID(), `Lezione E2E Abas ${suffix}`],
      );

      // 1. Criação: só a aba Dados fica ativa; as abas de relação ficam desabilitadas com a dica.
      await page.goto("/pt/admin/ensino/modulos");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Módulos", level: 1 })).toBeVisible();
      await page.getByRole("button", { name: "Novo módulo" }).click();
      await expect(page.getByRole("radiogroup", { name: "Abas do item" })).toBeVisible();
      await expect(page.getByRole("radio", { name: "Dados", exact: true })).toBeEnabled();
      for (const label of [
        "Pré-requisitos",
        "Aulas",
        "Materiais de Apoio",
        "Listas de Exercícios",
        "Quizzes",
      ]) {
        await expect(page.getByRole("radio", { name: label, exact: true })).toBeDisabled();
      }
      await expect(page.getByText("Salve o item para configurar…")).toBeVisible();

      await page.locator("#module-title-pt").fill(moduleTitle);
      await page.locator("#module-title-it").fill(`Modulo E2E Abas ${suffix}`);
      const moduleForm = page.locator("main form").filter({ has: page.locator("#module-title-pt") });
      await moduleForm.getByRole("button", { name: "Salvar alterações" }).click();

      const card = page.locator(`section[aria-label="${moduleTitle}"]`);
      await expect(card).toBeVisible();

      const created = await pool.query<{ id: string }>(
        "SELECT id FROM modules WHERE title_pt = $1 AND deleted_at IS NULL LIMIT 1",
        [moduleTitle],
      );
      moduleId = created.rows[0]?.id ?? null;
      expect(moduleId, "módulo criado deve existir no banco").toBeTruthy();

      // 2. Edição: 6 abas habilitadas; sem dica de salvar.
      await card.getByRole("button", { name: "Editar", exact: true }).click();
      await expect(page.getByRole("tabpanel")).toHaveCount(0);
      const dataPanel = page.getByRole("region", { name: "Dados", exact: true });
      for (const label of [
        "Dados",
        "Pré-requisitos",
        "Aulas",
        "Materiais de Apoio",
        "Listas de Exercícios",
        "Quizzes",
      ]) {
        await expect(page.getByRole("radio", { name: label, exact: true })).toBeEnabled();
      }
      await expect(page.getByText("Salve o item para configurar…")).toHaveCount(0);
      await expect(dataPanel.getByRole("heading", { name: "Editar módulo" })).toBeVisible();

      // 3. Pré-requisitos: `PrerequisitesEditor entityType="MODULE"` monta o bloco.
      await page.getByRole("radio", { name: "Pré-requisitos", exact: true }).click();
      const prerequisitesPanel = page.getByRole("region", { name: "Pré-requisitos", exact: true });
      await expect(prerequisitesPanel.getByText("Pré-requisitos configurados")).toBeVisible();
      await expect(page.locator("#module-title-pt")).toHaveCount(0);

      // 4. Aulas: ModuleLessonsEditor lista do GET /api/admin/modules/[id] + vínculo/desvínculo.
      await page.getByRole("radio", { name: "Aulas", exact: true }).click();
      const lessonsPanel = page.getByRole("region", { name: "Aulas", exact: true });
      await expect(lessonsPanel.getByText("Aulas do módulo", { exact: true })).toBeVisible();
      await expect(lessonsPanel.getByText("Aulas vinculadas: 0")).toBeVisible();
      const addLessonSelect = lessonsPanel.getByLabel("Vincular aula");
      await expect(addLessonSelect).toBeVisible();
      await addLessonSelect.selectOption(lessonId);

      const linkResponse = page.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/admin/modules/${moduleId}/lessons`) &&
          res.request().method() === "POST" &&
          res.status() === 201,
      );
      await lessonsPanel.getByRole("button", { name: "Vincular", exact: true }).click();
      expect(await (await linkResponse).json()).toEqual({ ok: true });

      await expect(lessonsPanel.getByText("Aulas vinculadas: 1")).toBeVisible();
      await expect(lessonsPanel.locator("ol li", { hasText: lessonTitle })).toBeVisible();
      await expect(page.getByRole("radio", { name: "Aulas", exact: true })).toBeChecked();

      const linkedRows = await pool.query<{ lesson_id: string }>(
        "SELECT lesson_id FROM module_lessons WHERE module_id = $1",
        [moduleId],
      );
      expect(linkedRows.rows.map((row) => row.lesson_id)).toEqual([lessonId]);

      const unlinkResponse = page.waitForResponse(
        (res) =>
          res
            .url()
            .endsWith(`/api/admin/modules/${moduleId}/lessons?lessonId=${lessonId}`) &&
          res.request().method() === "DELETE" &&
          res.status() === 200,
      );
      await lessonsPanel.getByRole("button", { name: "Desvincular", exact: true }).click();
      expect(await (await unlinkResponse).json()).toEqual({ ok: true });

      await expect(lessonsPanel.getByText("Aulas vinculadas: 0")).toBeVisible();
      await expect(lessonsPanel.getByText("Nenhuma aula vinculada ainda.")).toBeVisible();
      const unlinkedRows = await pool.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM module_lessons WHERE module_id = $1",
        [moduleId],
      );
      expect(unlinkedRows.rows[0]?.count).toBe(0);

      // 5. Materiais/Listas/Quizzes: `ContentLinksEditor parentType="MODULE"` com o kind da aba.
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
        if (moduleId) {
          await pool.query("DELETE FROM module_lessons WHERE module_id = $1", [moduleId]);
        }
        await pool.query("DELETE FROM modules WHERE title_pt = $1", [moduleTitle]);
        await pool.query("DELETE FROM lessons WHERE id = $1", [lessonId]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
