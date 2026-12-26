import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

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
      ptAudit.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);

    await page.getByRole("button", { name: "Sépia" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "sepia");

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "sepia");

    await page.getByRole("link", { name: /PT \/ IT — Alternar para Italiano/ }).click();
    await expect(page).toHaveURL(/\/it$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "it");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Italiano e Portoghese");

    const itAudit = await new AxeBuilder({ page }).analyze();
    expect(
      itAudit.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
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
