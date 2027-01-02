// Spec: docs/specs/0017-estudio-v3-uiux-navegacao.md
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expectAxeCleanInThemes, blockingAxeViolations } from "./a11y-themes";
import { cleanupE2eContactMessage, cleanupE2eTestUser } from "./db-cleanup";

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

/** Headings dos 8 grupos do menu (FR-001) na ordem de exibição. */
const GROUP_HEADINGS = [
  "Visão geral",
  "Conteúdo",
  "Avaliações",
  "Ao Vivo",
  "Site",
  "Comercial",
  "Marketing",
  "Configurações",
] as const;

/** Quantidade de links por grupo ADMIN (FR-002: 4,5,4,2,5,5,3,6). */
const GROUP_LINK_COUNTS = [4, 5, 4, 2, 5, 5, 3, 6] as const;

/** Os 34 hrefs canônicos dos grupos na ordem da sidebar (FR-001/FR-008). */
const RAIL_HREFS = [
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
  "/admin/ensino/correcoes",
  "/admin/ensino/comentarios",
  "/admin/ensino/aulas-101",
  "/admin/ensino/aulas-ao-vivo",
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
] as const;

/**
 * Mede o rail do Estúdio no viewport atual (largura, posição e overflow horizontal da página).
 *
 * @param page Página Playwright no Estúdio.
 * @returns `{ width, position, overflow, right, viewport }` em pixels inteiros.
 * @throws Se o `<aside>` do Estúdio não existir na página.
 * @example
 * const m = await measureRail(page); expect(m.width).toBe(72);
 */
async function measureRail(page: Page): Promise<{
  readonly width: number;
  readonly position: string;
  readonly overflow: boolean;
  readonly right: number;
  readonly viewport: number;
}> {
  return page.evaluate(() => {
    const aside = document.querySelector<HTMLElement>(".jp-admin-studio aside");
    if (!aside) throw new Error("rail (.jp-admin-studio aside) não encontrado");
    const box = aside.getBoundingClientRect();
    return {
      width: Math.round(box.width),
      position: getComputedStyle(aside).position,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      right: Math.round(box.right),
      viewport: window.innerWidth,
    };
  });
}

/**
 * UX v3 · T-B (#144) — UX-14 (spec 0017): rail colapsado de 72px acessível. Prova em runtime o
 * FR-006 (72px, sticky, sem overflow em 1280×800), o FR-007 (tooltip `role="tooltip"` em hover e
 * foco, `aria-describedby`, `Esc` sem mover o foco, sem `title` nativo, 1 tooltip por vez, à
 * direita e sem recorte), o FR-008 (`role="group"` nomeando os 8 grupos, 34 links na ordem da
 * sidebar, separadores e `aria-current` no ativo), o FR-009 (badge `navBadgeCount` no nome
 * acessível e no tooltip) e o Axe sem violações bloqueantes nos 3 temas (expandida e colapsada).
 */
test.describe("UX v3 · T-B — rail colapsado de 72px acessível (#144 · spec 0017)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.119.${((Date.now() + 173) % 200) + 10}`,
    },
  });

  test("FR-006…FR-009: 72px, tooltip em hover/foco, role=group nos 8 grupos, badge acessível e Axe limpo nos 3 temas", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("status of 401")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const uniqueEmail = `admin-nav-rail-${Date.now()}@juliapontes.test`;
    const contactEmail = `admin-nav-rail-contact-${Date.now()}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      await page.setViewportSize({ width: 1280, height: 800 });

      // 1. Conta ADMIN com 2FA verificado (mesmo padrão do admin-studio.spec.ts)
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Júlia Admin Rail");
      await page.locator("#register-cpf").fill("529.982.247-25");
      await page.getByLabel("Endereço de e-mail").fill(uniqueEmail);
      await page.getByLabel("Criar senha").fill("SenhaForteAdmin2026!");
      await page.getByLabel("Data de nascimento").fill("1990-05-20");
      await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
      await page.getByRole("button", { name: "Criar conta" }).click();
      await expect(page).toHaveURL(/\/pt\/conta/);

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
      // Mensagem de contato não lida para o badge de "Mensagens" (FR-009)
      await pool.query(
        `INSERT INTO contact_messages (id, name, email, locale, subject, message, ip_hash)
         VALUES ($1, $2, $3, 'pt', $4, $5, $6)`,
        [
          randomUUID(),
          "Contato E2E Rail",
          contactEmail,
          "Mensagem E2E rail",
          "Mensagem criada pelo e2e do rail para validar o badge acessível.",
          `e2e-rail-${Date.now()}`,
        ],
      );

      await page.goto("/pt/admin");
      await waitForStreamedPage(page);

      const aside = page.locator(".jp-admin-studio aside");

      // FR-006: expandida 240px → Axe limpo nos 3 temas com a sidebar expandida
      const expanded = await measureRail(page);
      expect(expanded.width, "rail expandido").toBe(240);
      expect(expanded.position).toBe("sticky");
      expect(expanded.overflow, "overflow horizontal com a sidebar expandida").toBe(false);
      await expectAxeCleanInThemes(page);

      // FR-006: recolhe → rail de 72px (nada de 76px), sticky, sem overflow em 1280×800
      await page.getByRole("button", { name: "Recolher barra lateral" }).click();
      await expect(page.getByRole("button", { name: "Expandir barra lateral" })).toBeVisible();
      await page.waitForTimeout(300); // transition-[width] duration-200

      const rail = await measureRail(page);
      expect(rail.width, "rail colapsado").toBe(72);
      expect(rail.position).toBe("sticky");
      expect(rail.overflow, "overflow horizontal com o rail colapsado em 1280×800").toBe(false);
      expect(rail.right, "rail dentro da viewport").toBeLessThanOrEqual(rail.viewport);

      // FR-008: 8 grupos role=group nomeados na ordem do FR-001, cada um só com os seus links
      const groups = aside.locator('[role="group"]');
      await expect(groups).toHaveCount(8);
      for (const [index, heading] of GROUP_HEADINGS.entries()) {
        await expect(groups.nth(index), `grupo ${index} (${heading})`).toHaveAccessibleName(heading);
        await expect(groups.nth(index).locator("a")).toHaveCount(GROUP_LINK_COUNTS[index]!);
      }

      // FR-008: os 34 links presentes na mesma ordem da sidebar expandida (ordem de tabulação)
      const railHrefs = await aside
        .locator('[role="group"] a')
        .evaluateAll((links) =>
          links.map((link) => (link.getAttribute("href") ?? "").replace(/^\/pt(?=\/)/u, "")),
        );
      expect(railHrefs).toEqual([...RAIL_HREFS]);

      // FR-008: separador visível entre os 8 grupos (borda/divisor)
      const separators = await page.evaluate(() => {
        const groupEls = Array.from(
          document.querySelectorAll<HTMLElement>('.jp-admin-studio aside [role="group"]'),
        );
        const hasTopBorder = (el: Element | null): boolean => {
          if (!el) return false;
          const cs = getComputedStyle(el);
          return Number.parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none";
        };
        const hasBottomBorder = (el: Element | null): boolean => {
          if (!el) return false;
          const cs = getComputedStyle(el);
          return Number.parseFloat(cs.borderBottomWidth) > 0 && cs.borderBottomStyle !== "none";
        };
        let separated = 0;
        for (let i = 1; i < groupEls.length; i += 1) {
          const group = groupEls[i]!;
          const prev = groupEls[i - 1]!;
          const divider =
            hasTopBorder(group) ||
            hasTopBorder(group.parentElement) ||
            hasBottomBorder(prev) ||
            hasBottomBorder(prev.parentElement) ||
            group.previousElementSibling?.tagName === "HR";
          if (divider) separated += 1;
        }
        return { total: groupEls.length, separated };
      });
      expect(separators.total).toBe(8);
      expect(separators.separated, "separadores visíveis entre os grupos").toBeGreaterThanOrEqual(7);

      // FR-008: item ativo mantém aria-current="page" e o fundo --admin-accent
      const activeColors = await page.evaluate(() => {
        const studio = document.querySelector<HTMLElement>(".jp-admin-studio");
        const link = document.querySelector<HTMLElement>(
          '.jp-admin-studio aside [role="group"] a[aria-current="page"]',
        );
        if (!studio || !link) return null;
        const probe = document.createElement("span");
        probe.style.backgroundColor = "var(--admin-accent)";
        studio.appendChild(probe);
        const accent = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return {
          href: link.getAttribute("href"),
          link: getComputedStyle(link).backgroundColor,
          accent,
        };
      });
      expect(activeColors, "link ativo com aria-current=page no rail").not.toBeNull();
      expect(activeColors!.href).toMatch(/\/admin$/u);
      expect(activeColors!.link).toBe(activeColors!.accent);

      // FR-007: hover → tooltip role=tooltip com o rótulo, à direita, sem title nativo
      const overviewGroup = groups.first();
      const homeLink = overviewGroup.getByRole("link", { name: "Painel do Dia", exact: true });
      await expect(homeLink).toBeVisible();
      expect(await homeLink.getAttribute("title"), "link do rail não pode usar title nativo").toBeNull();

      await homeLink.hover();
      const tooltip = page.getByRole("tooltip");
      await expect(tooltip).toBeVisible();
      await expect(tooltip).toHaveText("Painel do Dia");
      await expect(page.getByRole("tooltip")).toHaveCount(1);

      // FR-007: aria-describedby aponta para o tooltip visível; geometria e padrão visual do DS
      const describedBy = await homeLink.getAttribute("aria-describedby");
      expect(describedBy, "link do rail sem aria-describedby com o tooltip visível").toBeTruthy();
      const tooltipGeometry = await page.evaluate((id) => {
        const tooltipEl = id ? document.getElementById(id) : null;
        const linkEl = document.querySelector('.jp-admin-studio aside [role="group"] a');
        const scroller = document.querySelector(".jp-admin-studio aside .overflow-y-auto");
        if (!tooltipEl || !linkEl || !scroller) return null;
        const t = tooltipEl.getBoundingClientRect();
        const l = linkEl.getBoundingClientRect();
        const s = scroller.getBoundingClientRect();
        const cs = getComputedStyle(tooltipEl);
        const probe = document.elementFromPoint(
          Math.min(t.right - 6, window.innerWidth - 2),
          t.top + t.height / 2,
        );
        return {
          role: tooltipEl.getAttribute("role"),
          left: t.left,
          right: t.right,
          top: t.top,
          bottom: t.bottom,
          linkRight: l.right,
          scrollerRight: s.right,
          viewportW: window.innerWidth,
          viewportH: window.innerHeight,
          probeInsideTooltip: probe !== null && (probe === tooltipEl || tooltipEl.contains(probe)),
          zIndex: cs.zIndex,
          borderRadius: cs.borderTopLeftRadius,
          fontSize: cs.fontSize,
          backgroundColor: cs.backgroundColor,
          boxShadow: cs.boxShadow,
        };
      }, describedBy);
      expect(tooltipGeometry, "tooltip não encontrado pelo aria-describedby").not.toBeNull();
      expect(tooltipGeometry!.role).toBe("tooltip");
      expect(tooltipGeometry!.left, "tooltip à direita do item").toBeGreaterThanOrEqual(
        tooltipGeometry!.linkRight - 1,
      );
      expect(
        tooltipGeometry!.right,
        "tooltip ultrapassa o contêiner de rolagem (não é recortado por ele)",
      ).toBeGreaterThan(tooltipGeometry!.scrollerRight);
      expect(tooltipGeometry!.probeInsideTooltip, "tooltip visível na parte direita (sem recorte)").toBe(
        true,
      );
      expect(tooltipGeometry!.right).toBeLessThanOrEqual(tooltipGeometry!.viewportW);
      expect(tooltipGeometry!.top).toBeGreaterThanOrEqual(0);
      expect(tooltipGeometry!.bottom).toBeLessThanOrEqual(tooltipGeometry!.viewportH);
      // Padrão visual do HelpTooltip do DS (FR-007): z-50, rounded-card 12px, text-meta 12px, sombra
      expect(tooltipGeometry!.zIndex).toBe("50");
      expect(tooltipGeometry!.borderRadius).toBe("12px");
      expect(tooltipGeometry!.fontSize).toBe("12px");
      expect(tooltipGeometry!.boxShadow).not.toBe("none");
      expect(tooltipGeometry!.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");

      // FR-007: mouseleave fecha
      await page.mouse.move(4, 4);
      await expect(page.getByRole("tooltip")).toHaveCount(0);

      // FR-007: mover o mouse para outro item acompanha o tooltip (1 por vez)
      const agendaLink = overviewGroup.getByRole("link", { name: "Agenda", exact: true });
      await agendaLink.hover();
      await expect(page.getByRole("tooltip")).toHaveText("Agenda");
      await expect(page.getByRole("tooltip")).toHaveCount(1);
      await page.mouse.move(4, 4);
      await expect(page.getByRole("tooltip")).toHaveCount(0);

      // FR-007: foco de teclado mostra o mesmo tooltip e liga aria-describedby; Esc fecha sem mover o foco
      await homeLink.focus();
      await expect(page.getByRole("tooltip")).toBeVisible();
      await expect(page.getByRole("tooltip")).toHaveText("Painel do Dia");
      expect(await homeLink.getAttribute("aria-describedby")).toBeTruthy();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      await expect(homeLink).toBeFocused();

      // FR-007/FR-008: Tab percorre os links na ordem dos grupos e mostra o tooltip do focado
      await page.keyboard.press("Tab");
      await expect(agendaLink).toBeFocused();
      await expect(page.getByRole("tooltip")).toHaveText("Agenda");
      await agendaLink.blur();
      await expect(page.getByRole("tooltip")).toHaveCount(0);

      // FR-007: rolar o contêiner do rail fecha o tooltip (foco de teclado, sem mouse envolvido)
      await homeLink.focus();
      await expect(page.getByRole("tooltip")).toBeVisible();
      await page.evaluate(() => {
        document.querySelector<HTMLElement>(".jp-admin-studio aside .overflow-y-auto")?.scrollBy(0, 120);
      });
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      await homeLink.blur();
      await expect(page.getByRole("tooltip")).toHaveCount(0);

      // FR-009: no rail o link Mensagens anuncia a contagem (navBadgeCount) no nome e no tooltip
      const messagesLink = overviewGroup.getByRole("link", {
        name: /^Mensagens — \d+ pendências?$/u,
      });
      await expect(messagesLink).toHaveCount(1);
      await expect(messagesLink).toHaveAccessibleName(/^Mensagens — \d+ pendências?$/u);
      await messagesLink.hover();
      await expect(page.getByRole("tooltip")).toHaveText(/^Mensagens — \d+ pendências?$/u);
      // O ponto colorido do badge continua aria-hidden; item sem badge mostra só o rótulo
      expect(
        await messagesLink.locator('[aria-hidden="true"]').count(),
        "ponto do badge aria-hidden",
      ).toBeGreaterThanOrEqual(1);
      await expect(overviewGroup.getByRole("link", { name: "Agenda", exact: true })).toHaveCount(1);
      await page.mouse.move(4, 4);
      await expect(page.getByRole("tooltip")).toHaveCount(0);

      // FR-008: Axe sem violações bloqueantes nos 3 temas com o rail colapsado
      const railAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(railAudit.violations)).toEqual([]);
      await expectAxeCleanInThemes(page);

      // FR-006: expandir restaura 240px sem overflow
      await page.getByRole("button", { name: "Expandir barra lateral" }).click();
      await page.waitForTimeout(300);
      const reexpanded = await measureRail(page);
      expect(reexpanded.width).toBe(240);
      expect(reexpanded.overflow).toBe(false);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.query("DELETE FROM contact_messages WHERE email = $1", [contactEmail]);
        await pool.end();
      }
      await cleanupE2eContactMessage(contactEmail);
      await cleanupE2eTestUser(uniqueEmail);
    }
  });
});
