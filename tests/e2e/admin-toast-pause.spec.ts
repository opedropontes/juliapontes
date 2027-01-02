// Spec: docs/specs/0016-ux-23-toast-pausa-hover-foco.md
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
 * FR-004 — Issue #150 · UX v3 T-H7 — UX-23: o auto-dismiss do toast do Estúdio (5 s) pausa
 * enquanto o ponteiro ou o foco estão sobre o card e retoma do saldo ao sair; com
 * `prefers-reduced-motion: reduce` o toast não se auto-dispensa (só fecha pelo botão).
 */
test.describe("Toasts do Estúdio — pausa em hover/foco e reduced motion (UX-23)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.121.${((Date.now() + 67) % 200) + 10}`,
    },
  });

  test("foco e hover pausam o auto-dismiss; ao sair retoma; reduced motion mantém até fechar", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("status of 401")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const adminEmail = `toast-pause-admin-e2e-${suffix}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      // 1. Admin com 2FA verificado (promoção + sessão direto no banco de teste)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Admin Toast Pausa Teste");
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

      // 2. /admin/whatsapp-contato: editar o e-mail de contato e "Descartar" dispara o toast info
      //    "Alterações descartadas." (sem escrita no servidor).
      await page.goto("/pt/admin/whatsapp-contato");
      await waitForStreamedPage(page);
      await expect(
        page.getByRole("heading", { name: "WhatsApp e Contato", exact: true }),
      ).toBeVisible();
      const emailField = page.locator("#cfg-contact-email");
      await expect(emailField).toBeVisible();

      const triggerDiscardToast = async (nextEmail: string): Promise<void> => {
        await emailField.fill(nextEmail);
        await page.getByRole("button", { name: "Descartar", exact: true }).click();
      };

      await triggerDiscardToast(`toast-e2e-${suffix}@juliapontes.test`);
      const toastItem = page
        .locator(".jp-admin-toast-region")
        .locator(".jp-admin-toast-item")
        .filter({ hasText: "Alterações descartadas." });
      await expect(toastItem).toBeVisible();
      // Ponteiro longe do card (canto superior esquerdo) para o timer começar a contar.
      await page.mouse.move(4, 4);

      // 3. Foco no botão de fechar (ponteiro fora do card): o toast permanece além dos 5 s.
      await toastItem.getByRole("button").focus();
      await page.waitForTimeout(6000);
      await expect(toastItem).toBeVisible();

      // 4. Sai o foco (sem mexer no mouse) e o ponteiro entra no card: hover também pausa.
      await page.evaluate(() => {
        const active = document.activeElement;
        if (active instanceof HTMLElement) active.blur();
      });
      await toastItem.hover();
      await page.waitForTimeout(6000);
      await expect(toastItem).toBeVisible();

      // 5. Ponteiro sai do card: retoma do saldo restante e o toast é dispensado em ≤ 5 s.
      await page.mouse.move(4, 4);
      await expect(toastItem).toHaveCount(0, { timeout: 9000 });

      // 6. reduced motion: o toast não se auto-dispensa (6 s sem hover/foco) e só fecha pelo botão.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await triggerDiscardToast(`toast-reduced-${suffix}@juliapontes.test`);
      const reducedToast = page
        .locator(".jp-admin-toast-item")
        .filter({ hasText: "Alterações descartadas." });
      await expect(reducedToast).toBeVisible();
      await page.waitForTimeout(6000);
      await expect(reducedToast).toBeVisible();
      await reducedToast.getByRole("button").click();
      await expect(page.locator(".jp-admin-toast-item")).toHaveCount(0);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.end();
      }
      await cleanupE2eTestUser(adminEmail);
    }
  });
});
