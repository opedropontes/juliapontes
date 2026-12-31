// Spec: docs/specs/0015-ux-21-entity-detail-tabs-aria.md
// FR-005 (UX-21): painel das abas de detalhe escopado por região nomeada (getByRole("region")),
// zero role="tabpanel" em cena.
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
  await page.getByLabel("Nome completo").fill("Júlia Admin Ensino");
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
 * Fecha os toasts do Estúdio pelo botão de fechar (UX-23): o auto-dismiss pausa em hover/foco,
 * `error` fica até fechamento explícito e a região fixa do canto inferior direito pode cobrir
 * controles do card — então fecha antes de interagir com o conteúdo por baixo dela.
 */
async function closeAdminToasts(page: Page): Promise<void> {
  const toasts = page.locator(".jp-admin-toast-item");
  for (let remaining = await toasts.count(); remaining > 0; remaining -= 1) {
    // O auto-dismiss (5 s) pode levar o toast entre a contagem e o clique; o timeout curto e o
    // `expect` final por contagem evitam travar o teste se isso acontecer.
    await toasts
      .first()
      .getByRole("button")
      .click({ timeout: 3_000 })
      .catch(() => undefined);
  }
  await expect(toasts).toHaveCount(0);
}

/**
 * Estúdio IA v2 — Fase 6b (`juliapontes#117`):
 * 1) `/admin/ensino/formacoes` e `/admin/ensino/modulos` são painéis reais (sem stub):
 *    formação exige ≥ 2 cursos para publicar (`422 FORMATION_MIN_COURSES`) e módulo é criado
 *    standalone;
 * 2) formulários de Aulas/Perguntas gravam taxonomia N-N e configuram/removem pré-requisitos
 *    via `/api/admin/prerequisites`;
 * 3) Quiz é criado sem Aula em `/admin/ensino/quizzes` (`assessments.kind = 'QUIZ'`) e
 *    Listas/Materiais exibem os seletores múltiplos de taxonomia e o bloco de pré-requisitos.
 */
test.describe("Estúdio IA v2 — Ensino: Formações, Módulos, N-N, Pré-requisitos e Quiz sem Aula", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.108.${((Date.now() + 91) % 200) + 10}`,
    },
  });

  test("Formações e Módulos: painéis reais com publicação e CRUD", async ({ page }) => {
    test.setTimeout(150_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (
        msg.type() === "error" &&
        !msg.text().includes("status of 401") &&
        // 422 esperado ao tentar publicar formação com < 2 cursos (regra de negócio)
        !msg.text().includes("status of 422")
      ) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const adminEmail = `ensino-relations-admin-e2e-${suffix}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;
    const productIds = [randomUUID(), randomUUID()];
    const courseIds = [randomUUID(), randomUUID()];
    const courseTitles = [`Curso E2E Formação A ${suffix}`, `Curso E2E Formação B ${suffix}`];
    const formationSlug = `formacao-e2e-${suffix}`;
    const formationTitle = `Formação E2E ${suffix}`;
    const moduleTitle = `Módulo E2E ${suffix}`;

    try {
      await registerAdmin(page, adminEmail, pool);
      if (pool) {
        for (let i = 0; i < 2; i += 1) {
          await pool.query(
            `INSERT INTO products (id, product_type, discipline, level, price_cents, credits_granted, status, position)
             VALUES ($1, 'RECORDED_COURSE', 'ITALIAN', 'ALL', 29700, 0, 'PUBLISHED', $2)`,
            [productIds[i], -1 - i],
          );
          await pool.query(
            `INSERT INTO product_translations (id, product_id, locale, slug, title, subtitle, description, highlights_json)
             VALUES ($1, $2, 'pt', $3, $4, $5, $6, '[]'::jsonb),
                    ($7, $2, 'it', $8, $9, $5, $6, '[]'::jsonb)`,
            [
              randomUUID(),
              productIds[i],
              `curso-e2e-formacao-${i}-${suffix}`,
              courseTitles[i],
              "Subtítulo do curso E2E",
              "Descrição do curso E2E",
              randomUUID(),
              `corso-e2e-formazione-${i}-${suffix}`,
              `Corso E2E Formazione ${i} ${suffix}`,
            ],
          );
          await pool.query(
            `INSERT INTO courses (id, product_id, workload_hours, certificate_enabled)
             VALUES ($1, $2, 10, true)`,
            [courseIds[i], productIds[i]],
          );
        }
      }

      // 1. /admin/ensino/formacoes — painel real (sem stub "Em construção")
      await page.goto("/pt/admin/ensino/formacoes");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Formações", level: 1 })).toBeVisible();
      await expect(page.getByText(/Em construção/i)).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Nova formação" }).first()).toBeVisible();

      await page.getByRole("button", { name: "Nova formação" }).first().click();
      // Criação: só a aba Dados fica ativa; as abas de relação ficam desabilitadas com a dica.
      await expect(page.getByRole("radiogroup", { name: "Abas do item" })).toBeVisible();
      await expect(page.getByRole("radio", { name: "Dados", exact: true })).toBeEnabled();
      for (const label of [
        "Pré-requisitos",
        "Cursos",
        "Materiais de Apoio",
        "Listas de Exercícios",
        "Quizzes",
      ]) {
        await expect(page.getByRole("radio", { name: label, exact: true })).toBeDisabled();
      }
      await expect(page.getByText("Salve o item para configurar…")).toBeVisible();
      await page.locator("#formation-slug").fill(formationSlug);
      await page.locator("#formation-pt-title").fill(formationTitle);
      await page.locator("#formation-pt-summary").fill("Formação criada no E2E do Estúdio.");
      await page.locator("main form").getByRole("button", { name: "Salvar alterações" }).click();

      const formationCard = page.locator(`section[aria-label="${formationTitle}"]`);
      await expect(formationCard).toBeVisible();
      await expect(formationCard.getByText("Rascunho", { exact: true })).toBeVisible();
      await closeAdminToasts(page);

      // Publicar com 0 cursos → erro de regra de negócio (422 FORMATION_MIN_COURSES)
      await formationCard.getByRole("button", { name: "Publicar" }).click();
      await expect(
        formationCard.getByText("Uma formação precisa de pelo menos 2 cursos para ser publicada."),
      ).toBeVisible();
      await closeAdminToasts(page);

      // Edição: 6 abas habilitadas; Pré-requisitos/Cursos/Materiais/Listas/Quizzes trocam o painel
      await formationCard.getByRole("button", { name: "Editar", exact: true }).click();
      await expect(page.getByRole("tabpanel")).toHaveCount(0);
      const dataPanel = page.getByRole("region", { name: "Dados", exact: true });
      for (const label of ["Dados", "Pré-requisitos", "Cursos", "Materiais de Apoio", "Listas de Exercícios", "Quizzes"]) {
        await expect(page.getByRole("radio", { name: label, exact: true })).toBeEnabled();
      }
      await expect(page.getByText("Salve o item para configurar…")).toHaveCount(0);

      await page.getByRole("radio", { name: "Pré-requisitos", exact: true }).click();
      await expect(page.getByRole("radio", { name: "Pré-requisitos", exact: true })).toBeChecked();
      await expect(
        page
          .getByRole("region", { name: "Pré-requisitos", exact: true })
          .getByText("Pré-requisitos configurados"),
      ).toBeVisible();
      await expect(page.locator("#formation-slug")).toHaveCount(0);

      await page.getByRole("radio", { name: "Cursos", exact: true }).click();
      const coursesPanel = page.getByRole("region", { name: "Cursos", exact: true });
      await expect(coursesPanel.getByRole("heading", { name: "Cursos da formação" })).toBeVisible();
      await expect(coursesPanel.getByText("Cursos vinculados: 0")).toBeVisible();
      // Grava na hora e mantém a aba Cursos ativa após atualizar o registro
      await coursesPanel.getByLabel("Adicionar curso").selectOption(courseIds[0]!);
      await coursesPanel.getByRole("button", { name: "Adicionar", exact: true }).click();
      await expect(coursesPanel.getByText("Cursos vinculados: 1")).toBeVisible();
      await expect(page.getByRole("radio", { name: "Cursos", exact: true })).toBeChecked();
      await closeAdminToasts(page);

      await page.getByRole("radio", { name: "Materiais de Apoio", exact: true }).click();
      await expect(
        page
          .getByRole("region", { name: "Materiais de Apoio", exact: true })
          .getByText("Nenhum item vinculado."),
      ).toBeVisible();
      await page.getByRole("radio", { name: "Quizzes", exact: true }).click();
      const quizzesPanel = page.getByRole("region", { name: "Quizzes", exact: true });
      await expect(quizzesPanel.getByText("Nenhum item vinculado.")).toBeVisible();
      await expect(page.getByRole("radio", { name: "Quizzes", exact: true })).toBeChecked();

      // Volta para Dados, confirma o form atual e fecha
      await page.getByRole("radio", { name: "Dados", exact: true }).click();
      await expect(page.locator("#formation-slug")).toBeVisible();
      await dataPanel.getByRole("button", { name: "Cancelar", exact: true }).click();
      await expect(dataPanel).toHaveCount(0);
      await expect(page.getByRole("tabpanel")).toHaveCount(0);

      // Publicar com 1 curso → continua bloqueado; vincula o 2º curso e publica
      await formationCard.getByRole("button", { name: "Publicar" }).click();
      await expect(
        formationCard.getByText("Uma formação precisa de pelo menos 2 cursos para ser publicada."),
      ).toBeVisible();
      await closeAdminToasts(page);

      await formationCard
        .getByLabel("Adicionar curso")
        .selectOption(courseIds[1]!);
      await formationCard.getByRole("button", { name: "Adicionar", exact: true }).click();
      await expect(formationCard.getByText("Cursos vinculados: 2")).toBeVisible();
      await closeAdminToasts(page);
      await formationCard.getByRole("button", { name: "Publicar" }).click();
      await expect(formationCard.getByText("Publicado", { exact: true })).toBeVisible();

      const formationAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(formationAudit.violations)).toEqual([]);
      await closeAdminToasts(page);

      // Exclui a formação criada
      await formationCard.getByRole("button", { name: /Excluir/ }).click();
      await formationCard.getByRole("button", { name: "Confirmar" }).click();
      await expect(formationCard).toBeHidden();

      // 2. /admin/ensino/modulos — painel real (sem stub)
      await page.goto("/pt/admin/ensino/modulos");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Módulos", level: 1 })).toBeVisible();
      await expect(page.getByText(/Em construção/i)).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Novo módulo" })).toBeVisible();

      await page.getByRole("button", { name: "Novo módulo" }).click();
      await page.locator("#module-title-pt").fill(moduleTitle);
      await page.locator("#module-title-it").fill(`Modulo E2E ${suffix}`);
      await page.locator("main form").getByRole("button", { name: "Salvar alterações" }).click();

      const moduleCard = page.locator(`section[aria-label="${moduleTitle}"]`);
      await expect(moduleCard).toBeVisible();
      await expect(moduleCard.getByText("Rascunho", { exact: true })).toBeVisible();

      const moduleAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(moduleAudit.violations)).toEqual([]);
      await closeAdminToasts(page);

      await moduleCard.getByRole("button", { name: /Excluir/ }).click();
      await moduleCard.getByRole("button", { name: "Confirmar" }).click();
      await expect(moduleCard).toBeHidden();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.query("DELETE FROM formations WHERE slug = $1", [formationSlug]);
        await pool.query("DELETE FROM modules WHERE title_pt = $1", [moduleTitle]);
        await pool.query("DELETE FROM products WHERE id = ANY($1::uuid[])", [productIds]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });

  test("Aulas/Perguntas: taxonomia N-N e pré-requisitos; Quiz sem Aula e seletores em Listas/Materiais", async ({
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
    const adminEmail = `ensino-nn-admin-e2e-${suffix}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;
    const lessonTitle = `Aula E2E N-N ${suffix}`;
    const questionPrompt = `Pergunta E2E N-N ${suffix}: il verbo essere è irregolare?`;
    const quizTitle = `Quiz E2E Sem Aula ${suffix}`;
    const disciplineId = randomUUID();
    const categoryId = randomUUID();
    const tagId = randomUUID();

    try {
      await registerAdmin(page, adminEmail, pool);
      if (!pool) throw new Error("DATABASE_URL é obrigatório no e2e de Ensino");

      // Taxonomia própria do teste (não depende do seed: o CI não cria categorias no db:seed)
      await pool.query(
        `INSERT INTO disciplines (id, slug, name_pt, name_it, position)
         VALUES ($1, $2, 'Disciplina E2E', 'Disciplina E2E', 999)`,
        [disciplineId, `disciplina-e2e-${suffix}`],
      );
      await pool.query(
        `INSERT INTO categories (id, slug, name_pt, name_it, position)
         VALUES ($1, $2, 'Categoria E2E', 'Categoria E2E', 999)`,
        [categoryId, `categoria-e2e-${suffix}`],
      );
      await pool.query(
        `INSERT INTO tags (id, slug, name_pt, name_it)
         VALUES ($1, $2, 'Tag E2E', 'Tag E2E')`,
        [tagId, `tag-e2e-${suffix}`],
      );

      // 1. Aulas: cria aula com Categoria (árvore) + Disciplina + Palavra-chave (N-N)
      await page.goto("/pt/admin/ensino/aulas");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Aulas", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Nova aula" }).click();
      // Aulas em abas (Fase E5): item novo mostra só Dados + dica de salvar o item.
      await expect(page.getByRole("radiogroup", { name: "Abas do item" })).toBeVisible();
      await expect(page.getByText("Salve o item para configurar…")).toBeVisible();
      await page.locator("#lesson-form-title-pt").fill(lessonTitle);
      await page.locator("#lesson-form-title-it").fill(`Lezione E2E N-N ${suffix}`);
      await page.locator("#lesson-form-summary-pt").fill("Resumo da aula E2E N-N.");
      await page.locator("#lesson-form-summary-it").fill("Riassunto della lezione E2E N-N.");
      await page.locator("#lesson-form-notes-pt").fill("Notas didáticas da aula E2E N-N.");
      await page.locator("#lesson-form-notes-it").fill("Note didattiche della lezione E2E N-N.");
      await page.locator("#lesson-form-video-provider").selectOption("YOUTUBE");
      await page.locator("#lesson-form-video-id").fill("M7lc1UVf-VE");
      await page.locator(`#lesson-taxonomy-discipline-${disciplineId!}`).check();
      await page.locator(`#lesson-taxonomy-category-${categoryId!}`).check();
      await page.locator(`#lesson-taxonomy-tag-${tagId!}`).check();
      const lessonFormAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(lessonFormAudit.violations)).toEqual([]);
      await page.getByRole("button", { name: "Salvar aula" }).click();

      const libraryList = page.getByRole("list", { name: "Biblioteca de Aulas" });
      const lessonItem = libraryList.locator("li", { hasText: lessonTitle });
      await expect(lessonItem).toBeVisible();

      let lessonId: string | null = null;
      if (pool) {
        const lRes = await pool.query<{ id: string }>(
          `SELECT l.id FROM lessons l
           JOIN lesson_translations lt ON lt.lesson_id = l.id
           WHERE lt.title = $1 LIMIT 1`,
          [lessonTitle],
        );
        lessonId = lRes.rows[0]?.id ?? null;
        expect(lessonId, "aula criada deve existir no banco").toBeTruthy();
        const discLinks = await pool.query<{ discipline_id: string }>(
          "SELECT discipline_id FROM entity_disciplines WHERE entity_type = 'LESSON' AND entity_id = $1",
          [lessonId],
        );
        const catLinks = await pool.query<{ category_id: string }>(
          "SELECT category_id FROM entity_categories WHERE entity_type = 'LESSON' AND entity_id = $1",
          [lessonId],
        );
        const tagLinks = await pool.query<{ tag_id: string }>(
          "SELECT tag_id FROM entity_tags WHERE entity_type = 'LESSON' AND entity_id = $1",
          [lessonId],
        );
        expect(discLinks.rows.map((r) => r.discipline_id)).toEqual([disciplineId]);
        expect(catLinks.rows.map((r) => r.category_id)).toEqual([categoryId]);
        expect(tagLinks.rows.map((r) => r.tag_id)).toEqual([tagId]);
      }

      // 2. Perguntas: cria pergunta com taxonomia N-N e configura/remove pré-requisito (Aula)
      await page.goto("/pt/admin/ensino/perguntas");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Perguntas", level: 1 })).toBeVisible();
      await page.getByRole("button", { name: "Nova pergunta" }).click();
      await expect(page.getByText("Salve o item para configurar pré-requisitos.")).toBeVisible();
      await page.locator("#q-type").selectOption("TRUE_FALSE");
      await page.locator("#q-prompt").fill(questionPrompt);
      await page.locator(`#question-taxonomy-discipline-${disciplineId!}`).check();
      await page.locator(`#question-taxonomy-category-${categoryId!}`).check();
      await page.locator(`#question-taxonomy-tag-${tagId!}`).check();
      await page.locator("main form").getByRole("button", { name: "Salvar alterações" }).click();

      const questionRow = page.locator("main li", { hasText: questionPrompt });
      await expect(questionRow).toBeVisible();
      await questionRow.getByRole("button", { name: "Editar", exact: true }).click();

      await expect(
        page.getByPlaceholder("Buscar entidade para pré-requisito..."),
      ).toBeVisible();
      await page.locator("#prereq-type").selectOption("LESSON");
      await page.locator("#prereq-blocks-access").check();
      const prerequisiteCandidate = page
        .locator("li", { hasText: lessonTitle })
        .filter({ has: page.getByRole("button", { name: "Adicionar", exact: true }) });
      await prerequisiteCandidate
        .getByRole("button", { name: "Adicionar", exact: true })
        .click();

      const configuredList = page.getByRole("list", { name: "Pré-requisitos configurados" });
      await expect(configuredList.locator("li", { hasText: lessonTitle })).toBeVisible();
      await expect(configuredList.getByText("Bloqueia acesso", { exact: true })).toBeVisible();

      let questionId: string | null = null;
      if (pool) {
        const qRes = await pool.query<{ id: string }>(
          "SELECT id FROM question_bank_items WHERE prompt_pt = $1 LIMIT 1",
          [questionPrompt],
        );
        questionId = qRes.rows[0]?.id ?? null;
        expect(questionId, "pergunta criada deve existir no banco").toBeTruthy();
        const pRes = await pool.query<{ blocks_access: boolean; prerequisite_id: string }>(
          `SELECT blocks_access, prerequisite_id FROM prerequisites
           WHERE entity_type = 'QUESTION' AND entity_id = $1 AND prerequisite_type = 'LESSON'`,
          [questionId],
        );
        expect(pRes.rows).toEqual([
          { blocks_access: true, prerequisite_id: lessonId },
        ]);
        const qDisc = await pool.query<{ discipline_id: string }>(
          "SELECT discipline_id FROM entity_disciplines WHERE entity_type = 'QUESTION' AND entity_id = $1",
          [questionId],
        );
        // O formulário pré-seleciona a primeira disciplina do snapshot; a disciplina do teste é somada
        expect(qDisc.rows.map((r) => r.discipline_id)).toContain(disciplineId);
      }

      // Remove o pré-requisito e confirma no banco
      await configuredList
        .locator("li", { hasText: lessonTitle })
        .getByRole("button", { name: "Remover", exact: true })
        .click();
      await expect(configuredList.locator("li", { hasText: lessonTitle })).toHaveCount(0);
      if (pool && questionId) {
        const pRes = await pool.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM prerequisites
           WHERE entity_type = 'QUESTION' AND entity_id = $1 AND prerequisite_type = 'LESSON'`,
          [questionId],
        );
        expect(pRes.rows[0]?.count).toBe(0);
      }
      await page.locator("main").getByRole("button", { name: "Cancelar" }).click();

      // 3. Quiz sem Aula: kind travado em QUIZ na página de Quizzes e salvo como assessment
      await page.goto("/pt/admin/ensino/quizzes");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Quiz", level: 1 })).toBeVisible();
      await page.getByRole("button", { name: "Nova lista ou quiz" }).click();
      await expect(page.locator("#a-kind")).toBeDisabled();
      await expect(page.locator("#a-kind")).toHaveValue("QUIZ");
      await expect(page.getByText("Salve o item para configurar pré-requisitos.")).toBeVisible();
      await page.locator("#a-title").fill(quizTitle);
      await page.locator("#a-mode").selectOption("RANDOM_PER_ATTEMPT");
      const quizFormAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(quizFormAudit.violations)).toEqual([]);
      await page.locator("main form").getByRole("button", { name: "Salvar alterações" }).click();

      const quizRow = page.locator("main li", { hasText: quizTitle });
      await expect(quizRow).toBeVisible();
      await expect(quizRow.getByText("Quiz (com nota mínima)", { exact: true })).toBeVisible();

      if (pool) {
        const aRes = await pool.query<{ kind: string }>(
          "SELECT kind FROM assessments WHERE title_pt = $1 AND deleted_at IS NULL LIMIT 1",
          [quizTitle],
        );
        expect(aRes.rows[0]?.kind).toBe("QUIZ");
      }

      await quizRow.getByRole("button", { name: /Excluir/ }).click();
      await quizRow.getByRole("button", { name: "Confirmar" }).click();
      await expect(quizRow).toBeHidden();

      // 4. Listas: kind travado em EXERCISE_LIST e mesmos blocos N-N/pré-requisitos
      // (rota legada /admin/ensino/listas redireciona para ?kind=EXERCISE_LIST — Fase B3)
      await page.goto("/pt/admin/ensino/quizzes?kind=EXERCISE_LIST");
      await waitForStreamedPage(page);
      await expect(
        page.getByRole("heading", { name: "Listas de Exercício", level: 1 }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Nova lista ou quiz" }).click();
      await expect(page.locator("#a-kind")).toBeDisabled();
      await expect(page.locator("#a-kind")).toHaveValue("EXERCISE_LIST");
      await expect(page.getByText("Salve o item para configurar pré-requisitos.")).toBeVisible();

      // 5. Materiais: seletor múltiplo N-N + bloco de pré-requisitos no formulário
      await page.goto("/pt/admin/ensino/materiais");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Materiais de Apoio", level: 1 })).toBeVisible();
      await page.getByRole("button", { name: /Novo material de apoio/ }).click();
      await expect(page.locator(`#material-taxonomy-discipline-${disciplineId!}`)).toBeVisible();
      await expect(page.getByText("Classificação (categorias, disciplinas e palavras-chave)")).toBeVisible();
      await expect(page.getByText("Salve o item para configurar pré-requisitos.")).toBeVisible();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        const lessonRes = await pool.query<{ id: string }>(
          `SELECT l.id FROM lessons l JOIN lesson_translations lt ON lt.lesson_id = l.id
           WHERE lt.title = $1`,
          [lessonTitle],
        );
        const questionRes = await pool.query<{ id: string }>(
          "SELECT id FROM question_bank_items WHERE prompt_pt = $1",
          [questionPrompt],
        );
        const assessmentRes = await pool.query<{ id: string }>(
          "SELECT id FROM assessments WHERE title_pt = $1",
          [quizTitle],
        );
        const entityIds = [
          ...lessonRes.rows.map((r) => r.id),
          ...questionRes.rows.map((r) => r.id),
          ...assessmentRes.rows.map((r) => r.id),
        ];
        const questionIds = questionRes.rows.map((r) => r.id);
        if (entityIds.length > 0) {
          await pool.query(
            "DELETE FROM prerequisites WHERE entity_id = ANY($1::uuid[]) OR prerequisite_id = ANY($1::uuid[])",
            [entityIds],
          );
          for (const table of ["entity_categories", "entity_tags", "entity_disciplines"]) {
            await pool.query(`DELETE FROM ${table} WHERE entity_id = ANY($1::uuid[])`, [entityIds]);
          }
        }
        if (questionIds.length > 0) {
          await pool.query("DELETE FROM question_bank_items WHERE id = ANY($1::uuid[])", [
            questionIds,
          ]);
        }
        if (lessonRes.rows.length > 0) {
          await pool.query("DELETE FROM lessons WHERE id = ANY($1::uuid[])", [
            lessonRes.rows.map((r) => r.id),
          ]);
        }
        if (assessmentRes.rows.length > 0) {
          await pool.query("DELETE FROM assessments WHERE id = ANY($1::uuid[])", [
            assessmentRes.rows.map((r) => r.id),
          ]);
        }
        await pool.query("DELETE FROM categories WHERE id = $1", [categoryId]);
        await pool.query("DELETE FROM tags WHERE id = $1", [tagId]);
        await pool.query("DELETE FROM disciplines WHERE id = $1", [disciplineId]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
