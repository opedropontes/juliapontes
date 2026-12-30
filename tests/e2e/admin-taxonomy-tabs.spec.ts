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
  await page.getByLabel("Nome completo").fill("Júlia Admin Taxonomia");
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
 * Estúdio IA v3 — Fase E7 (`juliapontes#125`): Taxonomia em página única com abas.
 * Cobre: `/admin/configuracoes/taxonomia` com Disciplinas (padrão) | Categorias | Palavras-chave;
 * a troca de aba atualiza `?tab=` via router.replace e mostra só o painel da aba;
 * as subrotas antigas (`.../categorias`, `.../palavras-chave`, `.../disciplinas`) redirecionam
 * para `?tab=<slug>` já com a aba certa ativa; `?tab=` desconhecido cai em Disciplinas.
 */
test.describe("Taxonomia em abas (/admin/configuracoes/taxonomia)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.112.${((Date.now() + 71) % 200) + 10}`,
    },
  });

  test("troca as 3 abas via ?tab= e as subrotas antigas caem na aba certa", async ({ page }) => {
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
    const adminEmail = `taxonomy-tabs-admin-e2e-${suffix}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await registerAdmin(page, adminEmail, pool);

      // 1. Página única: Disciplinas é a aba padrão; as 3 abas aparecem no radiogroup.
      await page.goto("/pt/admin/configuracoes/taxonomia");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Taxonomia", level: 1 })).toBeVisible();

      const tabs = page.getByRole("radiogroup", { name: "Seções da taxonomia" });
      await expect(tabs).toBeVisible();
      await expect(tabs.getByRole("radio", { name: "Disciplinas", exact: true })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expect(
        tabs.getByRole("radio", { name: "Categorias", exact: true }),
      ).toHaveAttribute("aria-checked", "false");
      await expect(
        tabs.getByRole("radio", { name: "Palavras-chave", exact: true }),
      ).toHaveAttribute("aria-checked", "false");

      // Só o painel de Disciplinas está visível.
      await expect(page.getByRole("heading", { name: "Disciplinas", level: 2 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Categorias", level: 2 })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Palavras-chave", level: 2 })).toHaveCount(0);

      // 2. Categoria: troca a URL via router.replace e mostra só o painel de Categorias.
      await tabs.getByRole("radio", { name: "Categorias", exact: true }).click();
      await expect(page).toHaveURL(/\/pt\/admin\/configuracoes\/taxonomia\?tab=categorias$/u);
      await expect(tabs.getByRole("radio", { name: "Categorias", exact: true })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expect(page.getByRole("heading", { name: "Categorias", level: 2 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Disciplinas", level: 2 })).toHaveCount(0);

      // 3. Palavras-chave: idem.
      await tabs.getByRole("radio", { name: "Palavras-chave", exact: true }).click();
      await expect(page).toHaveURL(/\/pt\/admin\/configuracoes\/taxonomia\?tab=palavras-chave$/u);
      await expect(
        tabs.getByRole("radio", { name: "Palavras-chave", exact: true }),
      ).toHaveAttribute("aria-checked", "true");
      await expect(
        page.getByRole("heading", { name: "Palavras-chave", level: 2 }),
      ).toBeVisible();
      await expect(page.getByRole("heading", { name: "Categorias", level: 2 })).toHaveCount(0);

      // 4. Volta para Disciplinas.
      await tabs.getByRole("radio", { name: "Disciplinas", exact: true }).click();
      await expect(page).toHaveURL(/\/pt\/admin\/configuracoes\/taxonomia\?tab=disciplinas$/u);
      await expect(page.getByRole("heading", { name: "Disciplinas", level: 2 })).toBeVisible();

      // 5. ?tab= desconhecido cai em Disciplinas.
      await page.goto("/pt/admin/configuracoes/taxonomia?tab=desconhecida");
      await waitForStreamedPage(page);
      await expect(
        page
          .getByRole("radiogroup", { name: "Seções da taxonomia" })
          .getByRole("radio", { name: "Disciplinas", exact: true }),
      ).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("heading", { name: "Disciplinas", level: 2 })).toBeVisible();

      // 6. Subrotas antigas (B3): redirect server-side para ?tab=<slug> com a aba ativa.
      for (const [legacy, slug, heading, tabLabel] of [
        ["disciplinas", "disciplinas", "Disciplinas", "Disciplinas"],
        ["categorias", "categorias", "Categorias", "Categorias"],
        ["palavras-chave", "palavras-chave", "Palavras-chave", "Palavras-chave"],
      ] as const) {
        await page.goto(`/pt/admin/configuracoes/taxonomia/${legacy}`);
        await waitForStreamedPage(page);
        await expect(page).toHaveURL(
          new RegExp(`/pt/admin/configuracoes/taxonomia\\?tab=${slug}$`, "u"),
        );
        await expect(
          page
            .getByRole("radiogroup", { name: "Seções da taxonomia" })
            .getByRole("radio", { name: tabLabel, exact: true }),
        ).toHaveAttribute("aria-checked", "true");
        await expect(page.getByRole("heading", { name: heading, level: 2 })).toBeVisible();
      }

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) await pool.end();
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
