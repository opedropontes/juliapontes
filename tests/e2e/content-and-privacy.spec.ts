import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { blockingAxeViolations } from "./a11y-themes";
import { cleanupE2eContactMessage } from "./db-cleanup";

const TRACKER_OR_YOUTUBE_HOSTS = [
  "youtube.com",
  "youtube-nocookie.com",
  "ytimg.com",
  "googlevideo.com",
  "google-analytics.com",
  "googletagmanager.com",
  "doubleclick.net",
  "facebook.net",
];

function isBlockedThirdPartyUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return TRACKER_OR_YOUTUBE_HOSTS.some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

test.describe("Site Público, Blog, Área Gratuita e Privacidade ANPD/Garante (Fase 4)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.103.${(Date.now() % 200) + 10}`,
    },
  });

  test("bloqueia 100% cookies não essenciais e requisições ao YouTube/rastreadores antes do aceite e após recusa", async ({
    page,
    context,
  }) => {
    const externalRequests: string[] = [];
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("request", (req) => {
      if (isBlockedThirdPartyUrl(req.url())) {
        externalRequests.push(req.url());
      }
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Primeira visita na Home: banner simétrico aparece, ZERO cookies não essenciais e ZERO rastreadores
    await page.goto("/pt");
    await expect(page.getByRole("button", { name: "Aceitar todos" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Recusar não essenciais" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Gerenciar preferências" })).toBeVisible();

    const initialCookies = await context.cookies();
    expect(initialCookies.filter((c) => !["NEXT_LOCALE"].includes(c.name))).toEqual([]);
    expect(externalRequests).toEqual([]);

    // 2. Recusa não essenciais → banner desaparece e permanece oculto após reload
    await page.getByRole("button", { name: "Recusar não essenciais" }).click();
    await expect(page.getByRole("button", { name: "Recusar não essenciais" })).toBeHidden();

    const afterRejectCookies = await context.cookies();
    const consentCookie = afterRejectCookies.find((c) => c.name === "jp_consent");
    expect(consentCookie).toBeDefined();
    expect(decodeURIComponent(consentCookie!.value)).toContain('"externalMedia":false');

    await page.reload();
    await expect(page.getByRole("button", { name: "Recusar não essenciais" })).toBeHidden();

    // 3. Visita Área Gratuita com vídeo YouTube: fachada Click-to-Load ativa, ZERO iframe e ZERO requisição externa
    await page.goto("/pt/gratis");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Área Gratuita");
    expect(await page.locator("iframe").count()).toBe(0);
    expect(externalRequests).toEqual([]);

    const allowAlwaysBtn = page.getByRole("button", { name: "Permitir vídeos sempre" }).first();
    await expect(allowAlwaysBtn).toHaveCSS("color", "rgb(252, 251, 247)");

    const gratisAudit = await new AxeBuilder({ page }).analyze();
    expect(
      blockingAxeViolations(gratisAudit.violations),
    ).toEqual([]);

    // 4. Reabre preferências pelo rodapé (<dialog> nativo) e valida controles
    await page.getByRole("button", { name: "Preferências de Cookies" }).click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Fechar" }).click();
    await expect(dialog).toBeHidden();

    // 5. Mesmo após aceitar vídeos sempre, o player mantém fachada local até clique explícito (Opção B)
    await page.getByRole("button", { name: "Permitir vídeos sempre" }).first().click();
    await expect(
      page.locator('iframe[src*="https://www.youtube-nocookie.com/embed/"]'),
    ).toBeVisible();
    // O clique abre o player na hora (`setLoadedOnce`) e persiste a escolha em
    // segundo plano (`POST /api/privacy/consent`). Sem esperar o cookie `jp_consent`
    // refletir `externalMedia:true`, o reload cancela o POST em voo e a fachada volta
    // para "Carregar este vídeo" (falha intermitente sob carga paralela).
    await expect
      .poll(
        async () => {
          const consent = (await context.cookies()).find((c) => c.name === "jp_consent");
          return consent ? decodeURIComponent(consent.value) : "";
        },
        { timeout: 10_000 },
      )
      .toContain('"externalMedia":true');

    await page.reload();
    expect(await page.locator("iframe").count()).toBe(0);
    await expect(page.getByRole("button", { name: "Assistir vídeo" }).first()).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("valida Blog bilíngue com fallback + notas marginais, download público/bloqueado, Contato e Sitemap", async ({
    page,
    request,
  }) => {
    // 1. Capa de artigo no /pt/blog é clicável e abre o conteúdo completo
    await page.goto("/pt/blog");
    await page.locator("article a:has(img)").first().click();
    await expect(page).toHaveURL(/\/pt\/blog\/.+/);

    // 2. Artigo publicado apenas em PT acessado em /it exibe aviso de fallback e nota marginal
    await page.goto("/it/blog/o-ritmo-da-leitura-no-aprendizado-de-linguas");
    // O streaming do Next mantém o fallback + conteúdo em `<div hidden>` por instantes;
    // aguarda o DOM estabilizar (1 <main>) antes de consultar textos (evita duplicata transitória).
    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.getByText("Contenuto mostrato nella lingua originale")).toBeVisible();
    await expect(page.getByText("Método USP")).toBeVisible();

    const articleAudit = await new AxeBuilder({ page }).analyze();
    expect(
      blockingAxeViolations(articleAudit.violations),
    ).toEqual([]);

    // 2. Área Gratuita: download PUBLIC funciona (PDF) e FREE_ACCOUNT bloqueia sem sessão (401)
    const publicPdfRes = await request.get(
      "/api/free-resources/01950200-0000-7000-8000-000000000002/download?locale=pt",
    );
    expect(publicPdfRes.status()).toBe(200);
    expect(publicPdfRes.headers()["content-type"]).toContain("application/pdf");

    const gatedRes = await request.get(
      "/api/free-resources/01950200-0000-7000-8000-000000000003/download?locale=pt",
    );
    expect(gatedRes.status()).toBe(401);

    // 3. Página Sobre e Contato sem violações WCAG + envio real do formulário de contato
    await page.goto("/pt/sobre");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const aboutAudit = await new AxeBuilder({ page }).analyze();
    expect(
      blockingAxeViolations(aboutAudit.violations),
    ).toEqual([]);

    await page.goto("/pt/contato");
    await page.getByLabel("Seu nome").fill("Visitante E2E");
    await page.locator("#contact-email").fill("visitante-e2e@juliapontes.test");
    await page.getByLabel("Assunto").fill("Aula experimental");
    await page
      .getByLabel("Mensagem")
      .fill("Gostaria de saber mais sobre aulas particulares online de italiano.");
    await page.getByRole("button", { name: "Enviar mensagem" }).click();
    await expect(page.getByText("Mensagem enviada com sucesso")).toBeVisible();
    await cleanupE2eContactMessage("visitante-e2e@juliapontes.test");

    // 4. Sitemap multilíngue e robots.txt
    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const sitemapBody = await sitemapRes.text();
    expect(sitemapBody).toContain("/pt/blog");
    expect(sitemapBody).toContain("/it/blog");
    expect(sitemapBody).toContain("como-dominar-o-congiuntivo-na-conversa");

    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    expect(await robotsRes.text()).toContain("sitemap.xml");
  });
});
