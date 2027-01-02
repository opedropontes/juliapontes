// Spec: docs/specs/0015-ux-21-entity-detail-tabs-aria.md
// FR-005 (UX-21): painel das abas de detalhe como região nomeada (<section aria-label>),
// teclado (ArrowRight/End/Home) e axe verdes com as abas abertas; zero role="tabpanel".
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
 * Cria uma conta pelo formulário público, promove a ADMIN e marca a sessão como 2FA
 * verificada diretamente no banco de teste (mesmo padrão dos demais specs do Estúdio).
 */
async function registerAdmin(page: Page, email: string, pool: Pool | null): Promise<void> {
  await page.goto("/pt/cadastro");
  await waitForStreamedPage(page);
  await page.getByLabel("Nome completo").fill("Júlia Admin Abas Ensino");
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
 * Estúdio IA v3 — Fase E9 (`juliapontes#125`): tour e2e das abas de detalhe do Ensino.
 * Cobre numa mesma sessão: Formação editada com as 6 abas (Dados, Pré-requisitos, Cursos,
 * Materiais de Apoio, Listas de Exercícios e Quizzes) trocando sem erro; Curso com a aba
 * Módulos; Módulo com a aba Aulas; Aula com as abas Pré-requisitos/Materiais; e as páginas de
 * aba única — Taxonomia (3 abas via `?tab=`) e Quiz/Lista de Exercícios (toggle via `?kind=`).
 * Complementa os specs por entidade (admin-course-tabs, admin-module-tabs, admin-lesson-tabs,
 * admin-taxonomy-tabs, admin-quizzes-kind-toggle) com um smoke consolidado do percurso completo.
 */
test.describe("Abas do Ensino — tour (Formação, Curso, Módulo, Aula)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.114.${((Date.now() + 53) % 200) + 10}`,
    },
  });

  test("Formação (6 abas) → Curso (Módulos) → Módulo (Aulas) → Aula (Pré-requisitos/Materiais) sem erro", async ({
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
    const adminEmail = `ensino-tabs-admin-e2e-${suffix}@juliapontes.test`;
    const formationSlug = `formacao-tabs-e2e-${suffix}`;
    const formationTitle = `Formação E2E Abas ${suffix}`;
    const courseProductId = randomUUID();
    const courseId = randomUUID();
    const courseTitle = `Curso E2E Abas Tour ${suffix}`;
    const moduleId = randomUUID();
    const moduleTitle = `Módulo E2E Abas Tour ${suffix}`;
    const lessonId = randomUUID();
    const lessonTitle = `Aula E2E Abas Tour ${suffix}`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await registerAdmin(page, adminEmail, pool);
      if (!pool) throw new Error("DATABASE_URL é obrigatório no e2e das abas do Ensino");

      // Fixtures: curso (produto + curso canônico), módulo e aula prontos para editar.
      await pool.query(
        `INSERT INTO products (id, product_type, discipline, level, price_cents, credits_granted, status, position)
         VALUES ($1, 'RECORDED_COURSE', 'ITALIAN', 'ALL', 29700, 0, 'PUBLISHED', -1)`,
        [courseProductId],
      );
      await pool.query(
        `INSERT INTO product_translations (id, product_id, locale, slug, title, subtitle, description, highlights_json)
         VALUES ($1, $2, 'pt', $3, $4, 'Subtítulo do curso E2E', 'Descrição do curso E2E', '[]'::jsonb),
                ($5, $2, 'it', $6, $7, 'Sottotitolo del corso E2E', 'Descrizione del corso E2E', '[]'::jsonb)`,
        [
          randomUUID(),
          courseProductId,
          `curso-tabs-e2e-${suffix}`,
          courseTitle,
          randomUUID(),
          `corso-tabs-e2e-${suffix}`,
          `Corso E2E Abas Tour ${suffix}`,
        ],
      );
      await pool.query(
        `INSERT INTO courses (id, product_id, workload_hours, certificate_enabled)
         VALUES ($1, $2, 10, true)`,
        [courseId, courseProductId],
      );
      await pool.query(
        `INSERT INTO modules (id, title_pt, title_it, slug, status, position)
         VALUES ($1, $2, $3, $4, 'PUBLISHED', 999)`,
        [moduleId, moduleTitle, `Modulo E2E Abas Tour ${suffix}`, `modulo-tabs-e2e-${suffix}`],
      );
      await pool.query("INSERT INTO lessons (id) VALUES ($1)", [lessonId]);
      await pool.query(
        `INSERT INTO lesson_translations (id, lesson_id, locale, title, summary, content_notes)
         VALUES ($1, $2, 'pt', $3, 'Resumo da aula E2E.', 'Notas da aula E2E.'),
                ($4, $2, 'it', $5, 'Riassunto della lezione E2E.', 'Note della lezione E2E.')`,
        [randomUUID(), lessonId, lessonTitle, randomUUID(), `Lezione E2E Abas Tour ${suffix}`],
      );

      // 1. Formação: cria em Dados e reabre a edição com as 6 abas habilitadas.
      await page.goto("/pt/admin/ensino/formacoes");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Formações", level: 1 })).toBeVisible();
      await page.getByRole("button", { name: "Nova formação" }).first().click();
      await page.locator("#formation-slug").fill(formationSlug);
      await page.locator("#formation-pt-title").fill(formationTitle);
      await page.locator("#formation-pt-summary").fill("Formação criada no E2E das abas do Ensino.");
      await page.locator("main form").getByRole("button", { name: "Salvar alterações" }).click();

      const formationCard = page.locator(`section[aria-label="${formationTitle}"]`);
      await expect(formationCard).toBeVisible();
      await formationCard.getByRole("button", { name: "Editar", exact: true }).click();

      const formationTabs = page.getByRole("radiogroup", { name: "Abas do item" });
      await expect(formationTabs).toBeVisible();
      // UX-21: nenhum `role="tabpanel"` em cena — o painel é uma região nomeada pela aba ativa.
      await expect(page.getByRole("tabpanel")).toHaveCount(0);
      const dataPanel = page.getByRole("region", { name: "Dados", exact: true });
      await expect(dataPanel).toBeVisible();
      for (const label of [
        "Dados",
        "Pré-requisitos",
        "Cursos",
        "Materiais de Apoio",
        "Listas de Exercícios",
        "Quizzes",
      ]) {
        await expect(formationTabs.getByRole("radio", { name: label, exact: true })).toBeEnabled();
      }

      // UX-21: teclado continua funcionando (ArrowRight/End/Home) e a região nomeada acompanha a aba.
      await formationTabs.getByRole("radio", { name: "Dados", exact: true }).focus();
      await page.keyboard.press("ArrowRight");
      const prerequisitesRadio = formationTabs.getByRole("radio", {
        name: "Pré-requisitos",
        exact: true,
      });
      await expect(prerequisitesRadio).toBeChecked();
      await expect(prerequisitesRadio).toBeFocused();
      await expect(page.getByRole("region", { name: "Pré-requisitos", exact: true })).toBeVisible();
      await page.keyboard.press("End");
      await expect(formationTabs.getByRole("radio", { name: "Quizzes", exact: true })).toBeChecked();
      await expect(page.getByRole("region", { name: "Quizzes", exact: true })).toBeVisible();
      await page.keyboard.press("Home");
      await expect(formationTabs.getByRole("radio", { name: "Dados", exact: true })).toBeChecked();
      await expect(dataPanel).toBeVisible();

      // UX-21: axe verde com o painel de abas aberto (radiogroup + região nomeada "Dados").
      // Espera a transição de cor das pílulas (`transition-colors`) assentar antes do scan.
      await expect(dataPanel.locator("#formation-slug")).toHaveValue(formationSlug);
      await page.waitForTimeout(300);
      const tabsAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(tabsAudit.violations)).toEqual([]);

      // Pré-requisitos: editor monta e o formulário de Dados sai de cena.
      await prerequisitesRadio.click();
      await expect(prerequisitesRadio).toBeChecked();
      const prerequisitesPanel = page.getByRole("region", { name: "Pré-requisitos", exact: true });
      await expect(prerequisitesPanel.getByText("Pré-requisitos configurados")).toBeVisible();
      await expect(page.locator("#formation-slug")).toHaveCount(0);

      // Cursos: editor de vínculos da formação.
      await formationTabs.getByRole("radio", { name: "Cursos", exact: true }).click();
      const coursesPanel = page.getByRole("region", { name: "Cursos", exact: true });
      await expect(coursesPanel.getByRole("heading", { name: "Cursos da formação" })).toBeVisible();
      await expect(coursesPanel.getByText("Cursos vinculados: 0")).toBeVisible();

      // Materiais / Listas / Quizzes: cada aba monta o ContentLinksEditor do seu kind.
      for (const label of ["Materiais de Apoio", "Listas de Exercícios", "Quizzes"]) {
        await formationTabs.getByRole("radio", { name: label, exact: true }).click();
        await expect(formationTabs.getByRole("radio", { name: label, exact: true })).toBeChecked();
        await expect(
          page.getByRole("region", { name: label, exact: true }).getByText("Nenhum item vinculado."),
        ).toBeVisible();
      }

      // Volta para Dados: o formulário reaparece com os valores salvos; Cancelar fecha o painel.
      await formationTabs.getByRole("radio", { name: "Dados", exact: true }).click();
      await expect(dataPanel.locator("#formation-slug")).toHaveValue(formationSlug);
      await dataPanel.getByRole("button", { name: "Cancelar", exact: true }).click();
      await expect(dataPanel).toHaveCount(0);
      await expect(page.getByRole("tabpanel")).toHaveCount(0);

      // 2. Curso: edição com 6 abas; a aba Módulos monta o CourseModulesEditor.
      await page.goto("/pt/admin/ensino/cursos");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Cursos", level: 1 })).toBeVisible();
      const courseCard = page.locator("article").filter({ hasText: courseTitle });
      await expect(courseCard).toBeVisible();
      await courseCard.getByRole("button", { name: "Editar", exact: true }).click();

      const courseTabs = page.getByRole("radiogroup", { name: "Abas do item" });
      for (const label of [
        "Dados",
        "Pré-requisitos",
        "Módulos",
        "Materiais de Apoio",
        "Listas de Exercícios",
        "Quizzes",
      ]) {
        await expect(courseTabs.getByRole("radio", { name: label, exact: true })).toBeEnabled();
      }
      await courseTabs.getByRole("radio", { name: "Módulos", exact: true }).click();
      const modulesPanel = page.getByRole("region", { name: "Módulos", exact: true });
      await expect(modulesPanel.getByText("Módulos do curso", { exact: true })).toBeVisible();
      await expect(modulesPanel.getByText("Módulos vinculados: 0")).toBeVisible();
      await page.getByRole("button", { name: "Fechar", exact: true }).click();
      await expect(modulesPanel).toHaveCount(0);
      await expect(page.getByRole("tabpanel")).toHaveCount(0);

      // 3. Módulo: edição com 6 abas; a aba Aulas monta o ModuleLessonsEditor.
      await page.goto("/pt/admin/ensino/modulos");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Módulos", level: 1 })).toBeVisible();
      const moduleCard = page.locator(`section[aria-label="${moduleTitle}"]`);
      await expect(moduleCard).toBeVisible();
      await moduleCard.getByRole("button", { name: "Editar", exact: true }).click();

      const moduleTabs = page.getByRole("radiogroup", { name: "Abas do item" });
      for (const label of [
        "Dados",
        "Pré-requisitos",
        "Aulas",
        "Materiais de Apoio",
        "Listas de Exercícios",
        "Quizzes",
      ]) {
        await expect(moduleTabs.getByRole("radio", { name: label, exact: true })).toBeEnabled();
      }
      await moduleTabs.getByRole("radio", { name: "Aulas", exact: true }).click();
      const lessonsPanel = page.getByRole("region", { name: "Aulas", exact: true });
      await expect(lessonsPanel.getByText("Aulas do módulo", { exact: true })).toBeVisible();
      await expect(lessonsPanel.getByText("Aulas vinculadas: 0")).toBeVisible();
      await page.getByRole("button", { name: "Fechar", exact: true }).click();
      await expect(lessonsPanel).toHaveCount(0);
      await expect(page.getByRole("tabpanel")).toHaveCount(0);

      // 4. Aula: biblioteca reutilizável; edição com 5 abas (Pré-requisitos/Materiais).
      await page.goto("/pt/admin/ensino/aulas");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Aulas", level: 1, exact: true })).toBeVisible();
      const lessonItem = page
        .getByRole("list", { name: "Biblioteca de Aulas" })
        .locator("li", { hasText: lessonTitle });
      await expect(lessonItem).toBeVisible();
      await lessonItem.getByRole("button", { name: "Editar aula" }).click();

      const lessonTabs = page.getByRole("radiogroup", { name: "Abas do item" });
      for (const label of [
        "Dados",
        "Pré-requisitos",
        "Materiais de Apoio",
        "Listas de Exercícios",
        "Quizzes",
      ]) {
        await expect(lessonTabs.getByRole("radio", { name: label, exact: true })).toBeEnabled();
      }
      await lessonTabs.getByRole("radio", { name: "Pré-requisitos", exact: true }).click();
      await expect(
        page
          .getByRole("region", { name: "Pré-requisitos", exact: true })
          .getByText("Pré-requisitos configurados"),
      ).toBeVisible();
      await lessonTabs.getByRole("radio", { name: "Materiais de Apoio", exact: true }).click();
      await expect(lessonTabs.getByRole("radio", { name: "Materiais de Apoio", exact: true })).toBeChecked();
      const materialsPanel = page.getByRole("region", { name: "Materiais de Apoio", exact: true });
      await expect(materialsPanel.getByText("Nenhum item vinculado.")).toBeVisible();
      await page.getByRole("button", { name: "Fechar", exact: true }).click();
      await expect(materialsPanel).toHaveCount(0);
      await expect(page.getByRole("tabpanel")).toHaveCount(0);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.query("DELETE FROM formations WHERE slug = $1", [formationSlug]);
        await pool.query("DELETE FROM modules WHERE id = $1", [moduleId]);
        await pool.query("DELETE FROM lessons WHERE id = $1", [lessonId]);
        await pool.query("DELETE FROM products WHERE id = $1", [courseProductId]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});

/**
 * Estúdio IA v3 — Fase E9 (`juliapontes#125`): páginas de aba única do Estúdio.
 * Cobre: `/admin/configuracoes/taxonomia` com as 3 abas (Disciplinas, Categorias, Palavras-chave)
 * trocando `?tab=` e o painel; `/admin/ensino/quizzes` com o toggle Quiz | Listas de Exercício
 * trocando `?kind=` e o título da página.
 */
test.describe("Página única — Taxonomia (?tab=) e Quiz/Lista (?kind=)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.114.${((Date.now() + 121) % 200) + 10}`,
    },
  });

  test("troca as 3 abas de Taxonomia e o toggle Quiz | Listas de Exercício", async ({ page }) => {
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
    const adminEmail = `single-tab-admin-e2e-${suffix}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await registerAdmin(page, adminEmail, pool);

      // 1. Taxonomia: 3 abas; trocar atualiza `?tab=` e mostra só o painel da aba.
      await page.goto("/pt/admin/configuracoes/taxonomia");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Taxonomia", level: 1 })).toBeVisible();
      const taxTabs = page.getByRole("radiogroup", { name: "Seções da taxonomia" });
      await expect(taxTabs).toBeVisible();
      await expect(taxTabs.getByRole("radio")).toHaveCount(3);
      for (const [label, slug] of [
        ["Categorias", "categorias"],
        ["Palavras-chave", "palavras-chave"],
        ["Disciplinas", "disciplinas"],
      ] as const) {
        await taxTabs.getByRole("radio", { name: label, exact: true }).click();
        await expect(page).toHaveURL(
          new RegExp(`/pt/admin/configuracoes/taxonomia\\?tab=${slug}$`, "u"),
        );
        await expect(taxTabs.getByRole("radio", { name: label, exact: true })).toHaveAttribute(
          "aria-checked",
          "true",
        );
        await expect(page.getByRole("heading", { name: label, level: 2 })).toBeVisible();
      }

      // 2. Quiz / Lista: toggle troca `?kind=` e o h1 acompanha o tipo ativo.
      await page.goto("/pt/admin/ensino/quizzes");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Quiz", level: 1, exact: true })).toBeVisible();
      const kindToggle = page.getByRole("radiogroup", { name: "Tipo de avaliação" });
      await expect(kindToggle.getByRole("radio", { name: "Quiz", exact: true })).toHaveAttribute(
        "aria-checked",
        "true",
      );

      await kindToggle.getByRole("radio", { name: "Listas de Exercício", exact: true }).click();
      await expect(page).toHaveURL(/\/pt\/admin\/ensino\/quizzes\?kind=EXERCISE_LIST$/u);
      await waitForStreamedPage(page);
      await expect(
        page.getByRole("heading", { name: "Listas de Exercício", level: 1, exact: true }),
      ).toBeVisible();
      const listToggle = page.getByRole("radiogroup", { name: "Tipo de avaliação" });
      await expect(
        listToggle.getByRole("radio", { name: "Listas de Exercício", exact: true }),
      ).toHaveAttribute("aria-checked", "true");

      await listToggle.getByRole("radio", { name: "Quiz", exact: true }).click();
      await expect(page).toHaveURL(/\/pt\/admin\/ensino\/quizzes\?kind=QUIZ$/u);
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Quiz", level: 1, exact: true })).toBeVisible();
      await expect(
        page
          .getByRole("radiogroup", { name: "Tipo de avaliação" })
          .getByRole("radio", { name: "Quiz", exact: true }),
      ).toHaveAttribute("aria-checked", "true");

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) await pool.end();
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
