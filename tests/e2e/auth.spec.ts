import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Fluxos E2E de Identidade, Sessão HttpOnly, RBAC e LGPD (Fase 3)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.102.${(Date.now() % 200) + 10}`,
    },
  });

  test("cadastro → conta → bloqueio /admin → exportação LGPD → logout → login → exclusão LGPD sem erros", async ({
    page,
    context,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("status of 401")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const uniqueEmail = `e2e-${Date.now()}@juliapontes.test`;
    const password = "ItalianoPortugues2026!";

    // 1. Acessa /pt/cadastro e valida acessibilidade WCAG
    await page.goto("/pt/cadastro");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Criar sua conta");

    const registerAudit = await new AxeBuilder({ page }).analyze();
    expect(
      registerAudit.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);

    // 2. Cria conta pelo formulário real (valida feedback integrado ao tentar enviar sem aceitar termos)
    await page.getByLabel("Nome completo").fill("Helena Machado");
    await page.getByLabel("Endereço de e-mail").fill(uniqueEmail);
    await page.getByLabel("Criar senha").fill(password);
    await page.getByLabel("Data de nascimento").fill("1990-05-20");
    await page.getByRole("button", { name: "Criar conta" }).click();
    await expect(
      page.getByText(/marque a opção acima confirmando que concorda com os Termos de Uso/),
    ).toBeVisible();
    await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
    await expect(
      page.getByText(/marque a opção acima confirmando que concorda com os Termos de Uso/),
    ).toBeHidden();
    await page.getByRole("button", { name: "Criar conta" }).click();

    await expect(page).toHaveURL(/\/pt\/conta$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Seus dados e segurança");
    await expect(page.getByText("Helena Machado")).toBeVisible();

    // 3. Confirma flags HttpOnly e SameSite=Lax no cookie de sessão
    const cookies = await context.cookies();
    const sessionCookie = cookies.find(
      (c) => c.name === "jp_session" || c.name === "__Host-jp_session",
    );
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie?.httpOnly).toBe(true);
    expect(sessionCookie?.sameSite).toBe("Lax");

    // 4. Valida bloqueio RBAC ao tentar abrir /pt/admin como STUDENT
    await page.goto("/pt/admin");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Acesso restrito");

    // 5. Retorna à conta e testa acessibilidade + exportação LGPD
    await page.goto("/pt/conta");
    const accountAudit = await new AxeBuilder({ page }).analyze();
    expect(
      accountAudit.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Baixar meus dados" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("meus-dados-juliapontes.json");

    // 6. Encerra sessão e confirma proteção de /pt/conta
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await expect(page).toHaveURL(/\/pt\/entrar$/);

    await page.goto("/pt/conta");
    await expect(page).toHaveURL(/\/pt\/entrar$/);

    // 7. Valida mensagem inline de formato de e-mail rigoroso (WCAG 1.4.1), erro de senha e login válido
    const loginEmailInput = page.getByLabel("Endereço de e-mail");
    await loginEmailInput.fill("fasdf@asd");
    await loginEmailInput.blur();
    await expect(
      page.getByText("Informe um endereço de e-mail válido, como nome@exemplo.com."),
    ).toBeVisible();

    await loginEmailInput.fill(uniqueEmail);
    await expect(
      page.getByText("Informe um endereço de e-mail válido, como nome@exemplo.com."),
    ).toBeHidden();

    await page.getByLabel("Senha", { exact: true }).fill("SenhaErrada2026!");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.locator("main").getByRole("alert")).toContainText(
      "E-mail ou senha incorretos",
    );

    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/pt\/conta$/);

    // 8. Exclusão/anonimização LGPD com confirmação inline e reautenticação
    await page.getByRole("button", { name: "Encerrar e anonimizar conta" }).click();
    await page.getByLabel("Digite EXCLUIR para confirmar").fill("EXCLUIR");
    await page.getByLabel("Confirme sua senha atual").fill(password);
    await page.getByRole("button", { name: "Confirmar exclusão da conta" }).click();
    await expect(page).toHaveURL(/\/pt\/entrar$/);

    // 9. Verifica /it/entrar também sem violações WCAG
    await page.goto("/it/entrar");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Accedi al tuo account");
    const itLoginAudit = await new AxeBuilder({ page }).analyze();
    expect(
      itLoginAudit.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
