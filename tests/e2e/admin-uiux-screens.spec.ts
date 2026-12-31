import AxeBuilder from "@axe-core/playwright";
import { test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import { cleanupE2eTestUser } from "./db-cleanup";

/**
 * Auditoria UI/UX do Estúdio Administrativo (v3) — T1.2.
 *
 * Spec opt-in: só roda com `UIUX_SHOTS=1`.
 *   UIUX_SHOTS=1 npx playwright test tests/e2e/admin-uiux-screens.spec.ts --project=chromium
 *
 * Gera, em `docs/design/audit-shots/` (gitignored):
 *  - `<slug>-1600.png` e `<slug>-1280.png` (página inteira, largura 1600/1280);
 *  - `axe.json` — violações axe (moderate+) por rota × tema (claro/escuro/sepia);
 *  - `metrics.json` — medidas de layout (largura do <main>, rail, overflow, alvos < 24px…).
 */

const SHOTS_DIR = resolve(process.cwd(), "docs/design/audit-shots");

const ROUTES: readonly string[] = [
  "/admin",
  "/admin/agenda",
  "/admin/mensagens",
  "/admin/relatorios",
  "/admin/ensino/formacoes",
  "/admin/ensino/cursos",
  "/admin/ensino/modulos",
  "/admin/ensino/aulas",
  "/admin/ensino/materiais",
  "/admin/ensino/quizzes",
  "/admin/ensino/perguntas",
  "/admin/ensino/aulas-101",
  "/admin/ensino/aulas-ao-vivo",
  "/admin/ensino/correcoes",
  "/admin/ensino/comentarios",
  "/admin/site/artigos",
  "/admin/site/paginas",
  "/admin/site/midia",
  "/admin/site/newsletter",
  "/admin/site/aparencia",
  "/admin/comercial/clientes",
  "/admin/comercial/produtos",
  "/admin/comercial/condicoes",
  "/admin/comercial/pedidos",
  "/admin/comercial/assinaturas",
  "/admin/comercial/leads",
  "/admin/comercial/cupons",
  "/admin/comercial/campanhas",
  "/admin/usuarios",
  "/admin/integracoes",
  "/admin/whatsapp-contato",
  "/admin/registro-atividades",
  "/admin/configuracoes/taxonomia",
  "/admin/gerais",
];

const THEMES = ["claro", "escuro", "sepia"] as const;

function slugOf(route: string): string {
  const trimmed = route.replace(/^\/admin\/?/, "");
  return trimmed === "" ? "admin" : trimmed.replace(/\//g, "-");
}

async function waitForStreamedPage(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document.querySelectorAll('div[hidden][id^="S:"]').length === 0 &&
      document.querySelectorAll("main").length === 1,
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(600);
}

interface LayoutMetrics {
  readonly route: string;
  readonly viewport: number;
  readonly mainWidth: number;
  readonly mainLeft: number;
  readonly asideWidth: number;
  readonly docScrollWidth: number;
  readonly hasPageOverflowX: boolean;
  readonly smallTargets: readonly { label: string; w: number; h: number }[];
  readonly minFontPx: number;
  readonly fontSizes: readonly number[];
  readonly tableRows: readonly number[];
  readonly tableCount: number;
  readonly stickyHeader: boolean;
  readonly h1Count: number;
  /** Landmarks `complementary` do banner de cookies (0 esperado nas 34 rotas — UX-13, issue #150). */
  readonly cookieBannerLandmarks: number;
  /** Títulos `h2`/`h3` com fonte < 14px (vazio esperado nas 34 rotas — UX-15, issue #150). */
  readonly metaHeadings: readonly { tag: string; text: string; fontSize: number }[];
}

async function collectMetrics(page: Page, route: string, viewport: number): Promise<LayoutMetrics> {
  return page.evaluate(
    ({ routeName, vw }) => {
      const main = document.querySelector("main") as HTMLElement | null;
      const aside = document.querySelector("aside") as HTMLElement | null;
      const mainBox = main?.getBoundingClientRect();
      const asideBox = aside?.getBoundingClientRect();

      const clickable = Array.from(
        document.querySelectorAll<HTMLElement>(
          'main a[href], main button, main [role="button"], main input, main select, main textarea',
        ),
      );
      const smallTargets = clickable
        .map((el) => {
          const r = el.getBoundingClientRect();
          const label =
            (el.getAttribute("aria-label") ?? el.textContent ?? el.getAttribute("name") ?? "")
              .trim()
              .slice(0, 48) || el.tagName.toLowerCase();
          return { label, w: Math.round(r.width), h: Math.round(r.height) };
        })
        .filter((t) => t.w > 0 && t.h > 0 && (t.w < 24 || t.h < 24));

      const fontSizes = new Set<number>();
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("main *")).slice(0, 4000)) {
        const cs = getComputedStyle(el);
        if (el.childElementCount === 0 && (el.textContent ?? "").trim() !== "") {
          fontSizes.add(Math.round(Number.parseFloat(cs.fontSize) * 10) / 10);
        }
      }
      const sizes = Array.from(fontSizes).sort((a, b) => a - b);

      const tables = Array.from(document.querySelectorAll("main table"));
      const rows = Array.from(document.querySelectorAll("main table tbody tr")).slice(0, 8);
      const tableRows = rows.map((r) => Math.round(r.getBoundingClientRect().height));
      const stickyHeader = Array.from(document.querySelectorAll("main table thead th")).some(
        (th) => getComputedStyle(th).position === "sticky",
      );

      // UX-13 (issue #150): o banner de cookies é `<aside aria-label="…cookie…">` (complementary).
      // Spec: docs/specs/0011-ux-13-banner-cookies-admin.md — FR-003
      const cookieBannerLandmarks = Array.from(
        document.querySelectorAll<HTMLElement>("aside[aria-label]"),
      ).filter((el) => /cookie/i.test(el.getAttribute("aria-label") ?? "")).length;

      // UX-15 (issue #150): títulos de seção (h2/h3) não podem estar em text-meta 12px.
      // Spec: docs/specs/0012-ux-15-hierarquia-titulos.md — FR-006
      const metaHeadings = Array.from(document.querySelectorAll<HTMLElement>("main h2, main h3"))
        .map((el) => ({
          tag: el.tagName.toLowerCase(),
          text: (el.textContent ?? "").trim().slice(0, 60),
          fontSize: Math.round(Number.parseFloat(getComputedStyle(el).fontSize) * 10) / 10,
        }))
        .filter((heading) => heading.text !== "" && heading.fontSize < 14);

      return {
        route: routeName,
        viewport: vw,
        mainWidth: mainBox ? Math.round(mainBox.width) : 0,
        mainLeft: mainBox ? Math.round(mainBox.left) : 0,
        asideWidth: asideBox ? Math.round(asideBox.width) : 0,
        docScrollWidth: document.documentElement.scrollWidth,
        hasPageOverflowX: document.documentElement.scrollWidth > window.innerWidth,
        smallTargets: smallTargets.slice(0, 40),
        minFontPx: sizes[0] ?? 0,
        fontSizes: sizes,
        tableRows,
        tableCount: tables.length,
        stickyHeader,
        h1Count: document.querySelectorAll("h1").length,
        cookieBannerLandmarks,
        metaHeadings,
      };
    },
    { routeName: route, vw: viewport },
  );
}

test.describe("Auditoria UI/UX — screenshots e evidências do Estúdio Administrativo", () => {
  test.skip(!process.env.UIUX_SHOTS, "UIUX_SHOTS=1 para gerar");

  test("captura as 34 rotas em 1600 e 1280 + axe nos 3 temas + métricas de layout", async ({
    page,
  }) => {
    test.setTimeout(1500_000);
    mkdirSync(SHOTS_DIR, { recursive: true });

    const uniqueEmail = `admin-uiux-${Date.now()}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;
    const axeResults: unknown[] = [];
    const metricsResults: LayoutMetrics[] = [];
    const failures: { route: string; viewport: number; message: string }[] = [];

    try {
      await page.setViewportSize({ width: 1600, height: 900 });
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Auditoria UIUX");
      await page.locator("#register-cpf").fill("529.982.247-25");
      await page.getByLabel("Endereço de e-mail").fill(uniqueEmail);
      await page.getByLabel("Criar senha").fill("SenhaForteAdmin2026!");
      await page.getByLabel("Data de nascimento").fill("1990-05-20");
      await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
      await page.getByRole("button", { name: "Criar conta" }).click();
      await page.waitForURL(/\/pt\/conta/u);

      if (!pool) throw new Error("DATABASE_URL ausente: a spec precisa do banco de teste");
      const uRes = await pool.query<{ id: string }>(
        "UPDATE users SET role = 'ADMIN' WHERE email = $1 RETURNING id",
        [uniqueEmail],
      );
      const userId = uRes.rows[0]?.id;
      if (userId) {
        await pool.query("UPDATE sessions SET two_factor_verified_at = NOW() WHERE user_id = $1", [
          userId,
        ]);
      }

      for (const route of ROUTES) {
        const slug = slugOf(route);
        const url = `/pt${route}`;

        for (const [width, height] of [
          [1600, 900],
          [1280, 800],
        ] as const) {
          try {
            await page.setViewportSize({ width, height });
            await page.goto(url, { waitUntil: "domcontentloaded" });
            await waitForStreamedPage(page);
            await page.screenshot({
              path: resolve(SHOTS_DIR, `${slug}-${width}.png`),
              fullPage: true,
            });
            metricsResults.push(await collectMetrics(page, route, width));
          } catch (error) {
            failures.push({ route, viewport: width, message: String(error).slice(0, 400) });
          }
        }

        // axe nos 3 temas (viewport 1600, rota recém-carregada)
        try {
          await page.setViewportSize({ width: 1600, height: 900 });
          await page.goto(url, { waitUntil: "domcontentloaded" });
          await waitForStreamedPage(page);
          for (const theme of THEMES) {
            await page.evaluate((next) => {
              document.documentElement.setAttribute("data-theme", next);
            }, theme);
            await page.waitForTimeout(350);
            const audit = await new AxeBuilder({ page }).analyze();
            axeResults.push({
              route,
              theme,
              violations: audit.violations.map((v) => ({
                id: v.id,
                impact: v.impact,
                help: v.help,
                nodes: v.nodes.slice(0, 6).map((n) => n.target.join(" ")),
                nodeCount: v.nodes.length,
              })),
            });
          }
          await page.evaluate(() => {
            document.documentElement.removeAttribute("data-theme");
          });
        } catch (error) {
          failures.push({ route, viewport: 1600, message: `axe: ${String(error).slice(0, 400)}` });
        }
      }

      writeFileSync(resolve(SHOTS_DIR, "axe.json"), JSON.stringify(axeResults, null, 2), "utf8");
      writeFileSync(
        resolve(SHOTS_DIR, "metrics.json"),
        JSON.stringify(metricsResults, null, 2),
        "utf8",
      );
      writeFileSync(resolve(SHOTS_DIR, "failures.json"), JSON.stringify(failures, null, 2), "utf8");
    } finally {
      if (pool) await pool.end();
      await cleanupE2eTestUser(uniqueEmail);
    }

    test.info().annotations.push({
      type: "audit",
      description: `rotas=${ROUTES.length} métricas=${metricsResults.length} axe=${axeResults.length} falhas=${failures.length}`,
    });
  });
});
