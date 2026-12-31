// Spec: docs/specs/0001-estudio-v3-fase-f-aparencia-menu.md
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { cleanupE2eTestUser } from "./db-cleanup";

// Contrato de UI da Fase F (FR-004) com que a implementação (F2) precisa convergir:
// radiogroup "Seções da aparência" com os rádios Pré-visualização | Cores | Fontes | Marca | Menu | Textos;
// o painel ativo mostra o conteúdo correspondente (Preview, Cores, Fontes, Marca,
// NavItemsPanel em lista única e os textos da UI).
const TABS_GROUP = "Seções da aparência";
const TAB_LABELS = {
  preview: "Pré-visualização",
  cores: "Cores",
  fontes: "Fontes",
  marca: "Marca",
  menu: "Menu",
  textos: "Textos",
} as const;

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
  await page.getByLabel("Nome completo").fill("Admin Aparência Abas");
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
 * Estúdio IA v3 — Fase F (`juliapontes#126`): Aparência em abas em `/admin/site/aparencia?tab=`.
 * Cobre FR-004 (abas preview|cores|fontes|marca|menu|textos, default preview, troca de URL ao
 * alternar, `?tab=` inválido cai em preview) e FR-005 (rotas antigas `/menus` e `/textos`
 * redirecionam para `?tab=menu` e `?tab=textos`).
 */
test.describe("Aparência em abas — /admin/site/aparencia?tab= (Fase F)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.115.${((Date.now() + 59) % 200) + 10}`,
    },
  });

  test("?tab= mostra a aba certa, alternar atualiza a URL, sem tab/inválido cai em Preview e rotas antigas redirecionam", async ({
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

    const adminEmail = `appearance-tabs-e2e-${Date.now()}${Math.floor(Math.random() * 1000)}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await registerAdmin(page, adminEmail, pool);

      // 1. Sem `tab` → Preview é a aba ativa (FR-004).
      await page.goto("/pt/admin/site/aparencia");
      await waitForStreamedPage(page);
      await expect(
        page.getByRole("heading", { name: "Aparência do site e do admin", exact: true }),
      ).toBeVisible();
      const tabs = page.getByRole("radiogroup", { name: TABS_GROUP });
      await expect(tabs).toBeVisible();
      await expect(tabs.getByRole("radio", { name: TAB_LABELS.preview, exact: true })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expect(
        page.getByRole("heading", { name: TAB_LABELS.preview, exact: true }).first(),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: TAB_LABELS.fontes, exact: true }),
      ).toHaveCount(0);

      // 2. ?tab= direto de cada aba: a aba certa fica ativa e o painel correspondente aparece.
      await page.goto("/pt/admin/site/aparencia?tab=cores");
      await waitForStreamedPage(page);
      await expect(
        page
          .getByRole("radiogroup", { name: TABS_GROUP })
          .getByRole("radio", { name: TAB_LABELS.cores, exact: true }),
      ).toHaveAttribute("aria-checked", "true");
      await expect(
        page.getByRole("heading", { name: TAB_LABELS.cores, exact: true }).first(),
      ).toBeVisible();

      await page.goto("/pt/admin/site/aparencia?tab=fontes");
      await waitForStreamedPage(page);
      await expect(
        page
          .getByRole("radiogroup", { name: TABS_GROUP })
          .getByRole("radio", { name: TAB_LABELS.fontes, exact: true }),
      ).toHaveAttribute("aria-checked", "true");
      await expect(
        page.getByRole("heading", { name: TAB_LABELS.fontes, exact: true }).first(),
      ).toBeVisible();

      await page.goto("/pt/admin/site/aparencia?tab=marca");
      await waitForStreamedPage(page);
      await expect(
        page
          .getByRole("radiogroup", { name: TABS_GROUP })
          .getByRole("radio", { name: TAB_LABELS.marca, exact: true }),
      ).toHaveAttribute("aria-checked", "true");
      await expect(
        page.getByRole("heading", { name: TAB_LABELS.marca, exact: true }).first(),
      ).toBeVisible();

      await page.goto("/pt/admin/site/aparencia?tab=menu");
      await waitForStreamedPage(page);
      await expect(
        page
          .getByRole("radiogroup", { name: TABS_GROUP })
          .getByRole("radio", { name: TAB_LABELS.menu, exact: true }),
      ).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("button", { name: "Adicionar item", exact: true })).toBeVisible();
      await expect(
        page.getByRole("heading", { name: TAB_LABELS.preview, exact: true }),
      ).toHaveCount(0);

      await page.goto("/pt/admin/site/aparencia?tab=textos");
      await waitForStreamedPage(page);
      await expect(
        page
          .getByRole("radiogroup", { name: TABS_GROUP })
          .getByRole("radio", { name: TAB_LABELS.textos, exact: true }),
      ).toHaveAttribute("aria-checked", "true");
      await expect(
        page.getByLabel("Texto personalizado de nav.catalog em Português"),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: TAB_LABELS.preview, exact: true }),
      ).toHaveCount(0);

      // 3. Alternar pelas abas troca a URL via router.replace (FR-004).
      await page.goto("/pt/admin/site/aparencia");
      await waitForStreamedPage(page);
      const controls = page.getByRole("radiogroup", { name: TABS_GROUP });
      await controls.getByRole("radio", { name: TAB_LABELS.cores, exact: true }).click();
      await expect(page).toHaveURL(/\/pt\/admin\/site\/aparencia\?tab=cores$/u, { timeout: 15_000 });
      await controls.getByRole("radio", { name: TAB_LABELS.menu, exact: true }).click();
      await expect(page).toHaveURL(/\/pt\/admin\/site\/aparencia\?tab=menu$/u, { timeout: 15_000 });
      await expect(page.getByRole("button", { name: "Adicionar item", exact: true })).toBeVisible();
      await controls.getByRole("radio", { name: TAB_LABELS.textos, exact: true }).click();
      await expect(page).toHaveURL(/\/pt\/admin\/site\/aparencia\?tab=textos$/u, { timeout: 15_000 });
      await expect(
        page.getByLabel("Texto personalizado de nav.catalog em Português"),
      ).toBeVisible();

      // 4. ?tab= inválido → cai em Preview (sem 500).
      await page.goto("/pt/admin/site/aparencia?tab=invalido");
      await waitForStreamedPage(page);
      await expect(
        page
          .getByRole("radiogroup", { name: TABS_GROUP })
          .getByRole("radio", { name: TAB_LABELS.preview, exact: true }),
      ).toHaveAttribute("aria-checked", "true");
      await expect(
        page.getByRole("heading", { name: TAB_LABELS.preview, exact: true }).first(),
      ).toBeVisible();

      // 5. Rotas antigas redirecionam para a aba equivalente (FR-005).
      await page.goto("/pt/admin/site/aparencia/menus");
      await waitForStreamedPage(page);
      await expect(page).toHaveURL(/\/pt\/admin\/site\/aparencia\?tab=menu$/u, { timeout: 15_000 });
      await expect(
        page
          .getByRole("radiogroup", { name: TABS_GROUP })
          .getByRole("radio", { name: TAB_LABELS.menu, exact: true }),
      ).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("button", { name: "Adicionar item", exact: true })).toBeVisible();

      await page.goto("/pt/admin/site/aparencia/textos");
      await waitForStreamedPage(page);
      await expect(page).toHaveURL(/\/pt\/admin\/site\/aparencia\?tab=textos$/u, {
        timeout: 15_000,
      });
      await expect(
        page
          .getByRole("radiogroup", { name: TABS_GROUP })
          .getByRole("radio", { name: TAB_LABELS.textos, exact: true }),
      ).toHaveAttribute("aria-checked", "true");
      await expect(
        page.getByLabel("Texto personalizado de nav.catalog em Português"),
      ).toBeVisible();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) await pool.end();
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
