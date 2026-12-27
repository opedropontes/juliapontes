import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { cleanupE2eTestUser } from "./db-cleanup";

test.describe("Área do Aluno (EAD), PDF com Marca d'Água, Quiz, Tarefa, XSS e Certificado (Fase 6)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.100.${(Date.now() % 200) + 10}`,
    },
  });

  test("matricula em curso gravado, estuda aulas, baixa PDF personalizado, faz quiz, envia dúvida/tarefa e verifica certificado público", async ({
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

    // 1. Matrícula no curso gravado "Italiano Essencial (A1–A2)" via checkout sandbox
    await page.goto("/pt/cursos/italiano-essencial-a1-a2");
    await page.getByRole("link", { name: /Ir para o pagamento/ }).click();
    await page.getByRole("link", { name: "Criar conta gratuita" }).click();

    const uniqueEmail = `lms-e2e-${Date.now()}@juliapontes.test`;
    try {
      await page.getByLabel("Nome completo").fill("Clara Conti");
      await page.getByLabel("Endereço de e-mail").fill(uniqueEmail);
      await page.getByLabel("Criar senha").fill("EstudoItaliano2026!");
      await page.getByLabel("Data de nascimento").fill("1990-05-20");
      await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
      await page.getByRole("button", { name: "Criar conta" }).click();

      await expect(page).toHaveURL(/\/pt\/checkout\?produto=/);
      await page.getByLabel("CPF ou CNPJ").fill("529.982.247-25");
      await page.getByLabel("Telefone com DDD").fill("(11) 98888-7777");
      await page.getByRole("button", { name: /Gerar cobrança/ }).click();
      await page.getByRole("button", { name: "Simular pagamento confirmado" }).click();
      await expect(page.getByText("Pagamento confirmado!")).toBeVisible();

      // 2. Abre /pt/aluno e valida painel EAD + acessibilidade WCAG AA
      await page.goto("/pt/aluno");
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Minha Área do Aluno");
      await expect(
        page.getByRole("heading", { name: "Italiano Essencial (A1–A2)" }),
      ).toBeVisible();

      const dashboardAudit = await new AxeBuilder({ page }).analyze();
      expect(
        dashboardAudit.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
      ).toEqual([]);

      // 3. Entra na sala de aula do curso (Aula 1)
      await page.getByRole("link", { name: /Começar curso/ }).click();
      await expect(page).toHaveURL(/\/pt\/aluno\/cursos\/.+/);
      expect(await page.locator("iframe").count()).toBe(0);

      const classroomAudit = await new AxeBuilder({ page }).analyze();
      expect(
        classroomAudit.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
      ).toEqual([]);

      // 4. Valida download de apostila PDF com marca d'água dinâmica (headers de segurança + %PDF-)
      const downloadHref = await page
        .getByRole("link", { name: /Baixar apostila/ })
        .getAttribute("href");
      expect(downloadHref).toBeTruthy();
      const pdfRes = await page.request.get(downloadHref!);
      expect(pdfRes.status()).toBe(200);
      expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
      expect(pdfRes.headers()["content-disposition"]).toContain("attachment");
      expect(pdfRes.headers()["x-content-type-options"]).toBe("nosniff");
      expect((await pdfRes.body()).subarray(0, 5).toString("utf8")).toBe("%PDF-");

      // 5. Publica dúvida contendo tentativa de XSS, confirma neutralização e reset limpo do campo
      const xssMarker = `xss-${Date.now()}`;
      const xssPayload = `Dúvida ${xssMarker} <script>window.__xssFired=true</script> sobre consoantes duplas`;
      await page.getByLabel("Deixe sua dúvida ou comentário sobre esta aula").fill(xssPayload);
      await page.getByRole("button", { name: "Publicar dúvida" }).click();
      await expect(page.getByText("Dúvida publicada com sucesso!")).toBeVisible();
      await expect(
        page.getByText("Escreva sua dúvida com pelo menos 2 caracteres."),
      ).toBeHidden();
      await expect(page.locator("li p", { hasText: xssMarker })).toBeVisible();
      const xssFired = await page.evaluate(
        () => (window as unknown as Record<string, unknown>).__xssFired,
      );
      expect(xssFired).toBeUndefined();

      // Marca Aula 1 como concluída
      await page.getByRole("button", { name: "Marcar aula como concluída" }).click();
      await expect(page.getByText("1 de 3 aulas concluídas (33%)")).toBeVisible();

      // 6. Vai para Aula 2, responde Quiz interativo e conclui Aula 2
      await page.getByRole("link", { name: /Aula 2/ }).click();
      await page.getByRole("radio", { name: "Come sta, signor Rossi?" }).check();
      await page.getByPlaceholder("Digite sua resposta").fill("Arrivederci");
      await page.getByRole("button", { name: "Enviar respostas" }).click();
      await expect(page.getByText(/Sua nota: 100%/)).toBeVisible();
      await expect(page.getByText(/Aprovado/)).toBeVisible();

      await page.getByRole("button", { name: "Marcar aula como concluída" }).click();
      await expect(page.getByText("2 de 3 aulas concluídas (67%)")).toBeVisible();

      // 7. Vai para Aula 3, envia tarefa escrita e conclui 100% do curso → libera certificado!
      await page.getByRole("link", { name: /Aula 3/ }).click();
      await page
        .getByLabel("Sua resposta escrita")
        .fill("Ciao! Mi chiamo Clara, vivo a San Paolo e studio italiano con la professoressa Júlia.");
      await page.getByRole("button", { name: "Enviar tarefa para correção" }).click();
      await expect(page.getByText(/Tarefa enviada!/)).toBeVisible();

      await page.getByRole("button", { name: "Marcar aula como concluída" }).click();
      await expect(page.getByText("Parabéns! Você concluiu 100% das aulas.")).toBeVisible();

      // 8. Baixa PDF do certificado e abre página pública de verificação
      const certPdfHref = await page
        .getByRole("link", { name: "Baixar certificado (PDF)" })
        .getAttribute("href");
      expect(certPdfHref).toBeTruthy();
      const certPdfRes = await page.request.get(certPdfHref!);
      expect(certPdfRes.status()).toBe(200);
      expect(certPdfRes.headers()["content-type"]).toContain("application/pdf");
      expect((await certPdfRes.body()).subarray(0, 5).toString("utf8")).toBe("%PDF-");

      await page.getByRole("link", { name: "Página pública de verificação" }).click();
      await expect(page).toHaveURL(/\/pt\/certificados\/JP-\d{4}-[A-Z0-9]{6}$/);
      await expect(page.getByText("Certificado autêntico e válido")).toBeVisible();
      await expect(page.getByText("Clara Conti")).toBeVisible();
      await expect(
        page.getByRole("heading", { level: 1, name: "Italiano Essencial (A1–A2)" }),
      ).toBeVisible();

      const verifyAudit = await new AxeBuilder({ page }).analyze();
      expect(
        verifyAudit.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
      ).toEqual([]);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await cleanupE2eTestUser(uniqueEmail);
    }
  });
});
