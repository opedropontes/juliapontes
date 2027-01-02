// Spec: docs/specs/0017-estudio-v3-uiux-navegacao.md
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expectAxeCleanInThemes, blockingAxeViolations } from "./a11y-themes";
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

test.describe("Estúdio Administrativo & Moderação (Fase 9 — Issues #10 e #26)", () => {
  test.use({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.51.100.${((Date.now() + 173) % 200) + 10}`,
    },
  });

  test("admin com 2FA usa o Caderno Modular (sidebar colapsável, Bento Home, tooltips, cards + drawer) sem overflow nem violações críticas", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("status of 401")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const uniqueEmail = `admin-e2e-${Date.now()}@juliapontes.test`;
    const contactEmail = `admin-e2e-contact-${Date.now()}@juliapontes.test`;
    const dbUrl = process.env.DATABASE_URL;
    const pool = dbUrl ? new Pool({ connectionString: dbUrl }) : null;

    try {
      // 1. Cria conta e promove a ADMIN com sessão já verificada em 2FA diretamente via banco de teste
      await page.goto("/pt/cadastro");
      await waitForStreamedPage(page);
      await page.getByLabel("Nome completo").fill("Júlia Admin Teste");
      await page.locator("#register-cpf").fill("529.982.247-25");
      await page.getByLabel("Endereço de e-mail").fill(uniqueEmail);
      await page.getByLabel("Criar senha").fill("SenhaForteAdmin2026!");
      await page.getByLabel("Data de nascimento").fill("1990-05-20");
      await page.getByRole("checkbox", { name: /Termos de Uso/ }).check();
      await page.getByRole("button", { name: "Criar conta" }).click();
      await expect(page).toHaveURL(/\/pt\/conta/);

      if (pool) {
        const uRes = await pool.query<{ id: string }>(
          "UPDATE users SET role = 'ADMIN' WHERE email = $1 RETURNING id",
          [uniqueEmail],
        );
        const userId = uRes.rows[0]?.id;
        if (userId) {
          await pool.query(
            "UPDATE sessions SET two_factor_verified_at = NOW() WHERE user_id = $1",
            [userId],
          );
          // UX-19 (issue #150): receita no mês corrente + no 1º dia 00:00 UTC do mês anterior
          // (início da janela de comparação) para o KPI "Resumo do Mês" exibir Δ% e período.
          // Spec: docs/specs/0014-ux-19-kpi-dashboard-delta-periodo.md — FR-005
          const orderBase = `idem-e2e-dash-${Date.now()}`;
          await pool.query(
            `INSERT INTO orders (id, user_id, status, subtotal_cents, discount_cents, total_cents, payment_method, idempotency_key, paid_at, created_at, updated_at)
             VALUES ($1, $2, 'PAID', 30000, 0, 30000, 'PIX', $3, NOW(), NOW(), NOW())`,
            [randomUUID(), userId, `${orderBase}-atual`],
          );
          await pool.query(
            `INSERT INTO orders (id, user_id, status, subtotal_cents, discount_cents, total_cents, payment_method, idempotency_key, paid_at, created_at, updated_at)
             VALUES ($1, $2, 'PAID', 10000, 0, 10000, 'PIX', $3,
               (date_trunc('month', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') - INTERVAL '1 month',
               NOW(), NOW())`,
            [randomUUID(), userId, `${orderBase}-anterior`],
          );
        }
        // Mensagem de contato não lida para validar o chip numérico do item Mensagens (B2).
        await pool.query(
          `INSERT INTO contact_messages (id, name, email, locale, subject, message, ip_hash)
           VALUES ($1, $2, $3, 'pt', $4, $5, $6)`,
          [
            randomUUID(),
            "Contato E2E Não Lida",
            contactEmail,
            "Mensagem E2E não lida",
            "Mensagem criada pelo e2e do Estúdio para validar o chip de não lidas.",
            `e2e-contact-${Date.now()}`,
          ],
        );
      }

      // 2. Painel do Dia (Bento Grid) + sidebar colapsável + tooltip (?)
      await page.goto("/pt/admin");
      await expect(page.getByRole("heading", { name: "Painel de Gestão" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Agenda de Hoje" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Fila de Atenção" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Resumo do Mês" })).toBeVisible();

      // UX-19 (issue #150): o card "Resumo do Mês" mostra Δ% (seta + percentual) e o período
      // explícito, e o snapshot da API carrega receita comparada + janelas resolvidas.
      // Spec: docs/specs/0014-ux-19-kpi-dashboard-delta-periodo.md — FR-005
      const summaryCard = page.locator("section", {
        has: page.getByRole("heading", { name: "Resumo do Mês" }),
      });
      await expect(summaryCard).toContainText(/Período: \d{2}\/\d{2}\/\d{4} – \d{2}\/\d{2}\/\d{4}/u);
      await expect(summaryCard).toContainText(/(?:▲\s?\+\d|▼\s?-\d|•\s?(?:\d|—))/u);
      await expect(summaryCard).toContainText("Período anterior: R$");
      const dashboardApi = await page.request.get("/api/admin/dashboard");
      expect(dashboardApi.status()).toBe(200);
      const dashboardSnapshot = (await dashboardApi.json()) as {
        revenueMonthCents: number;
        revenuePreviousMonthCents: number;
        revenueMonthDeltaPct: number | null;
        period: { from: string; to: string; labelKey: string };
        comparison: { from: string; to: string; labelKey: string };
      };
      expect(dashboardSnapshot.revenueMonthCents).toBeGreaterThanOrEqual(30000);
      expect(dashboardSnapshot.revenuePreviousMonthCents).toBeGreaterThanOrEqual(10000);
      expect(dashboardSnapshot.revenueMonthDeltaPct).toBe(
        Math.round(
          ((dashboardSnapshot.revenueMonthCents - dashboardSnapshot.revenuePreviousMonthCents) /
            dashboardSnapshot.revenuePreviousMonthCents) *
            10000,
        ) / 100,
      );
      expect(dashboardSnapshot.period.labelKey).toBe("adminStudio.reports.period.currentMonth");
      expect(dashboardSnapshot.comparison.labelKey).toBe(
        "adminStudio.reports.period.previousMonth",
      );
      expect(dashboardSnapshot.period.from).toMatch(/^\d{4}-\d{2}-01T00:00:00\.000Z$/u);
      expect(dashboardSnapshot.comparison.from).toMatch(/^\d{4}-\d{2}-01T00:00:00\.000Z$/u);
      expect(dashboardSnapshot.comparison.to < dashboardSnapshot.period.from).toBe(true);

      // Estúdio em largura total (100vw): em viewport largo, o container do Estúdio ocupa toda a largura (sem max-w centralizado)
      await page.setViewportSize({ width: 1600, height: 900 });
      const studioBox = await page.evaluate(() => {
        const el = document.querySelector(".jp-admin-studio .flex.w-full.gap-4") as HTMLElement | null;
        const box = el?.getBoundingClientRect();
        return { width: box?.width ?? 0, viewport: window.innerWidth };
      });
      expect(studioBox.width).toBeGreaterThanOrEqual(studioBox.viewport - 1);
      await page.setViewportSize({ width: 1280, height: 720 });

      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflow).toBe(false);

      // Abre e fecha tooltip de ajuda
      await page.getByRole("button", { name: "Sobre o resumo financeiro do mês" }).click();
      await expect(page.getByRole("tooltip")).toBeVisible();
      await page.keyboard.press("Escape");

      // Colapsa e expande a barra lateral flutuante
      await page.getByRole("button", { name: "Recolher barra lateral" }).click();
      await expect(page.getByRole("button", { name: "Expandir barra lateral" })).toBeVisible();
      const collapsedOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(collapsedOverflow).toBe(false);
      await page.getByRole("button", { name: "Expandir barra lateral" }).click();
      await expect(page.getByRole("button", { name: "Recolher barra lateral" })).toBeVisible();

      // Issue #150 (UX-13): o Estúdio é ferramenta interna (só cookies essenciais) — o banner de
      // consentimento não é renderizado em /admin/**, mesmo sem `jp_consent` (o cadastro acima não
      // aceitou cookies). A hidratação já aconteceu (cliques no tooltip e na barra lateral).
      // Spec: docs/specs/0011-ux-13-banner-cookies-admin.md — FR-001 / FR-003
      await expect(
        page.getByRole("complementary", { name: /Aviso de privacidade/ }),
      ).toHaveCount(0);
      const adminBannerReserve = await page.evaluate(() =>
        document.documentElement.style.getPropertyValue("--jp-cookie-banner-h"),
      );
      expect(adminBannerReserve).toBe("");

      const dashAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(dashAudit.violations),
      ).toEqual([]);

      // Issue #43: contraste AA do Caderno Modular em Escuro e Sépia (sidebar, badge de alerta e cards)
      await expectAxeCleanInThemes(page);

      // Fase B2 (#122): chip de não lidas em Mensagens (admin com 2FA vê o contador)
      const messagesLink = page.locator("aside").getByRole("link", { name: /Mensagens/ });
      await expect(messagesLink).toHaveText(/^Mensagens\s*[1-9]\d*$/u);

      // Spec 0017 (T-B) — menu novo: 8 grupos (FR-001), ≤7 itens por grupo (FR-002) e default
      // "só o grupo ativo aberto" na sidebar e no drawer mobile (FR-003/FR-004).
      const sidebar = page.locator("aside");
      const groupNames = [
        "Visão geral",
        "Conteúdo",
        "Avaliações",
        "Ao Vivo",
        "Site",
        "Comercial",
        "Marketing",
        "Configurações",
      ] as const;
      for (const groupName of groupNames) {
        await expect(
          sidebar.getByRole("button", { name: groupName, exact: true }),
        ).toBeVisible();
      }
      await expect(sidebar.getByRole("button", { name: "Ensino", exact: true })).toHaveCount(0);

      // FR-003: 1º acesso (localStorage vazio) — exatamente 1 grupo aria-expanded="true"
      const groupToggles = sidebar.locator('button[aria-controls^="nav-group-"]');
      await expect(groupToggles).toHaveCount(8);
      await expect(
        sidebar.locator('button[aria-controls^="nav-group-"][aria-expanded="true"]'),
      ).toHaveCount(1);
      await expect(
        sidebar.getByRole("button", { name: "Visão geral", exact: true }),
      ).toHaveAttribute("aria-expanded", "true");
      for (const groupName of groupNames.slice(1)) {
        await expect(
          sidebar.getByRole("button", { name: groupName, exact: true }),
        ).toHaveAttribute("aria-expanded", "false");
      }
      // FR-002: no máximo 7 links visíveis na sidebar (antes: 34)
      expect(await sidebar.locator("ul:not([hidden]) > li > a").count()).toBeLessThanOrEqual(7);

      // FR-011: itens de grupos colapsados só são assertados com includeHidden
      await expect(
        sidebar.getByRole("link", { name: "WhatsApp e Contato", includeHidden: true }),
      ).toHaveAttribute("href", /\/admin\/whatsapp-contato$/u);
      await expect(
        sidebar.getByRole("link", { name: "Registro de Atividades", includeHidden: true }),
      ).toHaveAttribute("href", /\/admin\/registro-atividades$/u);
      await expect(
        sidebar.getByRole("link", { name: "Gerais", exact: true, includeHidden: true }),
      ).toHaveAttribute("href", /\/admin\/gerais$/u);
      await expect(
        sidebar.getByRole("link", { name: "Quiz / Lista de Exercícios", includeHidden: true }),
      ).toHaveAttribute("href", /\/admin\/ensino\/quizzes$/u);
      // Itens legados saíram do menu (Fase B1)
      await expect(
        sidebar.getByRole("link", { name: "Área Gratuita", includeHidden: true }),
      ).toHaveCount(0);
      await expect(
        sidebar.getByRole("link", { name: "Listas de Exercício", includeHidden: true }),
      ).toHaveCount(0);

      // FR-003: drawer mobile usa o mesmo default (só o grupo ativo aberto), ids nav-group-mobile-*
      const drawerGroupState = await page.evaluate(() =>
        Array.from(document.querySelectorAll("dialog ul[id^='nav-group-mobile-']")).map((el) => ({
          id: el.id,
          hidden: el.hasAttribute("hidden"),
        })),
      );
      expect(drawerGroupState).toHaveLength(8);
      expect(drawerGroupState.filter((group) => !group.hidden).map((group) => group.id)).toEqual([
        "nav-group-mobile-overview",
      ]);

      // Fase B2 (#122) + FR-004: accordion — cabeçalho é botão com aria-expanded/aria-controls
      const contentToggle = sidebar.getByRole("button", { name: "Conteúdo", exact: true });
      await expect(contentToggle).toHaveAttribute("aria-controls", "nav-group-teachingContent");
      await contentToggle.click();
      await expect(contentToggle).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator("aside #nav-group-teachingContent")).toBeVisible();
      await expect(
        page
          .locator("aside #nav-group-teachingContent")
          .getByRole("link", { name: "Cursos", exact: true }),
      ).toBeVisible();
      // FR-004: preferência explícita v2 grava só o grupo clicado (true aberto); múltiplos abertos
      expect(
        JSON.parse(
          (await page.evaluate(() => window.localStorage.getItem("jp_admin_nav_groups_v2"))) ?? "{}",
        ),
      ).toEqual({ teachingContent: true });
      await expect(
        sidebar.getByRole("button", { name: "Visão geral", exact: true }),
      ).toHaveAttribute("aria-expanded", "true");

      // FR-004: reload mantém os dois grupos abertos
      await page.reload();
      await waitForStreamedPage(page);
      await expect(
        sidebar.getByRole("button", { name: "Conteúdo", exact: true }),
      ).toHaveAttribute("aria-expanded", "true");
      await expect(
        sidebar.getByRole("button", { name: "Visão geral", exact: true }),
      ).toHaveAttribute("aria-expanded", "true");

      // FR-004: recolher Conteúdo grava false explícito e persiste no reload
      await sidebar.getByRole("button", { name: "Conteúdo", exact: true }).click();
      await expect(
        sidebar.getByRole("button", { name: "Conteúdo", exact: true }),
      ).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator("aside #nav-group-teachingContent")).toBeHidden();
      expect(
        JSON.parse(
          (await page.evaluate(() => window.localStorage.getItem("jp_admin_nav_groups_v2"))) ?? "{}",
        ),
      ).toEqual({ teachingContent: false });
      await page.reload();
      await waitForStreamedPage(page);
      await expect(
        sidebar.getByRole("button", { name: "Conteúdo", exact: true }),
      ).toHaveAttribute("aria-expanded", "false");

      // FR-004: o grupo da rota ativa nasce aberto mesmo com preferência false salva
      await page.goto("/pt/admin/ensino/materiais");
      await waitForStreamedPage(page);
      const contentToggleActive = sidebar.getByRole("button", { name: "Conteúdo", exact: true });
      await expect(contentToggleActive).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator("aside #nav-group-teachingContent")).toBeVisible();
      // Recolhe o grupo ativo (override em memória); ao sair e voltar à rota, reabre
      await contentToggleActive.click();
      await expect(contentToggleActive).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator("aside #nav-group-teachingContent")).toBeHidden();
      await page.goto("/pt/admin");
      await waitForStreamedPage(page);
      await page.goto("/pt/admin/ensino/materiais");
      await waitForStreamedPage(page);
      await expect(contentToggleActive).toHaveAttribute("aria-expanded", "true");
      // Recolhe e reabre (estado padrão para as próximas páginas)
      await contentToggleActive.click();
      await expect(contentToggleActive).toHaveAttribute("aria-expanded", "false");
      await contentToggleActive.click();
      await expect(contentToggleActive).toHaveAttribute("aria-expanded", "true");

      // Fase B4 (#122): perfil em drawer — abre pelo nome do ator, edita contato e salva via PATCH
      const profileContactEmail = `admin-profile-e2e-${Date.now()}@juliapontes.test`;
      const profileTrigger = page
        .locator("aside")
        .getByRole("button", { name: /Júlia Admin Teste/ });
      await expect(profileTrigger).toBeVisible();
      await profileTrigger.click();
      const profileDrawer = page.locator("dialog[open]");
      await expect(
        profileDrawer.getByRole("heading", { name: "Perfil", exact: true }),
      ).toBeVisible();
      await expect(profileDrawer.getByLabel("Nome", { exact: true })).toHaveValue(
        "Júlia Admin Teste",
      );
      await expect(profileDrawer.getByLabel("E-mail de contato")).toHaveValue("");
      await expect(profileDrawer.getByLabel("Telefone")).toHaveValue("");
      const profileDrawerAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(profileDrawerAudit.violations)).toEqual([]);
      await profileDrawer.getByLabel("E-mail de contato").fill(profileContactEmail);
      await profileDrawer.getByLabel("Telefone").fill("+55 11 98888-7777");
      await profileDrawer.getByRole("button", { name: "Salvar perfil" }).click();
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await expect(
        page.locator(".jp-admin-toast-region").getByText("Perfil atualizado."),
      ).toBeVisible();
      const profileResponse = await page.request.get("/api/account/profile");
      expect(profileResponse.ok()).toBe(true);
      const savedProfile = (await profileResponse.json()) as {
        readonly contactEmail?: string | null;
        readonly phone?: string | null;
      };
      expect(savedProfile.contactEmail).toBe(profileContactEmail);
      expect(savedProfile.phone).toBe("+55 11 98888-7777");

      // 3. Artigos (/admin/site/artigos) — Listagem primeiro + Editor Editorial em 2 colunas + Tabela de conjugação
      await page.goto("/pt/admin/site/artigos");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Artigos", level: 1 })).toBeVisible();
      // Valida barra padronizada: lupa não sobrepõe placeholder e selects ficam compactos na mesma linha do CTA
      const blogSearchInput = page.locator('input[type="search"]').first();
      const blogSearchPaddingLeft = await blogSearchInput.evaluate((el) =>
        Number.parseFloat(getComputedStyle(el).paddingLeft),
      );
      expect(blogSearchPaddingLeft).toBeGreaterThanOrEqual(32);
      const blogSelectWidth = await page.locator("select.jp-toolbar-select").first().evaluate((el) =>
        el.getBoundingClientRect().width,
      );
      expect(blogSelectWidth).toBeLessThanOrEqual(240);
      const contentListAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(contentListAudit.violations),
      ).toEqual([]);

      await page.getByRole("button", { name: /Novo artigo/ }).click();
      // Modo Estúdio Expandido oculta cabeçalho/h1 e sobe o editor até o topo
      await expect(page.getByRole("heading", { name: "Artigos", level: 1 })).toBeHidden();
      await expect(page.getByRole("button", { name: "Gerar automático" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Português (BR)" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Italiano (IT)" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Tabela de conjugação" })).toBeVisible();
      await expect(page.getByRole("button", { name: /Detalhes:/ })).toBeVisible();
      await expect(page.locator("footer").getByText(/palavras/)).toBeVisible();
      await expect(page.locator("footer").getByText(/caracteres/)).toBeVisible();
      await expect(page.locator("footer").getByText(/Leitura estimada/)).toBeVisible();

      // Issue #150 (UX-13): subrota do Estúdio (/admin/site/artigos) — o banner de consentimento
      // segue ausente mesmo com o editor aberto (cliente hidratado).
      // Spec: docs/specs/0011-ux-13-banner-cookies-admin.md — FR-001 / FR-003
      await expect(
        page.getByRole("complementary", { name: /Aviso de privacidade/ }),
      ).toHaveCount(0);

      // Editor ocupa toda a largura e não desenha caixa de foco interna
      const prose = page.locator(".jp-tiptap-editor .ProseMirror");
      await prose.click();
      expect(await prose.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
      const proseBox = await prose.boundingBox();
      const wrapBox = await page.locator(".jp-tiptap-editor").boundingBox();
      expect(proseBox).not.toBeNull();
      expect(wrapBox).not.toBeNull();
      expect(proseBox!.width / wrapBox!.width).toBeGreaterThan(0.95);

      // Validação: campo obrigatório destacado, com mensagem e ajuda de preenchimento
      await page.locator("#editor-title-input").fill("Aprenda Italiano com Filmes");
      await page.getByRole("button", { name: /Publicar artigo/ }).click();
      await expect(page.locator("#editor-excerpt-input")).toHaveAttribute("aria-invalid", "true");
      await expect(page.locator("#editor-excerpt-error")).toBeVisible();
      await page.getByRole("button", { name: "Preencher do texto" }).click();
      await expect(page.locator("#editor-excerpt-input")).not.toHaveValue("");
      await expect(page.locator("#editor-excerpt-input")).toHaveAttribute("aria-invalid", "false");
      await page.waitForTimeout(350);
      const contentEditorAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(contentEditorAudit.violations),
      ).toEqual([]);

      // Issue #43: SegmentedControl com acento secundário selecionado (Publicado) em Escuro/Sépia
      const statusGroup = page.getByRole("radiogroup", { name: "Status" });
      await statusGroup.getByRole("radio", { name: "Publicado" }).click();
      await expect(statusGroup.getByRole("radio", { name: "Publicado" })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expectAxeCleanInThemes(page);
      await statusGroup.getByRole("radio", { name: "Rascunho" }).click();
      await expect(statusGroup.getByRole("radio", { name: "Rascunho" })).toHaveAttribute(
        "aria-checked",
        "true",
      );

      // Volta e valida as páginas canônicas: Materiais de Apoio, Biblioteca de Mídia e Taxonomia
      await page.getByRole("button", { name: /Voltar aos artigos/ }).click();
      await expect(page.getByRole("heading", { name: "Artigos", level: 1 })).toBeVisible();
      await page.goto("/pt/admin/ensino/materiais");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Materiais de Apoio", level: 1 })).toBeVisible();
      await page.waitForTimeout(300);
      const freeText = await page.locator("main").innerText();
      expect(freeText).not.toMatch(/\b(VIDEO_LESSON|PDF_GUIDE|EXERCISE_SHEET|EXTERNAL_LINK)\b/);
      await expect(page.getByRole("button", { name: /Novo material de apoio/ })).toBeVisible();
      await expect(page.getByText(/Vinculado em:/).first()).toBeVisible();
      await page.getByRole("button", { name: /Novo material de apoio/ }).click();
      await expect(page.getByRole("group", { name: "Níveis CEFR" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Português (BR)" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Italiano (IT)" })).toBeVisible();
      // Tipo Vídeo -> URL completa + Imagem de capa
      await page.getByRole("radio", { name: /^Vídeo/ }).click();
      await expect(page.getByLabel(/Link completo do vídeo/)).toBeVisible();
      await expect(page.getByLabel("Imagem de capa")).toBeVisible();
      // Tipo Áudio -> link incorporado Spotify/SoundCloud/Deezer
      await page.getByRole("radio", { name: /^Áudio/ }).click();
      await page.getByRole("radio", { name: /Link incorporado/ }).click();
      await page.getByLabel(/Link do áudio/).fill("https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk");
      await expect(page.getByText("Player detectado: Spotify")).toBeVisible();
      // Tipo Link externo -> endereço HTTPS
      await page.getByRole("radio", { name: /^Link externo/ }).click();
      await expect(page.getByLabel(/Link externo \(https/)).toBeVisible();
      // Volta para Arquivo -> esconde URL de vídeo, garante botão Cancelar único e fecha descartando
      await page.getByRole("radio", { name: /^Arquivo/ }).click();
      await expect(page.getByLabel(/Link completo do vídeo/)).toBeHidden();
      await expect(page.locator("main").getByRole("button", { name: "Cancelar" })).toHaveCount(1);
      await page.locator("main").getByRole("button", { name: "Cancelar" }).click();
      await expect(page.getByRole("heading", { name: "Alterações não salvas" })).toBeVisible();
      await page.getByRole("button", { name: "Descartar alterações" }).click();
      await expect(page.locator("#res-title-input")).toBeHidden();

      // Editar material A sem alterações -> clicar Editar no material B troca direto sem modal;
      // alterar título em B -> clicar Editar em A -> modal de alterações não salvas -> descartar
      const editMatButtons = page.locator("main article").getByRole("button", { name: "Editar" });
      if ((await editMatButtons.count()) >= 2) {
        await editMatButtons.nth(0).click();
        await expect(page.locator("main").getByRole("button", { name: "Cancelar" })).toHaveCount(1);
        const firstTitle = await page.locator("#res-title-input").inputValue();
        await editMatButtons.nth(1).click();
        await expect(page.getByRole("heading", { name: "Alterações não salvas" })).toBeHidden();
        const secondTitle = await page.locator("#res-title-input").inputValue();
        expect(secondTitle).not.toBe(firstTitle);

        await page.locator("#res-title-input").fill("Título alterado não salvo");
        await editMatButtons.nth(0).click();
        await expect(page.getByRole("heading", { name: "Alterações não salvas" })).toBeVisible();
        await page.getByRole("button", { name: "Descartar alterações" }).click();
        await expect(page.locator("#res-title-input")).toHaveValue(firstTitle);
        await page.locator("main").getByRole("button", { name: "Cancelar" }).click();
        await expect(page.locator("#res-title-input")).toBeHidden();
      }
      const freeAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(freeAudit.violations),
      ).toEqual([]);

      await page.goto("/pt/admin/site/midia");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Mídia", level: 1 })).toBeVisible();
      await page.waitForTimeout(300);
      // Abre modal de mídia e valida que a aba Bancos gratuitos não exibe provedores não configurados
      await page.getByRole("button", { name: "Adicionar mídia" }).first().click();
      await page.getByRole("tab", { name: /bancos gratuitos/i }).click();
      await expect(page.getByText("Nenhum banco de imagens configurado")).toBeVisible();
      await page.locator("dialog[open]").getByRole("button", { name: "Cancelar" }).click();
      const mediaAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(mediaAudit.violations),
      ).toEqual([]);

      await page.goto("/pt/admin/configuracoes/taxonomia");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Taxonomia", level: 1 })).toBeVisible();
      await page.waitForTimeout(300);
      const taxAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(taxAudit.violations),
      ).toEqual([]);

      // 3b. Banco de Perguntas (/admin/ensino/perguntas) e Listas (/admin/ensino/listas)
      await page.goto("/pt/admin/ensino/perguntas");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Perguntas", level: 1 })).toBeVisible();
      const exercisesBankAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(exercisesBankAudit.violations),
      ).toEqual([]);

      // Listas legadas → página única Quiz/Lista (Fase B3): redirect server-side para ?kind=EXERCISE_LIST
      await page.goto("/pt/admin/ensino/listas");
      await waitForStreamedPage(page);
      await expect(page).toHaveURL(/\/pt\/admin\/ensino\/quizzes\?kind=EXERCISE_LIST$/u);
      await expect(
        page.getByRole("heading", { name: "Listas de Exercício", level: 1 }),
      ).toBeVisible();
      await page.waitForTimeout(300);
      const exercisesListsAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(exercisesListsAudit.violations),
      ).toEqual([]);

      // 4. Cursos (/admin/ensino/cursos): Construtor de Cursos e ciclo completo
      await page.goto("/pt/admin/ensino/cursos");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Cursos", level: 1 })).toBeVisible();
      // Abre formulário de Novo curso, valida entrada em Reais (R$), níveis CEFR multiselect,
      // seletor de Condição Comercial (sem parcelamento no curso) e ciclo completo com Lixeira + Restaurar
      await page.getByRole("button", { name: /Novo curso ou produto/ }).click();
      await expect(page.locator("main").getByRole("button", { name: "Cancelar" })).toHaveCount(1);
      await expect(page.locator("main form").getByRole("button", { name: "Salvar alterações" })).toBeVisible();
      await expect(page.locator("#prod-installments")).toHaveCount(0);
      await expect(page.locator("#prod-commercial-rule")).toBeVisible();
      // Item 2 da homologação: sem opção "Herdar…" e condição padrão já pré-selecionada
      const commercialRuleSelect = page.locator("#prod-commercial-rule");
      await expect(commercialRuleSelect.locator('option[value=""]')).toHaveCount(0);
      await expect(commercialRuleSelect).not.toContainText("Herdar");
      await expect(commercialRuleSelect.locator("option:checked")).toContainText(
        "Padrão da escola",
      );

      // Seleciona A1 e A2 no multiselect CEFR
      const cefrGroup = page.locator("#prod-cefr-levels");
      await cefrGroup.getByRole("button", { name: "A1", exact: true }).click();
      await cefrGroup.getByRole("button", { name: "A2", exact: true }).click();
      await expect(cefrGroup.getByText("A1–A2")).toBeVisible();

      await expect(page.getByLabel("Valor (R$)")).toHaveValue("297,00");
      await page.getByLabel("Valor (R$)").fill("abc");
      await page.getByLabel("Valor (R$)").blur();
      await expect(page.locator("#prod-price-error")).toBeVisible();
      await page.getByLabel("Valor (R$)").fill("349,5");
      await page.getByLabel("Valor (R$)").blur();
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("349,50");
      await expect(page.locator("#prod-price-error")).toBeHidden();

      const uniqueCourseTitle = `Curso E2E Ciclo ${Date.now()}`;
      const editedCourseTitle = `${uniqueCourseTitle} Editado`;
      await page.locator("#prod-title-input").fill(uniqueCourseTitle);
      await page.locator("#prod-subtitle-input").fill("Curso temporário criado no teste E2E.");
      await page.locator("main form").getByRole("button", { name: "Salvar alterações" }).click();

      const createdCard = page.locator("main article", { hasText: uniqueCourseTitle });
      await expect(createdCard).toBeVisible();
      await expect(createdCard).toContainText("A1–A2");

      // Editar curso criado
      await createdCard.getByRole("button", { name: "Editar" }).click();
      await expect(page.locator("main").getByRole("button", { name: "Cancelar" })).toHaveCount(1);
      await page.locator("#prod-title-input").fill(editedCourseTitle);
      await page.getByLabel("Valor (R$)").fill("199,90");
      await page.locator("main form").getByRole("button", { name: "Salvar alterações" }).click();

      const editedCard = page.locator("main article", { hasText: editedCourseTitle });
      await expect(editedCard).toBeVisible();
      await expect(editedCard).toContainText("199,90");

      // Pausar -> Arquivar -> Reativar -> Soft Delete -> Lixeira -> Restaurar -> Soft Delete final
      await editedCard.getByRole("button", { name: "Pausar" }).click();
      await expect(editedCard.getByText("Pausado", { exact: true })).toBeVisible();
      await expect(editedCard.getByRole("button", { name: "Reativar" })).toBeVisible();

      await editedCard.getByRole("button", { name: "Arquivar" }).click();
      await expect(editedCard.getByText("Arquivado", { exact: true })).toBeVisible();
      await expect(editedCard.getByRole("button", { name: "Arquivar" })).toBeHidden();

      await editedCard.getByRole("button", { name: "Reativar" }).click();
      await expect(editedCard.getByText("Ativo", { exact: true })).toBeVisible();
      await expect(editedCard.getByRole("button", { name: "Pausar" })).toBeVisible();

      await editedCard.getByRole("button", { name: /Excluir/ }).click();
      await editedCard.getByRole("button", { name: "Confirmar" }).click();
      await expect(editedCard).toBeHidden();

      // Abre Lixeira, confirma presença do curso excluído e restaura
      await page.getByRole("button", { name: /^Lixeira/ }).click();
      const trashedCard = page.locator("main article", { hasText: editedCourseTitle });
      await expect(trashedCard).toBeVisible();
      await trashedCard.getByRole("button", { name: "Restaurar" }).click();
      await expect(trashedCard).toBeHidden();

      // Volta aos ativos e remove o curso de teste (soft delete) para deixar base limpa
      await page.getByRole("button", { name: "Voltar aos ativos" }).click();
      await expect(editedCard).toBeVisible();
      await editedCard.getByRole("button", { name: /Excluir/ }).click();
      await editedCard.getByRole("button", { name: "Confirmar" }).click();
      await expect(editedCard).toBeHidden();
      const coursesAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(coursesAudit.violations),
      ).toEqual([]);

      const manageCourseBtn = page.getByRole("button", { name: /Gerenciar grade e turmas/ }).first();
      if ((await manageCourseBtn.count()) > 0) {
        await manageCourseBtn.click();
        await page.waitForTimeout(300);
        await expect(page.getByRole("button", { name: /Fechar painel|Voltar/ }).first()).toBeVisible();
        const builderAudit = await new AxeBuilder({ page }).analyze();
        expect(
          blockingAxeViolations(builderAudit.violations),
        ).toEqual([]);
        await page.getByRole("button", { name: /Fechar painel|Voltar/ }).first().click();
      }

      await page.goto("/pt/admin/ensino/correcoes");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Correções", level: 1 })).toBeVisible();
      await page.waitForTimeout(300);
      await expect(
        page
          .getByRole("heading", { name: /Respostas Dissertativas de Exercícios/ })
          .or(page.getByText("Nenhuma tarefa enviada até o momento.")),
      ).toBeVisible();
      const submissionsAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(submissionsAudit.violations),
      ).toEqual([]);

      // 5. Comercial: Condições Comerciais, Campanhas e Cupons (páginas canônicas)
      await page.goto("/pt/admin/comercial/condicoes");
      await waitForStreamedPage(page);
      // O streaming do Next mantém o fallback + conteúdo em `<div hidden>` por instantes;
      // aguarda o DOM estabilizar (1 <main>) antes de consultar textos (evita duplicata transitória).
      await expect(page.locator("main")).toHaveCount(1);
      await expect(
        page.getByRole("heading", { name: "Condições Comerciais", level: 1 }),
      ).toBeVisible();
      // Aba Condições Comerciais (padrão da escola presente + criar -> excluir -> Lixeira -> restaurar -> excluir)
      await expect(page.getByText("Padrão da escola", { exact: true })).toBeVisible();
      // Condição Padrão da Escola não pode ser excluída nem desmarcada ao editar
      const defaultRuleCard = page.locator("main article", {
        hasText: "Condição Padrão da Escola",
      });
      await expect(defaultRuleCard).toBeVisible();
      await expect(defaultRuleCard.getByRole("button", { name: /Excluir/ })).toHaveCount(0);
      await defaultRuleCard.getByRole("button", { name: "Editar" }).click();
      const ruleIsDefaultCheckbox = page.locator("#rule-is-default");
      await expect(ruleIsDefaultCheckbox).toBeChecked();
      await expect(ruleIsDefaultCheckbox).toBeDisabled();
      await expect(page.locator("#rule-is-default-hint")).toBeVisible();
      await page.locator("main").getByRole("button", { name: "Cancelar" }).click();
      await expect(ruleIsDefaultCheckbox).toHaveCount(0);
      const uniqueRuleName = `Regra E2E ${Date.now()}`;
      await page.getByRole("button", { name: /Nova condição comercial/ }).click();
      await page.locator("#rule-name").fill(uniqueRuleName);
      await page.locator("#rule-min-installment").fill("45,00");
      await page.locator("#rule-pix-discount").fill("8");
      await page.locator("main form").getByRole("button", { name: "Salvar alterações" }).click();
      const ruleCard = page.locator("main article", { hasText: uniqueRuleName });
      await expect(ruleCard).toBeVisible();
      await expect(ruleCard).toContainText("Pix -8%");
      await ruleCard.getByRole("button", { name: /Excluir/ }).click();
      await ruleCard.getByRole("button", { name: "Confirmar" }).click();
      await expect(ruleCard).toBeHidden();
      await page.getByRole("button", { name: /^Lixeira/ }).click();
      await expect(ruleCard).toBeVisible();
      await ruleCard.getByRole("button", { name: "Restaurar" }).click();
      await page.getByRole("button", { name: "Voltar aos ativos" }).click();
      await expect(ruleCard).toBeVisible();
      await ruleCard.getByRole("button", { name: /Excluir/ }).click();
      await ruleCard.getByRole("button", { name: "Confirmar" }).click();
      await expect(ruleCard).toBeHidden();

      // Campanhas (/admin/comercial/campanhas)
      await page.goto("/pt/admin/comercial/campanhas");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Campanhas", level: 1 })).toBeVisible();
      const uniqueCampName = `Campanha E2E ${Date.now()}`;
      await page.getByRole("button", { name: /Nova campanha/ }).click();
      await page.locator("#camp-name").fill(uniqueCampName);
      await page.locator("#camp-badge-pt").fill("Semana Italiana");
      await page.locator("main form").getByRole("button", { name: "Salvar alterações" }).click();
      const campCard = page.locator("main article", { hasText: uniqueCampName });
      await expect(campCard).toBeVisible();
      await campCard.getByRole("button", { name: /Excluir/ }).click();
      await campCard.getByRole("button", { name: "Confirmar" }).click();
      await expect(campCard).toBeHidden();

      // Cupons (/admin/comercial/cupons — Reais R$ + flag acumulável)
      await page.goto("/pt/admin/comercial/cupons");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Cupons", level: 1 })).toBeVisible();
      await page.getByRole("button", { name: /Novo cupom/ }).click();
      await expect(page.locator("#coupon-stackable")).toBeVisible();
      await page.getByLabel("Tipo de desconto").selectOption("FIXED_CENTS");
      await expect(page.getByLabel("Valor do desconto (R$)")).toBeVisible();
      await page.getByLabel("Valor do desconto (R$)").fill("25,5");
      await page.getByLabel("Valor do desconto (R$)").blur();
      await expect(page.getByLabel("Valor do desconto (R$)")).toHaveValue("25,50");
      await page.locator("main").getByRole("button", { name: "Cancelar" }).click();
      const commercialAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(commercialAudit.violations),
      ).toEqual([]);

      // 5b. Produtos (/admin/comercial/produtos — casca comercial da entidade vendável, Fase 4)
      await page.goto("/pt/admin/comercial/produtos");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Produtos", level: 1 })).toBeVisible();
      await page.getByRole("button", { name: /Novo produto/ }).click();
      await expect(page.getByLabel("Entidade vendável")).toBeVisible();
      await expect(page.locator("main form").getByRole("button", { name: "Salvar alterações" })).toBeVisible();
      await page.locator("main").getByRole("button", { name: "Cancelar" }).click();
      const productsAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(productsAudit.violations)).toEqual([]);

      // 5c. Leads (/admin/comercial/leads — kanban: criar lead, anotar histórico e excluir)
      await page.goto("/pt/admin/comercial/leads");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Leads", level: 1 })).toBeVisible();
      // Issue #143 (UX-01): o kanban rola dentro do próprio quadro — a página não pode estourar
      // horizontalmente em 1280 nem em 1600.
      // Spec: docs/specs/0002-ux-01-kanban-leads-overflow.md — FR-001 / FR-002
      for (const width of [1280, 1600] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(250);
        const overflowMetrics = await page.evaluate(() => {
          const board = document.querySelector<HTMLElement>(
            '[role="region"][aria-label="Kanban de leads por etapa"]',
          );
          const style = board ? getComputedStyle(board) : null;
          return {
            docScrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            boardOverflowX: style?.overflowX ?? "",
            boardOverscrollX: style?.overscrollBehaviorX ?? "",
            boardPosition: style?.position ?? "",
          };
        });
        expect(overflowMetrics.docScrollWidth).toBeLessThanOrEqual(overflowMetrics.innerWidth);
        expect(overflowMetrics.boardOverflowX).toBe("auto");
        expect(overflowMetrics.boardOverscrollX).toBe("contain");
        expect(overflowMetrics.boardPosition).toBe("relative");
      }
      await page.setViewportSize({ width: 1280, height: 720 });
      const uniqueLeadName = `Lead E2E ${Date.now()}`;
      await page.locator("main").getByRole("button", { name: "Novo lead" }).first().click();
      await page.getByLabel("Nome completo").fill(uniqueLeadName);
      await page.getByLabel("Como conheceu").fill("Instagram");
      await page.locator("main form").getByRole("button", { name: "Salvar lead" }).click();
      const leadCard = page.locator("main article", { hasText: uniqueLeadName });
      await expect(leadCard).toBeVisible();
      await leadCard.getByRole("button", { name: `Abrir detalhes de ${uniqueLeadName}` }).click();
      const leadDrawer = page.locator("dialog[open]");
      await expect(leadDrawer).toBeVisible();
      await leadDrawer.getByLabel("Nova anotação").fill("Ligação: pediu proposta.");
      await leadDrawer.getByRole("button", { name: "Adicionar anotação" }).click();
      await expect(leadDrawer.getByText("Ligação: pediu proposta.")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      const leadsAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(leadsAudit.violations)).toEqual([]);

      // 5d. Newsletter (Fase 5): formulário público /pt/newsletter → inscrição PENDING →
      // painel /admin/site/newsletter lista o inscrito com status "Pendente" + export CSV
      const newsletterEmail = `newsletter-e2e-${Date.now()}@juliapontes.test`;
      await page.goto("/pt/newsletter");
      await waitForStreamedPage(page);
      await expect(
        page.getByRole("heading", { name: "Cartas de Italiano e Português", level: 1 }),
      ).toBeVisible();
      await page.getByLabel("Seu e-mail").fill(newsletterEmail);
      await page.getByRole("button", { name: "Quero receber" }).click();
      await expect(page.getByText("Quase lá!")).toBeVisible();
      const newsletterPublicAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(newsletterPublicAudit.violations)).toEqual([]);

      await page.goto("/pt/admin/site/newsletter");
      await waitForStreamedPage(page);
      await expect(page.getByRole("heading", { name: "Newsletter", level: 1 })).toBeVisible();
      const newsletterRow = page.getByRole("row", { name: new RegExp(newsletterEmail) });
      await expect(newsletterRow).toBeVisible();
      await expect(newsletterRow.getByText("Pendente")).toBeVisible();
      await expect(page.getByRole("link", { name: /Exportar CSV/ })).toBeVisible();
      const newsletterAdminAudit = await new AxeBuilder({ page }).analyze();
      expect(blockingAxeViolations(newsletterAdminAudit.violations)).toEqual([]);

      // 6. Aulas 101 (/admin/ensino/aulas-101)
      await page.goto("/pt/admin/ensino/aulas-101");
      await waitForStreamedPage(page);
      await expect(page.locator("main h1, h1").first()).toBeVisible();
      const scheduleAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(scheduleAudit.violations),
      ).toEqual([]);

      // 7. Hub Modular de Integrações (6 cards + SideDrawer)
      await page.goto("/pt/admin/integracoes");
      await expect(
        page.getByRole("heading", { name: "Tutor de Idiomas", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Bancos de Imagens", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("heading", { name: "Salas Zoom" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Google Agenda" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Pagamentos Asaas" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Envio de E-mails" })).toBeVisible();

      // Issue #139: o bloco duplicado "Chaves de bancos de imagens gratuitos (opcional)" não
      // aparece na página — as chaves vivem só no drawer do card "Bancos de Imagens".
      await expect(
        page.getByText("Chaves de bancos de imagens gratuitos (opcional)"),
      ).toHaveCount(0);
      await expect(page.locator("#stock-provider-select")).toHaveCount(0);

      const integrationsAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(integrationsAudit.violations),
      ).toEqual([]);

      await page.getByRole("heading", { name: "Tutor de Idiomas", exact: true }).click();
      await expect(page.locator("dialog[open]")).toBeVisible();
      await page.waitForTimeout(350);
      const drawerAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(drawerAudit.violations),
      ).toEqual([]);

      // Issue #43: SegmentedControl do drawer com acento secundário ("Base de estudos do Tutor") em Escuro/Sépia
      const drawer = page.locator("dialog[open]");
      await drawer.getByRole("radio", { name: /Base de estudos do Tutor/ }).click();
      await expect(drawer.getByRole("radio", { name: /Base de estudos do Tutor/ })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expectAxeCleanInThemes(page);
      await drawer.getByRole("radio", { name: /Provedores e preferências/ }).click();
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);

      // Issue #139: o card "Bancos de Imagens" abre o drawer com o formulário do hub (variant
      // "hub"), único lugar onde as chaves são gerenciadas em /admin/integracoes.
      await page.getByRole("heading", { name: "Bancos de Imagens", exact: true }).click();
      const mediaDrawer = page.locator("dialog[open]");
      await expect(mediaDrawer).toBeVisible();
      await expect(mediaDrawer.locator("#hub-media-provider")).toBeVisible();
      await expect(page.locator("#stock-provider-select")).toHaveCount(0);
      await expect(
        page.getByText("Chaves de bancos de imagens gratuitos (opcional)"),
      ).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);

      // 8. Configurações › Gerais (redirect v3 de /admin/configuracoes → /admin/gerais)
      await page.goto("/pt/admin/configuracoes");
      await waitForStreamedPage(page);
      await expect(page).toHaveURL(/\/pt\/admin\/gerais$/u);
      await expect(page.getByRole("heading", { name: "Gerais", level: 1 })).toBeVisible();
      const settingsAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(settingsAudit.violations),
      ).toEqual([]);

      // 9. Área Gratuita unificada (/pt/gratis)
      await page.goto("/pt/gratis");
      // Issue #150 (UX-13): no site público (mesmo fluxo, ainda sem `jp_consent`) o banner de
      // consentimento continua visível — a supressão vale só para /admin/**.
      // Spec: docs/specs/0011-ux-13-banner-cookies-admin.md — FR-001 / FR-003
      await expect(
        page.getByRole("complementary", { name: /Aviso de privacidade/ }),
      ).toBeVisible();
      await expect(page.getByRole("link", { name: "Materiais", exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Artigos", exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Cursos", exact: true })).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Exercícios e Quizzes", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("link", { name: "Todas as disciplinas" })).toBeVisible();
      await expect(page.getByRole("link", { name: "A1", exact: true })).toBeVisible();
      const gratisOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(gratisOverflow).toBe(false);
      const gratisAudit = await new AxeBuilder({ page }).analyze();
      expect(
        blockingAxeViolations(gratisAudit.violations),
      ).toEqual([]);

      // 9b. Usuários do admin (item 5 do PO): lista mostra o admin logado
      await page.goto("/pt/admin/usuarios");
      await expect(page.getByRole("heading", { name: "Usuários do admin" }).first()).toBeVisible();
      await expect(page.getByRole("row", { name: /Júlia Admin Teste/ })).toBeVisible();
      // O drawer mobile (fechado) vem antes do rail no DOM (spec 0017) → escopa o nome visível ao aside.
      await expect(page.locator("aside").getByText("Júlia Admin Teste").first()).toBeVisible();

      // 10. Logout do Estúdio (item 1 do PO + Fase B4): "Sair" mora no drawer de perfil
      await page.goto("/pt/admin");
      await expect(page.getByRole("heading", { name: "Painel de Gestão" })).toBeVisible();
      await page.locator("aside").getByRole("button", { name: /Júlia Admin Teste/ }).click();
      const logoutDrawer = page.locator("dialog[open]");
      await expect(logoutDrawer).toBeVisible();
      await logoutDrawer.getByRole("button", { name: "Sair" }).click();
      await expect(page).toHaveURL(/\/pt\/entrar/);
      await page.goto("/pt/admin");
      await expect(page).toHaveURL(/\/pt\/entrar/);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      if (pool) {
        await pool.query(
          "DELETE FROM products WHERE id IN (SELECT product_id FROM product_translations WHERE title LIKE 'Curso E2E Ciclo%')",
        );
        await pool.query("DELETE FROM commercial_rules WHERE name LIKE 'Regra E2E %'");
        await pool.query("DELETE FROM offer_campaigns WHERE name LIKE 'Campanha E2E %'");
        await pool.query("DELETE FROM leads WHERE name LIKE 'Lead E2E %'");
        await pool.query("DELETE FROM newsletter_subscribers WHERE email LIKE 'newsletter-e2e-%'");
        await pool.query("DELETE FROM contact_messages WHERE email = $1", [contactEmail]);
        await pool.end();
      }
      await cleanupE2eTestUser(uniqueEmail);
    }
  });
});
