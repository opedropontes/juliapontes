// Spec: docs/specs/0004-ux-08-ux-18-largura-main-campos.md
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

interface MainMeasure {
  readonly width: number;
  readonly left: number;
  readonly right: number;
  readonly asideWidth: number;
  readonly asideRight: number;
  readonly viewport: number;
  readonly outerWidth: number;
  readonly overflow: boolean;
}

/** Mede o `<main>`, o rail e o contêiner externo do Estúdio no viewport atual. */
async function measureMain(page: Page): Promise<MainMeasure> {
  return page.evaluate(() => {
    const main = document.querySelector("main") as HTMLElement | null;
    const aside = document.querySelector(".jp-admin-studio aside") as HTMLElement | null;
    const outer = document.querySelector(".jp-admin-studio > div") as HTMLElement | null;
    if (!main || !aside || !outer) throw new Error("moldura do Estúdio não encontrada");
    const mainBox = main.getBoundingClientRect();
    const asideBox = aside.getBoundingClientRect();
    return {
      width: Math.round(mainBox.width),
      left: Math.round(mainBox.left),
      right: Math.round(mainBox.right),
      asideWidth: Math.round(asideBox.width),
      asideRight: Math.round(asideBox.right),
      viewport: window.innerWidth,
      outerWidth: Math.round(outer.getBoundingClientRect().width),
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
}

interface FieldWidth {
  readonly id: string;
  readonly tag: string;
  readonly width: number;
  readonly ch: number;
}

/**
 * Mede todos os `.jp-input` visíveis do formulário inline que contém `anchorId`, em px e em
 * `ch` (avanço do glifo "0" da fonte computada do próprio campo, como o CSS define `ch`).
 */
async function measureFormFields(page: Page, anchorId: string): Promise<readonly FieldWidth[]> {
  return page.evaluate((id) => {
    const anchor = document.getElementById(id);
    const form = anchor?.closest("form");
    if (!form) throw new Error(`formulário inline de #${id} não encontrado`);
    const chPxFor = (el: HTMLElement): number => {
      const cs = getComputedStyle(el);
      const probe = document.createElement("span");
      probe.style.position = "absolute";
      probe.style.visibility = "hidden";
      probe.style.whiteSpace = "pre";
      probe.style.fontFamily = cs.fontFamily;
      probe.style.fontSize = cs.fontSize;
      probe.style.fontWeight = cs.fontWeight;
      probe.textContent = "0000000000";
      document.body.appendChild(probe);
      const width = probe.getBoundingClientRect().width / 10;
      probe.remove();
      return width;
    };
    return Array.from(form.querySelectorAll<HTMLElement>(".jp-input"))
      .filter((el) => el.getBoundingClientRect().width > 0)
      .map((el) => {
        const rect = el.getBoundingClientRect();
        const chPx = chPxFor(el);
        return {
          id: el.id || el.getAttribute("name") || el.tagName.toLowerCase(),
          tag: el.tagName.toLowerCase(),
          width: Math.round(rect.width),
          ch: Math.round((rect.width / chPx) * 10) / 10,
        };
      });
  }, anchorId);
}

function assertReadableFields(fields: readonly FieldWidth[], context: string): void {
  expect(fields.length, `${context}: nenhum campo .jp-input medido`).toBeGreaterThan(0);
  for (const field of fields) {
    expect(field.width, `${context} #${field.id}: largura em px`).toBeLessThanOrEqual(480);
    expect(field.ch, `${context} #${field.id}: largura em ch`).toBeLessThanOrEqual(75);
  }
}

/** Mede os campos de um formulário inline aberto por um CTA da página. */
async function openInlineForm(
  page: Page,
  route: string,
  cta: RegExp,
  anchorId: string,
): Promise<readonly FieldWidth[]> {
  await page.goto(`/pt${route}`);
  await waitForStreamedPage(page);
  await page.getByRole("button", { name: cta }).first().click();
  await expect(page.locator(`#${anchorId}`)).toBeVisible();
  return measureFormFields(page, anchorId);
}

/**
 * UX v3 · T-D (#146) — UX-08 (P1): `<main>` sem largura máxima media 1500px@1800 ·
 * 1620px@1920 · 2260px@2560 (DS §5: fluido até 1480px). UX-18 (P2): campos de formulário
 * inline esticavam até 1216px/1536px (`#prod-subtitle-input`) e 600px/760px
 * (`#camp-override-rule`). A coluna de conteúdo passa a parar em 1480px (centralizada ao lado
 * do rail) e todo `.jp-input` de formulário inline passa a respeitar 480px / ≤75ch.
 */
test.describe("UX v3 · T-D — largura do <main> e campos de formulário inline (#146)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.116.${((Date.now() + 173) % 200) + 10}`,
    },
  });

  test("FR-001/FR-003: main para em 1480px centralizado e campos inline ficam ≤480px e ≤75ch", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const uniqueEmail = `admin-width-${Date.now()}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Largura Admin Teste");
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
      const userId = uRes.rows[0]?.id;
      if (userId) {
        await pool.query("UPDATE sessions SET two_factor_verified_at = NOW() WHERE user_id = $1", [
          userId,
        ]);
      }

      // FR-001 — <main> ≤ 1480px e centralizado ao lado do rail (DS §5), sem regressão em 1280/1600.
      const widths: ReadonlyArray<readonly [number, number]> = [
        [1280, 980],
        [1600, 1300],
        [1920, 1480],
        [2560, 1480],
      ];
      for (const [viewport, expectedMain] of widths) {
        await page.setViewportSize({ width: viewport, height: 900 });
        await page.goto("/pt/admin");
        await waitForStreamedPage(page);
        const m = await measureMain(page);
        expect(m.width, `main@${viewport}`).toBe(expectedMain);
        expect(m.asideWidth, `rail@${viewport}`).toBe(240);
        expect(m.outerWidth, `contêiner externo@${viewport}`).toBe(viewport);
        expect(m.overflow, `overflow@${viewport}`).toBe(false);
        // Área de conteúdo: rail (20 + 240) + gap 20 → 280; padding direito lg:p-5 = 20.
        const leftGap = m.left - (m.asideRight + 20);
        const rightGap = m.viewport - 20 - m.right;
        expect(Math.abs(leftGap - rightGap), `centralização@${viewport}`).toBeLessThanOrEqual(1);
      }

      // FR-003 — curso: título/slug/subtítulo e demais campos ≤ 480px e ≤ 75ch em 1600 e 1920.
      for (const viewport of [1600, 1920] as const) {
        await page.setViewportSize({ width: viewport, height: 1000 });
        const courseFields = await openInlineForm(
          page,
          "/admin/ensino/cursos",
          /Novo curso ou produto/,
          "prod-subtitle-input",
        );
        assertReadableFields(courseFields, `curso@${viewport}`);
        for (const id of ["prod-title-input", "prod-slug-input", "prod-subtitle-input"]) {
          const field = courseFields.find((f) => f.id === id);
          expect(field, `${id}@${viewport}`).toBeDefined();
          expect(field!.width, `${id}@${viewport}`).toBeLessThanOrEqual(480);
          expect(field!.ch, `${id}@${viewport}`).toBeLessThanOrEqual(75);
        }
      }

      // FR-003 — campanhas: select de regra de substituição (era 600px/760px) e demais campos.
      for (const viewport of [1600, 1920] as const) {
        await page.setViewportSize({ width: viewport, height: 1000 });
        const campaignFields = await openInlineForm(
          page,
          "/admin/comercial/campanhas",
          /Nova campanha/,
          "camp-override-rule",
        );
        assertReadableFields(campaignFields, `campanha@${viewport}`);
        const overrideRule = campaignFields.find((f) => f.id === "camp-override-rule");
        expect(overrideRule, `camp-override-rule@${viewport}`).toBeDefined();
        expect(overrideRule!.width, `camp-override-rule@${viewport}`).toBeLessThanOrEqual(480);
      }

      // FR-003 — material de apoio (resumo em textarea) e formação (formulário inline).
      await page.setViewportSize({ width: 1600, height: 1000 });
      const materialFields = await openInlineForm(
        page,
        "/admin/ensino/materiais",
        /Novo material de apoio/,
        "res-summary-input",
      );
      assertReadableFields(materialFields, "material@1600");
      const formationFields = await openInlineForm(
        page,
        "/admin/ensino/formacoes",
        /Nova formação/,
        "formation-pt-title",
      );
      assertReadableFields(formationFields, "formação@1600");

      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(
        false,
      );
    } finally {
      if (pool) await pool.end();
      await cleanupE2eTestUser(uniqueEmail);
    }
  });
});
