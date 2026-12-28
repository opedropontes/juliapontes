import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { blockingAxeViolations } from "./a11y-themes";
import { cleanupE2eTestUser } from "./db-cleanup";

/**
 * Aguarda a fronteira de Suspense do layout (`loading.tsx` + streaming RSC) assentar
 * (evita a janela em que o DOM tem duas cópias dos campos durante a hidratação).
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
 * Item 9 do PO (issue #90): biblioteca de Aulas reutilizável em `/admin/cursos` → aba "Aulas":
 * criar aula sem curso, anexar ao módulo de um curso, editar e excluir (sem progresso).
 */
test.describe("Biblioteca de Aulas reutilizável entre cursos (item 9 do PO)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.107.${((Date.now() + 47) % 200) + 10}`,
    },
  });

  test("cria aula na biblioteca, anexa ao módulo de um curso, edita e exclui", async ({ page }) => {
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
    const adminEmail = `lessons-admin-e2e-${suffix}@juliapontes.test`;
    const productId = randomUUID();
    const courseId = randomUUID();
    const moduleId = randomUUID();
    const courseTitle = `Curso E2E Biblioteca ${suffix}`;
    const lessonTitle = `Aula E2E Biblioteca ${suffix}`;
    const editedTitle = `${lessonTitle} Editada`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      // 1. Admin com 2FA verificado (promoção + sessão direto no banco de teste)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Júlia Admin Biblioteca");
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
        }
        // Curso + módulo publicado para anexar a aula (limpos no finally)
        await pool.query(
          `INSERT INTO products (id, product_type, discipline, level, price_cents, credits_granted, status, position)
           VALUES ($1, 'RECORDED_COURSE', 'ITALIAN', 'ALL', 39700, 0, 'PUBLISHED', -1)`,
          [productId],
        );
        await pool.query(
          `INSERT INTO product_translations (id, product_id, locale, slug, title, subtitle, description, highlights_json)
           VALUES ($1, $2, 'pt', $3, $4, $5, $6, $7::jsonb),
                  ($8, $2, 'it', $9, $10, $5, $6, $7::jsonb)`,
          [
            randomUUID(),
            productId,
            `curso-e2e-biblioteca-${suffix}`,
            courseTitle,
            "Subtítulo do curso E2E",
            "Descrição do curso E2E",
            "[]",
            randomUUID(),
            `corso-e2e-biblioteca-${suffix}`,
            `Corso E2E Biblioteca ${suffix}`,
          ],
        );
        await pool.query(
          `INSERT INTO courses (id, product_id, workload_hours, certificate_enabled)
           VALUES ($1, $2, 10, true)`,
          [courseId, productId],
        );
        await pool.query(
          `INSERT INTO modules (id, course_id, position, title_pt, title_it)
           VALUES ($1, $2, 1, $3, $4)`,
          [moduleId, courseId, `Módulo E2E ${suffix}`, `Modulo E2E ${suffix}`],
        );
      }

      // 2. /admin/cursos → aba Aulas
      await page.goto("/pt/admin/cursos");
      await waitForStreamedPage(page);
      await expect(
        page.getByRole("heading", { name: "Cursos, Correções e Moderação" }),
      ).toBeVisible();
      await page.getByRole("radio", { name: /Aulas/ }).click();
      const libraryList = page.getByRole("list", { name: "Biblioteca de Aulas" });
      await expect(libraryList).toBeVisible();

      // 3. Cria aula na biblioteca (sem curso)
      await page.getByRole("button", { name: "Nova aula" }).click();
      await page.locator("#lesson-form-title-pt").fill(lessonTitle);
      await page.locator("#lesson-form-title-it").fill(`Lezione E2E Biblioteca ${suffix}`);
      await page.locator("#lesson-form-summary-pt").fill("Resumo da aula E2E da biblioteca.");
      await page.locator("#lesson-form-summary-it").fill("Riassunto della lezione E2E.");
      await page.locator("#lesson-form-notes-pt").fill("Notas didáticas da aula E2E.");
      await page.locator("#lesson-form-notes-it").fill("Note didattiche della lezione E2E.");
      await page.locator("#lesson-form-video-provider").selectOption("YOUTUBE");
      await page.locator("#lesson-form-video-id").fill("M7lc1UVf-VE");
      await page.locator("#lesson-form-duration").fill("900");
      await page.locator("#lesson-form-free-preview").check();
      const formAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(formAudit.violations)).toEqual([]);
      await page.getByRole("button", { name: "Salvar aula" }).click();

      const lessonItem = libraryList.locator("li", { hasText: lessonTitle });
      await expect(lessonItem).toBeVisible();
      await expect(lessonItem.getByText("Ainda não usada em nenhum curso")).toBeVisible();

      // 4. Anexa a aula ao módulo do curso criado
      await lessonItem.getByRole("button", { name: "Anexar a módulo" }).click();
      await page.locator("#lesson-attach-course").selectOption(courseId);
      await page.locator("#lesson-attach-module").selectOption(moduleId);
      await page.getByRole("button", { name: "Anexar aula ao módulo" }).click();
      const attachedItem = libraryList.locator("li", { hasText: lessonTitle });
      await expect(attachedItem.getByText("1 vínculo com módulo")).toBeVisible();
      await expect(attachedItem.getByText(`Cursos: ${courseTitle}`)).toBeVisible();

      const listAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(listAudit.violations)).toEqual([]);

      // 5. Edita a aula da biblioteca
      await attachedItem.getByRole("button", { name: "Editar aula" }).click();
      await expect(page.locator("#lesson-form-title-pt")).toHaveValue(lessonTitle);
      await page.locator("#lesson-form-title-pt").fill(editedTitle);
      await page.getByRole("button", { name: "Salvar aula" }).click();
      const editedItem = libraryList.locator("li", { hasText: editedTitle });
      await expect(editedItem).toBeVisible();
      await expect(editedItem.getByText("1 vínculo com módulo")).toBeVisible();

      // 6. Exclui a aula (sem progresso → cascade permitido)
      await editedItem.getByRole("button", { name: "Excluir aula" }).click();
      await editedItem.getByRole("button", { name: "Confirmar exclusão" }).click();
      await expect(libraryList.locator("li", { hasText: editedTitle })).toHaveCount(0);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.query(
          `DELETE FROM lessons WHERE id IN (
             SELECT lesson_id FROM lesson_translations WHERE title LIKE $1
           )`,
          [`${lessonTitle}%`],
        );
        await pool.query("DELETE FROM modules WHERE id = $1", [moduleId]);
        await pool.query("DELETE FROM courses WHERE id = $1", [courseId]);
        await pool.query("DELETE FROM product_translations WHERE product_id = $1", [productId]);
        await pool.query("DELETE FROM products WHERE id = $1", [productId]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
