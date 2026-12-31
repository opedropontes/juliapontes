// Spec: docs/specs/0005-ux-06-ux-09-ux-20-copy-enums.md
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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

interface Messages {
  readonly adminStudio: {
    readonly enums: { readonly bookingStatus: Readonly<Record<string, string>> };
    readonly formations: { readonly subtitle: string };
    readonly modules: { readonly subtitle: string };
    readonly reports: { readonly subtitle: string };
    readonly comingSoon: { readonly title: string; readonly body: string };
    readonly navLiveClasses: string;
  };
}

const PT = JSON.parse(
  readFileSync(resolve(process.cwd(), "messages/pt.json"), "utf8"),
) as Messages;
const IT = JSON.parse(
  readFileSync(resolve(process.cwd(), "messages/it.json"), "utf8"),
) as Messages;

const BOOKING_STATUSES = [
  "HOLD",
  "CONFIRMED",
  "RESCHEDULED",
  "CANCELED_BY_STUDENT",
  "CANCELED_BY_TEACHER",
  "COMPLETED",
  "NO_SHOW",
] as const;

const RAW_ENUM_CODE = /[A-Z]+_[A-Z_]+/u;

/** Texto visível do `<body>` (normalizado por `innerText`). */
async function bodyText(page: Page): Promise<string> {
  return page.evaluate(() => document.body.innerText);
}

/** Conta quantas vezes `needle` ocorre em `haystack`. */
function occurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

/**
 * UX v3 · T-G (#149) — UX-06 (P1): a aba Reservas de Aulas 101 mostrava o código cru do
 * enum (`CANCELED_BY_STUDENT`, `RESCHEDULED`) na coluna Status. UX-09 (P2): o subtítulo da
 * página aparecia 2× em Formações, Módulos, Relatórios e Aulas ao Vivo. UX-20 (P2): o estado
 * "Em construção" de Aulas ao Vivo usava o glifo `✦` como ícone.
 */
test.describe("UX v3 · T-G — copy e enums do Estúdio (#149)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.117.${((Date.now() + 149) % 200) + 10}`,
    },
  });

  test("FR-001/FR-002/FR-003: status traduzidos, subtítulo 1× por página e ícone Lucide", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const uniqueEmail = `admin-copy-enums-${Date.now()}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      // 1. Admin com 2FA verificado (promoção + sessão direto no banco de teste)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Copy Enums Admin");
      await page.locator("#register-cpf").fill("529.982.247-25");
      await page.getByLabel("Endereço de e-mail").fill(uniqueEmail);
      await page.getByLabel("Criar senha").fill("SenhaForteAdmin2026!");
      await page.getByLabel("Data de nascimento").fill("1990-05-20");
      await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
      await page.getByRole("button", { name: "Criar conta" }).click();
      await expect(page).toHaveURL(/\/pt\/conta/u);

      if (!pool) throw new Error("DATABASE_URL ausente: a spec precisa do banco de teste");
      const uRes = await pool.query<{ id: string }>(
        "UPDATE users SET role = 'ADMIN' WHERE email = $1 RETURNING id",
        [uniqueEmail],
      );
      const adminId = uRes.rows[0]?.id;
      if (!adminId) throw new Error("usuário admin do e2e não encontrado");
      await pool.query("UPDATE sessions SET two_factor_verified_at = NOW() WHERE user_id = $1", [
        adminId,
      ]);

      // 2. Semeia uma reserva por status do enum (datas futuras → topo de listAdminBookings)
      for (const [index, status] of BOOKING_STATUSES.entries()) {
        const startsAt = new Date(Date.UTC(2027, 5, 1, 12 + index * 2, 0, 0));
        const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
        const id = randomUUID();
        await pool.query(
          `INSERT INTO private_lesson_bookings
             (id, student_user_id, discipline, starts_at, ends_at, slot_range, student_timezone,
              status, meeting_provider, idempotency_key)
           VALUES ($1, $2, 'ITALIAN', $3, $4, tstzrange($3::timestamptz, $4::timestamptz),
                   'America/Sao_Paulo', $5::booking_status, 'ZOOM', $6)`,
          [id, adminId, startsAt.toISOString(), endsAt.toISOString(), status, `e2e-copy-${id}`],
        );
      }

      // 3. FR-001 (pt) — Reservas mostra rótulos humanos e nenhum código cru
      await page.goto("/pt/admin/ensino/aulas-101");
      await waitForStreamedPage(page);
      const table = page.locator("main table");
      await expect(table).toBeVisible();
      const tableText = await table.innerText();
      expect(tableText).not.toMatch(RAW_ENUM_CODE);
      for (const status of BOOKING_STATUSES) {
        expect(tableText, `rótulo pt de ${status}`).toContain(
          PT.adminStudio.enums.bookingStatus[status]!,
        );
      }

      // Filtro de status lista todos os membros do enum com o rótulo traduzido
      const filterLabels = await page
        .locator('main select[aria-label="Status"] option')
        .allInnerTexts();
      expect(filterLabels).toHaveLength(BOOKING_STATUSES.length + 1);
      for (const status of BOOKING_STATUSES) {
        expect(filterLabels, `filtro pt de ${status}`).toContain(
          PT.adminStudio.enums.bookingStatus[status]!,
        );
      }

      // 4. FR-001 (it) — mesma tela em italiano
      await page.goto("/it/admin/ensino/aulas-101");
      await waitForStreamedPage(page);
      const tableIt = await page.locator("main table").innerText();
      expect(tableIt).not.toMatch(RAW_ENUM_CODE);
      for (const status of BOOKING_STATUSES) {
        expect(tableIt, `rótulo it de ${status}`).toContain(
          IT.adminStudio.enums.bookingStatus[status]!,
        );
      }

      // 5. FR-002 — o subtítulo ocorre exatamente 1× nas 4 rotas
      const subtitleRoutes: ReadonlyArray<readonly [string, string]> = [
        ["/pt/admin/ensino/formacoes", PT.adminStudio.formations.subtitle],
        ["/pt/admin/ensino/modulos", PT.adminStudio.modules.subtitle],
        ["/pt/admin/relatorios", PT.adminStudio.reports.subtitle],
      ];
      for (const [route, subtitle] of subtitleRoutes) {
        await page.goto(route);
        await waitForStreamedPage(page);
        const text = await bodyText(page);
        expect(occurrences(text, subtitle), `subtítulo em ${route}`).toBe(1);
      }

      // 6. FR-002/FR-003 — Aulas ao Vivo: título da área, estado só no card e ícone Lucide
      await page.goto("/pt/admin/ensino/aulas-ao-vivo");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        PT.adminStudio.navLiveClasses,
      );
      const liveText = await bodyText(page);
      expect(occurrences(liveText, PT.adminStudio.comingSoon.title), "título do estado").toBe(1);
      expect(occurrences(liveText, PT.adminStudio.comingSoon.body), "corpo do estado").toBe(1);
      expect(liveText).not.toContain("✦");
      const icon = page.locator("main svg.lucide-video[aria-hidden='true']");
      await expect(icon).toHaveCount(1);
      await expect(icon).toBeVisible();
    } finally {
      if (pool) await pool.end();
      await cleanupE2eTestUser(uniqueEmail);
    }
  });
});
