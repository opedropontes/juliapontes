// Spec: docs/specs/estudio-v3-fase-g-area-gratuita.md
// FR-005 (Fase G3, #127): formulário de Formação com checkbox "Disponível na Área Gratuita" e
// "Válido até" (campo desabilitado com a flag desligada), persistência das flags, badge
// "Grátis até DD/MM" e "expirado" na listagem e remoção da rota legada da Área Gratuita.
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
 * Fecha os toasts do Estúdio pelo botão de fechar (UX-23): o auto-dismiss pausa em hover/foco
 * e a região fixa do canto inferior direito pode cobrir controles do card.
 */
async function closeAdminToasts(page: Page): Promise<void> {
  const toasts = page.locator(".jp-admin-toast-item");
  for (let remaining = await toasts.count(); remaining > 0; remaining -= 1) {
    await toasts
      .first()
      .getByRole("button")
      .click({ timeout: 3_000 })
      .catch(() => undefined);
  }
  await expect(toasts).toHaveCount(0);
}

/**
 * Cria uma conta pelo formulário público, promove a ADMIN e marca a sessão como 2FA
 * verificada diretamente no banco de teste (mesmo padrão dos demais specs do Estúdio).
 */
async function registerAdmin(page: Page, email: string, pool: Pool | null): Promise<void> {
  await page.goto("/pt/cadastro");
  await waitForStreamedPage(page);
  await page.getByLabel("Nome completo").fill("Júlia Admin Gratuita");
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

/** Data civil de hoje em `America/Sao_Paulo` (`YYYY-MM-DD`), mesma referência de `isFreeToday`. */
function saoPauloTodayIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Soma dias a uma chave civil `YYYY-MM-DD` (sem fuso) e devolve a chave resultante. */
function addDaysIso(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/** `YYYY-MM-DD` → `DD/MM` (formato do badge "Grátis até DD/MM"). */
function shortBr(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/**
 * Estúdio IA v3 — Fase G3 (`juliapontes#127`): Área Gratuita nos formulários e listagens.
 * 1) Nova Formação: "Válido até" nasce desabilitado, habilita ao marcar "Disponível na Área
 *    Gratuita", salva e a listagem mostra "Grátis até DD/MM"; o banco grava `is_free_area=true`
 *    + `free_area_until` (`YYYY-MM-DD`);
 * 2) Edição: desmarcar a flag desabilita "Válido até" e zera `free_area_until` no banco; o
 *    badge some do card;
 * 3) Item vencido (semeado via SQL) mostra "expirado" no badge;
 * 4) `/pt/admin/site/area-gratuita` não redireciona mais para Materiais (rota removida).
 */
test.describe("Área Gratuita — formulário e badge (Fase G3)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.116.${((Date.now() + 71) % 200) + 10}`,
    },
  });

  test("marca Formação como grátis com validade, badge na listagem, expirado e rota legada removida", async ({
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
    const adminEmail = `free-area-admin-e2e-${suffix}@juliapontes.test`;
    const slug = `formacao-gratis-e2e-${suffix}`;
    const title = `Formação Gratuita E2E ${suffix}`;
    const expiredSlug = `formacao-expirada-e2e-${suffix}`;
    const today = saoPauloTodayIso();
    const until = addDaysIso(today, 10);
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await registerAdmin(page, adminEmail, pool);
      if (!pool) throw new Error("DATABASE_URL é obrigatório no e2e da Área Gratuita");

      // 1. Nova formação: data nasce desabilitada; marcar a flag habilita.
      await page.goto("/pt/admin/ensino/formacoes");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Formações", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Nova formação" }).first().click();

      const checkbox = page.getByRole("checkbox", { name: "Disponível na Área Gratuita" });
      const untilInput = page.locator("#formation-free-area-until");
      await expect(checkbox).toBeVisible();
      await expect(checkbox).not.toBeChecked();
      await expect(untilInput).toBeDisabled();

      await checkbox.check();
      await expect(untilInput).toBeEnabled();
      await untilInput.fill(until);

      await page.locator("#formation-slug").fill(slug);
      await page.locator("#formation-pt-title").fill(title);
      await page.locator("#formation-pt-summary").fill("Formação de teste da Área Gratuita.");
      await page.getByRole("button", { name: "Salvar alterações" }).click();

      const card = page.locator(`section[aria-label="${title}"]`);
      await expect(card).toBeVisible();
      await expect(card.getByText(`Grátis até ${shortBr(until)}`)).toBeVisible();
      await closeAdminToasts(page);

      const saved = await pool.query<{ is_free_area: boolean; free_area_until: string | null }>(
        "SELECT is_free_area, free_area_until::text AS free_area_until FROM formations WHERE slug = $1",
        [slug],
      );
      expect(saved.rows[0]).toEqual({ is_free_area: true, free_area_until: until });

      // 2. Edição: desmarcar a flag desabilita a validade e zera free_area_until no banco.
      await card.getByRole("button", { name: "Editar", exact: true }).click();
      const dataPanel = page.getByRole("region", { name: "Dados", exact: true });
      await expect(dataPanel.locator("#formation-slug")).toHaveValue(slug);
      await expect(checkbox).toBeChecked();
      await expect(untilInput).toBeEnabled();
      await expect(untilInput).toHaveValue(until);

      await checkbox.uncheck();
      await expect(untilInput).toBeDisabled();
      await page.getByRole("button", { name: "Salvar alterações" }).click();
      await expect(page.locator("#formation-slug")).toHaveCount(0);
      await closeAdminToasts(page);

      const cleared = await pool.query<{ is_free_area: boolean; free_area_until: string | null }>(
        "SELECT is_free_area, free_area_until::text AS free_area_until FROM formations WHERE slug = $1",
        [slug],
      );
      expect(cleared.rows[0]).toEqual({ is_free_area: false, free_area_until: null });
      await expect(card.getByText(/Grátis/u)).toHaveCount(0);

      // 3. Item vencido (validade anterior a hoje em São Paulo) mostra badge "expirado".
      await pool.query(
        `INSERT INTO formations (id, slug, status, position, is_free_area, free_area_until)
         VALUES ($1, $2, 'DRAFT', 50, true, CURRENT_DATE - 3)`,
        [randomUUID(), expiredSlug],
      );
      await page.reload();
      await waitForStreamedPage(page);
      const expiredCard = page.locator(`section[aria-label="${expiredSlug}"]`);
      await expect(expiredCard).toBeVisible();
      await expect(expiredCard.getByText(/expirado/u)).toBeVisible();

      // Percurso do Estúdio sem erros de console/página (o 404 proposital abaixo é fora daqui).
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);

      // 4. Rota legada removida: não redireciona mais para /admin/ensino/materiais.
      await page.goto("/pt/admin/site/area-gratuita");
      await expect(page).not.toHaveURL(/\/admin\/ensino\/materiais/u);
      await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
    } finally {
      if (pool) {
        await pool.query("DELETE FROM formations WHERE slug = ANY($1::text[])", [[slug, expiredSlug]]);
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
