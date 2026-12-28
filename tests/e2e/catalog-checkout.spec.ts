import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { blockingAxeViolations } from "./a11y-themes";
import { cleanupE2eTestUser } from "./db-cleanup";

/** Títulos dos 6 produtos publicados no catálogo seedado (5 formatos comerciais). */
const CATALOG_PRODUCT_TITLES = [
  "Italiano Essencial (A1–A2)",
  "Caderno Editorial de Conjugação e Preposições",
  "Turma ao Vivo de Conversação Italiana (B1)",
  "Clube de Leitura e Estudos em Italiano (Assinatura Mensal)",
  "Pacote 4 Aulas Particulares 1-a-1 (Online)",
  "Português: Gramática, Leitura e Escrita Clara",
] as const;

test.describe("Catálogo (5 Formatos), Checkout SAQ-A, Cupom e Acessos (Fase 5)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.101.${(Date.now() % 200) + 10}`,
    },
  });

  test("percorre catálogo bilíngue, exige login no checkout, aplica ITALIA10, confirma Pix sandbox e libera créditos", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("status of 401")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Catálogo /pt/cursos exibe os 5 formatos comerciais sem violações WCAG AA
    await page.goto("/pt/cursos");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Cursos, materiais e aulas",
    );
    // Títulos pelo `<h2>` de cada card (`getByRole`, level 2): durante o streaming o
    // Next mantém a página resolvida em `<div hidden id="S:…">` antes da troca
    // (`$RC`/`$RV`), então há dois `<a href="/cursos/…">` com o mesmo texto no DOM e
    // `getByText` falha por strict mode violation (visto no CI do PR #62). `getByRole`
    // não casa elementos ocultos, então só resolve o heading visível.
    for (const title of CATALOG_PRODUCT_TITLES) {
      // `exact` mantém a asserção do título literal (sem aceitar superstring/caixa
      // diferente).
      await expect(
        page.getByRole("heading", { level: 2, name: title, exact: true }),
      ).toBeVisible();
    }

    const catalogAudit = await new AxeBuilder({ page }).analyze();
    expect(
      blockingAxeViolations(catalogAudit.violations),
    ).toEqual([]);

    // 2. Abre detalhe do Pacote 4 Aulas Particulares pela foto de capa clicável (redireciona para /entrar?next=...)
    await page
      .getByRole("link", { name: "Pacote 4 Aulas Particulares 1-a-1 (Online)" })
      .first()
      .click();
    await expect(page).toHaveURL(/\/pt\/cursos\/pacote-4-aulas-particulares-1a1$/);
    await page.getByRole("link", { name: /Ir para o pagamento/ }).click();
    await expect(page).toHaveURL(/\/pt\/entrar\?next=/);

    // 3. Cria conta preservando ?next= e retorna direto para /pt/checkout
    await page.getByRole("link", { name: "Criar conta gratuita" }).click();
    await expect(page).toHaveURL(/\/pt\/cadastro\?next=/);

    const uniqueEmail = `checkout-e2e-${Date.now()}@juliapontes.test`;
    try {
      await page.getByLabel("Nome completo").fill("Beatriz Rossi");
      await page.locator("#register-cpf").fill("529.982.247-25");
      await page.getByLabel("Endereço de e-mail").fill(uniqueEmail);
      await page.getByLabel("Criar senha").fill("CheckoutSeguro2026!");
      await page.getByLabel("Data de nascimento").fill("1990-05-20");
      await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
      await page.getByRole("button", { name: "Criar conta" }).click();

      await expect(page).toHaveURL(/\/pt\/checkout\?produto=/);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Finalizar inscrição");

      // 4. Valida acessibilidade do checkout SAQ-A (sem campos de PAN/CVV!)
      expect(await page.locator('input[autocomplete="cc-number"]').count()).toBe(0);
      const checkoutAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(checkoutAudit.violations),
      ).toEqual([]);

      // 5. Aplica cupom ITALIA10 (10% de R$ 560,00 => R$ 504,00)
      await page.getByLabel("Possui um cupom de desconto?").fill("italia10");
      await page.getByRole("button", { name: "Aplicar cupom" }).click();
      await expect(page.getByText("Cupom ITALIA10 aplicado com sucesso.")).toBeVisible();
      await expect(page.getByRole("button", { name: /504,00/ })).toBeVisible();

      // 6. Preenche CPF válido + telefone e gera cobrança Pix
      await page.getByLabel("CPF ou CNPJ").fill("529.982.247-25");
      await page.getByLabel("Telefone com DDD").fill("(11) 98888-7777");
      await page.getByRole("button", { name: /Gerar cobrança/ }).click();

      await expect(page.getByText("Cobrança gerada com sucesso")).toBeVisible();
      await expect(page.getByLabel("Código Pix (Copia e Cola)")).toBeVisible();

      // 7. Confirma via sandbox local e valida liberação em /pt/conta (entitlement + 4 créditos)
      await page.getByRole("button", { name: "Simular pagamento confirmado" }).click();
      await expect(page.getByText("Pagamento confirmado!")).toBeVisible();

      await page.getByRole("link", { name: /Ir para meus acessos/ }).click();
      await expect(page).toHaveURL(/\/pt\/conta$/);
      await expect(page.getByText("4 aula(s)")).toBeVisible();
      await expect(
        page.getByText("Pacote 4 Aulas Particulares 1-a-1 (Online)").first(),
      ).toBeVisible();

      // 8. Webhook sem token válido retorna 401 e sitemap inclui catálogo bilíngue
      const webhookRes = await request.post("/api/webhooks/asaas", {
        data: {
          id: "evt_e2e_invalid",
          event: "PAYMENT_CONFIRMED",
          payment: { id: "pay_e2e_fake" },
        },
      });
      expect(webhookRes.status()).toBe(401);

      const sitemapRes = await request.get("/sitemap.xml");
      const sitemapXml = await sitemapRes.text();
      expect(sitemapXml).toContain("/pt/cursos");
      expect(sitemapXml).toContain("/it/cursos");
      expect(sitemapXml).toContain("/pt/cursos/italiano-essencial-a1-a2");

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await cleanupE2eTestUser(uniqueEmail);
    }
  });
});
