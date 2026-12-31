import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { blockingAxeViolations } from "./a11y-themes";
import { cleanupE2eInstitutionalPage, cleanupE2eTestUser } from "./db-cleanup";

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

const PAGE_SLUG = "imprensa";

/**
 * Item 2 do PO (issue #83): CRUD de páginas institucionais no Estúdio (`/admin/site/paginas`)
 * e render público em `/paginas/<slug>` com fallback bilíngue PT→IT.
 */
test.describe("Páginas institucionais — CRUD no Estúdio e rota pública (item 2 do PO)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.104.${((Date.now() + 57) % 200) + 10}`,
    },
  });

  test("cria página publicada, renderiza em /pt/paginas/imprensa, edita o título, volta a rascunho (404) e exclui/restaura", async ({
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

    const uniqueEmail = `pages-e2e-${Date.now()}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await cleanupE2eInstitutionalPage(PAGE_SLUG);

      // 1. Cria conta e promove a EDITOR (permissão content:manage_pages)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Editora Páginas Teste");
      await page.locator("#register-cpf").fill("529.982.247-25");
      await page.getByLabel("Endereço de e-mail").fill(uniqueEmail);
      await page.getByLabel("Criar senha").fill("SenhaForteAdmin2026!");
      await page.getByLabel("Data de nascimento").fill("1990-05-20");
      await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
      await page.getByRole("button", { name: "Criar conta" }).click();
      await expect(page).toHaveURL(/\/pt\/conta/);

      if (pool) {
        await pool.query("UPDATE users SET role = 'EDITOR' WHERE email = $1", [uniqueEmail]);
      }

      // 2. /admin/paginas: lista vazia → cria página PUBLISHED pelo drawer
      await page.goto("/pt/admin/site/paginas");
      await expect(page.getByRole("heading", { name: "Páginas institucionais" }).first()).toBeVisible();
      const listAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(listAudit.violations)).toEqual([]);

      await page.getByRole("button", { name: "Nova página" }).first().click();
      const drawer = page.locator("dialog[open]");
      await expect(drawer).toBeVisible();
      await drawer.locator("#page-slug-input").fill(PAGE_SLUG);
      await drawer.locator("#page-title-input").fill("Imprensa");
      await drawer
        .locator("#page-summary-input")
        .fill("Materiais e contatos para jornalistas.");
      await drawer.locator("#page-status-select").selectOption("PUBLISHED");
      const drawerAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(drawerAudit.violations)).toEqual([]);
      await drawer.getByRole("button", { name: "Salvar página" }).click();
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await expect(page.getByRole("cell", { name: "/imprensa" })).toBeVisible();
      await expect(
        page
          .getByRole("row", { name: /\/imprensa/ })
          .getByRole("cell", { name: "Publicada" }),
      ).toBeVisible();

      // 3. Rota pública renderiza a página publicada em PT e cai no fallback PT em IT
      await page.goto("/pt/paginas/imprensa");
      await expect(page.getByRole("heading", { level: 1, name: "Imprensa" })).toBeVisible();
      await expect(
        page.getByText("Materiais e contatos para jornalistas."),
      ).toBeVisible();
      const publicAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(publicAudit.violations)).toEqual([]);

      await page.goto("/it/paginas/imprensa");
      await expect(page.getByRole("heading", { level: 1, name: "Imprensa" })).toBeVisible();

      // 4. Editar o título no drawer → reflete na rota pública
      await page.goto("/pt/admin/site/paginas");
      await page.getByRole("button", { name: "Editar", exact: true }).first().click();
      await expect(drawer).toBeVisible();
      await drawer.locator("#page-title-input").fill("Sala de imprensa");
      await drawer.getByRole("button", { name: "Salvar página" }).click();
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await page.goto("/pt/paginas/imprensa");
      await expect(
        page.getByRole("heading", { level: 1, name: "Sala de imprensa" }),
      ).toBeVisible();

      // 5. Voltar para DRAFT → rota pública renderiza o 404 editorial com noindex.
      // Nota: `src/app/[locale]/loading.tsx` inicia o streaming antes do `notFound()`, então o
      // status HTTP permanece 200 (comportamento do Next documentado em loading.md#status-codes
      // e idêntico ao blog/cursos); o HTML traz a UI 404 e `<meta name="robots" content="noindex">`.
      await page.goto("/pt/admin/site/paginas");
      await page.getByRole("button", { name: "Editar", exact: true }).first().click();
      await expect(drawer).toBeVisible();
      await drawer.locator("#page-status-select").selectOption("DRAFT");
      await drawer.getByRole("button", { name: "Salvar página" }).click();
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await page.goto("/pt/paginas/imprensa");
      await expect(
        page.getByRole("heading", { level: 1, name: "Página não encontrada" }),
      ).toBeVisible();
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
        "content",
        /noindex/,
      );

      // 6. Excluir (soft delete) → vai para a Lixeira; restaurar devolve à lista ativa
      await page.goto("/pt/admin/site/paginas");
      await page.getByRole("button", { name: "Excluir", exact: true }).first().click();
      await page.getByRole("button", { name: "Excluir página", exact: true }).click();
      await expect(page.getByText("Nenhuma página institucional ainda")).toBeVisible();
      await page.getByRole("button", { name: "Lixeira", exact: true }).click();
      await expect(page.getByRole("cell", { name: /imprensa--del-/ })).toBeVisible();
      await page.getByRole("button", { name: "Restaurar", exact: true }).first().click();
      await expect(page.getByText("Página restaurada.")).toBeVisible();
      await page.getByRole("button", { name: "Voltar aos ativos", exact: true }).click();
      await expect(page.getByRole("cell", { name: "/imprensa" })).toBeVisible();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await cleanupE2eInstitutionalPage(PAGE_SLUG);
      await cleanupE2eTestUser(uniqueEmail);
      if (pool) await pool.end();
    }
  });
});
