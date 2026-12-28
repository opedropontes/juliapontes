import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { blockingAxeViolations } from "./a11y-themes";
import { cleanupE2eTestUser } from "./db-cleanup";

test.describe("Agenda 1-a-1, Créditos, Reagendamento e Cancelamento (Fase 8)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.100.${((Date.now() + 131) % 200) + 10}`,
    },
  });

  test("compra pacote de 4 aulas, agenda 1-a-1, reagenda e cancela recuperando o crédito", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("status of 401")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const uniqueEmail = `booking-e2e-${Date.now()}@juliapontes.test`;
    try {
      // 1. Adquire pacote de 4 aulas particulares 1-a-1 via checkout sandbox
      await page.goto("/pt/cursos/pacote-4-aulas-particulares-1a1");
      await page.getByRole("link", { name: /Ir para o pagamento/ }).click();
      await page.getByRole("link", { name: "Criar conta gratuita" }).click();

      await page.getByLabel("Nome completo").fill("Sofia Moretti");
      await page.locator("#register-cpf").fill("529.982.247-25");
      await page.getByLabel("Endereço de e-mail").fill(uniqueEmail);
      await page.getByLabel("Criar senha").fill("EstudoItaliano2026!");
      await page.getByLabel("Data de nascimento").fill("1990-05-20");
      await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
      await page.getByRole("button", { name: "Criar conta" }).click();

      await expect(page).toHaveURL(/\/pt\/checkout\?produto=/);
      await page.getByLabel("CPF ou CNPJ").fill("529.982.247-25");
      await page.getByLabel("Telefone com DDD").fill("(11) 96666-5555");
      await page.getByRole("button", { name: /Gerar cobrança/ }).click();
      await page.getByRole("button", { name: "Simular pagamento confirmado" }).click();
      await expect(page.getByText("Pagamento confirmado!")).toBeVisible();

      // 2. Abre /pt/aluno e segue para /pt/aluno/agenda
      await page.goto("/pt/aluno");
      await page.getByRole("link", { name: /Agendar aula 1-a-1/ }).click();
      await expect(page).toHaveURL(/\/pt\/aluno\/agenda/);
      await expect(page.getByTestId("booking-credits-badge")).toContainText("4 aulas");

      // Seleciona o último slot disponível (garantindo > 24h de antecedência para reagendar/cancelar)
      const slotButtons = page.locator("main button[aria-pressed]");
      await expect(slotButtons.first()).toBeVisible();
      const count = await slotButtons.count();
      expect(count).toBeGreaterThanOrEqual(2);

      const bookingAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(bookingAudit.violations),
      ).toEqual([]);

      await slotButtons.nth(count - 1).click();
      await expect(slotButtons.nth(count - 1)).toHaveAttribute("aria-pressed", "true");
      await page.getByLabel(/Objetivo ou tema da aula/).fill("Conversação para viagem à Toscana");
      await page.getByRole("button", { name: "Confirmar aula (1 crédito)" }).click();

      await expect(page.getByText(/Aula confirmada!/)).toBeVisible();
      await expect(page.getByTestId("booking-credits-badge")).toContainText("3 aulas");
      await expect(page.getByRole("link", { name: "Abrir sala da aula" })).toBeVisible();

      // 3. Reagenda usando modal <dialog> nativo (sem cobrar crédito extra)
      await page.getByRole("button", { name: "Reagendar" }).first().click();
      const rescheduleDialog = page.locator("dialog[open]");
      await expect(rescheduleDialog).toBeVisible();
      const newSlotChoice = rescheduleDialog.locator('button[type="button"]').filter({
        hasText: /–/,
      });
      await expect(newSlotChoice.first()).toBeVisible();
      await newSlotChoice.last().click();
      await rescheduleDialog.getByRole("button", { name: "Confirmar novo horário" }).click();

      await expect(page.getByText(/Aula reagendada com sucesso!/)).toBeVisible();
      await expect(page.getByTestId("booking-credits-badge")).toContainText("3 aulas");

      // 4. Cancela usando modal <dialog> nativo e confirma devolução do crédito (volta para 4 aulas)
      await page.getByRole("button", { name: "Cancelar aula" }).first().click();
      const cancelDialog = page.locator("dialog[open]");
      await expect(cancelDialog).toBeVisible();
      await cancelDialog.getByRole("button", { name: "Sim, cancelar e devolver crédito" }).click();

      await expect(page.getByText(/Aula cancelada e 1 crédito devolvido/)).toBeVisible();
      await expect(page.getByTestId("booking-credits-badge")).toContainText("4 aulas");

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await cleanupE2eTestUser(uniqueEmail);
    }
  });
});
