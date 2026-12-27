import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  THEME_AXE_SCAN_TARGETS,
  blockingAxeViolations,
  expectAxeCleanInThemes,
} from "./a11y-themes";

test.describe("Smoke E2E & Acessibilidade (Fase 2)", () => {
  test("renderiza /pt e alterna para /it sem erros de console ou violações críticas", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    const response = await page.goto("/pt");
    expect(response?.status()).toBe(200);
    expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response?.headers()["x-frame-options"]).toBe("DENY");

    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Italiano e Português");

    const ptAudit = await new AxeBuilder({ page }).analyze();
    expect(
      blockingAxeViolations(ptAudit.violations),
    ).toEqual([]);

    // Issue #43/#52: contraste AA nos 3 temas (Claro, Escuro e Sépia) — pela UI no desktop
    // e por `data-theme` no mobile (onde o controle de tema do cabeçalho fica oculto em < sm).
    const themeButtonLabels: Record<(typeof THEME_AXE_SCAN_TARGETS)[number], string> = {
      claro: "Claro",
      sepia: "Sépia",
      escuro: "Escuro",
    };
    const themeControlVisible = await page
      .getByRole("button", { name: themeButtonLabels.sepia })
      .isVisible();
    if (themeControlVisible) {
      for (const theme of THEME_AXE_SCAN_TARGETS) {
        await page.getByRole("button", { name: themeButtonLabels[theme] }).click();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await page.waitForTimeout(400);
        const themeAudit = await new AxeBuilder({ page }).analyze();
        expect(
          blockingAxeViolations(themeAudit.violations),
          `violações axe no tema ${theme}`,
        ).toEqual([]);
      }

      // Restaura Sépia para o reload persistido abaixo
      await page.getByRole("button", { name: "Sépia" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "sepia");

      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "sepia");
    } else {
      await expectAxeCleanInThemes(page);
    }

    await page.getByRole("link", { name: /PT \/ IT — Alternar para Italiano/ }).click();
    await expect(page).toHaveURL(/\/it$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "it");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Italiano e Portoghese");

    const itAudit = await new AxeBuilder({ page }).analyze();
    expect(
      blockingAxeViolations(itAudit.violations),
    ).toEqual([]);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("CSP usa nonce único por requisição, sem 'unsafe-inline' em scripts, inclusive em página legal antes estática", async ({
    request,
  }) => {
    /**
     * Extrai a diretiva `script-src` e o nonce do cabeçalho CSP de uma resposta.
     *
     * @param headers Mapa de cabeçalhos da resposta Playwright.
     * @returns Cabeçalho completo, diretiva `script-src` e nonce.
     * @throws Nunca lança.
     *
     * @example
     * readCsp({ "content-security-policy": "script-src 'self' 'nonce-abc'" }).nonce; // => "abc"
     */
    const readCsp = (headers: Record<string, string>) => {
      const header = headers["content-security-policy"] ?? "";
      const scriptSrc =
        header
          .split(";")
          .map((part) => part.trim())
          .find((part) => part.startsWith("script-src ")) ?? "";
      return { header, scriptSrc, nonce: /'nonce-([^']+)'/.exec(scriptSrc)?.[1] ?? "" };
    };

    const first = await request.get("/pt");
    expect(first.status()).toBe(200);
    const firstCsp = readCsp(first.headers());
    expect(firstCsp.scriptSrc).toContain("'strict-dynamic'");
    expect(firstCsp.scriptSrc).not.toContain("'unsafe-inline'");
    expect(firstCsp.scriptSrc).not.toContain("'unsafe-eval'");
    expect(firstCsp.nonce).toBeTruthy();

    const html = await first.text();
    expect(html).toContain(`nonce="${firstCsp.nonce}"`);
    expect(html).not.toContain("nonce=\"\"");

    const second = await request.get("/pt");
    const secondCsp = readCsp(second.headers());
    expect(secondCsp.nonce).toBeTruthy();
    expect(secondCsp.nonce).not.toBe(firstCsp.nonce);

    // Páginas legais não têm `force-dynamic` próprio: o layout lê headers() para
    // manter o render dinâmico e aplicar o nonce correto em todas as rotas.
    const legal = await request.get("/pt/cookies");
    expect(legal.status()).toBe(200);
    const legalCsp = readCsp(legal.headers());
    expect(legalCsp.nonce).toBeTruthy();
    expect(legalCsp.scriptSrc).not.toContain("'unsafe-inline'");
    expect(await legal.text()).toContain(`nonce="${legalCsp.nonce}"`);
  });

  test("expõe /api/health com Cache-Control no-store e formato canônico", async ({ request }) => {
    const res = await request.get("/api/health");
    expect([200, 503]).toContain(res.status());
    expect(res.headers()["cache-control"]).toContain("no-store");
    const body = (await res.json()) as {
      status: string;
      checks: { database: string; workerHeartbeat: string };
      timestamp: string;
    };
    expect(["ok", "degraded"]).toContain(body.status);
    expect(body.checks).toHaveProperty("database");
    expect(body.checks).toHaveProperty("workerHeartbeat");
    expect(typeof body.timestamp).toBe("string");
  });
});
