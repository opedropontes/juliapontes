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

function parseDateKey(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

function formatDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDaysKey(key: string, delta: number): string {
  const date = parseDateKey(key);
  date.setUTCDate(date.getUTCDate() + delta);
  return formatDateKey(date);
}

/** Segunda-feira (UTC, mesma convenção civil da Agenda) da semana que contém `key`. */
function mondayOf(key: string): string {
  const weekday = parseDateKey(key).getUTCDay(); // 0 = domingo … 6 = sábado
  return addDaysKey(key, -((weekday + 6) % 7));
}

/** Soma meses à chave, ajustando o dia ao último dia do mês de destino (31/01 + 1 → 28/02). */
function addMonthsKey(key: string, delta: number): string {
  const [yearStr, monthStr, dayStr] = key.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const totalMonths = year * 12 + (month - 1) + delta;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  return `${String(targetYear).padStart(4, "0")}-${String(targetMonth).padStart(2, "0")}-${String(
    Math.min(day, lastDay),
  ).padStart(2, "0")}`;
}

function daysInMonthOf(key: string): number {
  const [yearStr, monthStr] = key.split("-");
  return new Date(Date.UTC(Number(yearStr), Number(monthStr), 0)).getUTCDate();
}

/**
 * Estúdio IA v3 — Fase D4 (issue #124): página `/admin/agenda` (semana/mês).
 * Cobre: renderização da visão Semana (7 colunas), toggle Semana ↔ Mês mudando `data-view`
 * e `?view=`, navegação ‹ › / Hoje atualizando `?date=` e a grade (mês e semana).
 */
test.describe("Agenda do Estúdio — semana/mês (/admin/agenda)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.109.${((Date.now() + 37) % 200) + 10}`,
    },
  });

  test("abre na semana, alterna Semana ↔ Mês (data-view) e navega com ‹ Hoje › atualizando a URL", async ({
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

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const adminEmail = `agenda-admin-e2e-${suffix}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      // 1. Admin com 2FA verificado (promoção + sessão direto no banco de teste)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Júlia Admin Agenda");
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
      }

      // 2. /pt/admin/agenda abre na visão Semana (7 colunas, data-view="week")
      await page.goto("/pt/admin/agenda");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Agenda", exact: true })).toBeVisible();

      const container = page.locator("main [data-view]");
      const dayCells = page.locator("main [data-day]");
      await expect(container).toHaveAttribute("data-view", "week");
      await expect(dayCells).toHaveCount(7);

      const weekToggle = page.getByRole("radio", { name: "Semana", exact: true });
      const monthToggle = page.getByRole("radio", { name: "Mês", exact: true });
      await expect(weekToggle).toHaveAttribute("aria-checked", "true");
      await expect(monthToggle).toHaveAttribute("aria-checked", "false");

      // 3. Toggle Semana → Mês: URL ganha ?view=month, data-view muda e a grade vira o mês
      await monthToggle.click();
      await page.waitForURL((url) => url.searchParams.get("view") === "month");
      const monthUrl = new URL(page.url());
      const todayKey = monthUrl.searchParams.get("date") ?? "";
      expect(todayKey).toMatch(/^\d{4}-\d{2}-\d{2}$/u);

      await expect(container).toHaveAttribute("data-view", "month");
      await expect(monthToggle).toHaveAttribute("aria-checked", "true");
      await expect(dayCells).toHaveCount(daysInMonthOf(todayKey));
      expect(monthUrl.pathname).toBe("/pt/admin/agenda");

      // 4. Volta para Semana: data-view="week", 7 colunas começando na segunda-feira da âncora
      await weekToggle.click();
      await page.waitForURL(
        (url) => url.searchParams.get("view") === "week" && url.searchParams.get("date") === todayKey,
      );
      await expect(container).toHaveAttribute("data-view", "week");
      await expect(dayCells).toHaveCount(7);
      await expect(dayCells.first()).toHaveAttribute("data-day", mondayOf(todayKey));

      // 5. ‹ › navegam a semana (±7 dias) e "Hoje" volta para a âncora de hoje
      const nextWeekKey = addDaysKey(todayKey, 7);
      await page.getByRole("button", { name: "Próximo período" }).click();
      await page.waitForURL((url) => url.searchParams.get("date") === nextWeekKey);
      await expect(dayCells.first()).toHaveAttribute("data-day", mondayOf(nextWeekKey));
      expect(new URL(page.url()).searchParams.get("view")).toBe("week");

      await page.getByRole("button", { name: "Período anterior" }).click();
      await page.waitForURL((url) => url.searchParams.get("date") === todayKey);
      await expect(dayCells.first()).toHaveAttribute("data-day", mondayOf(todayKey));

      const prevWeekKey = addDaysKey(todayKey, -7);
      await page.getByRole("button", { name: "Período anterior" }).click();
      await page.waitForURL((url) => url.searchParams.get("date") === prevWeekKey);
      await expect(dayCells.first()).toHaveAttribute("data-day", mondayOf(prevWeekKey));

      await page.getByRole("button", { name: "Hoje", exact: true }).click();
      await page.waitForURL((url) => url.searchParams.get("date") === todayKey);
      await expect(dayCells.first()).toHaveAttribute("data-day", mondayOf(todayKey));

      // 6. No mês, › avança um mês (mesmo dia, com clamp) e "Hoje" volta
      await monthToggle.click();
      await page.waitForURL(
        (url) => url.searchParams.get("view") === "month" && url.searchParams.get("date") === todayKey,
      );
      await expect(container).toHaveAttribute("data-view", "month");

      const nextMonthKey = addMonthsKey(todayKey, 1);
      await page.getByRole("button", { name: "Próximo período" }).click();
      await page.waitForURL((url) => url.searchParams.get("date") === nextMonthKey);
      await expect(container).toHaveAttribute("data-view", "month");
      await expect(dayCells).toHaveCount(daysInMonthOf(nextMonthKey));

      await page.getByRole("button", { name: "Hoje", exact: true }).click();
      await page.waitForURL((url) => url.searchParams.get("date") === todayKey);
      await expect(dayCells).toHaveCount(daysInMonthOf(todayKey));

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) await pool.end();
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
