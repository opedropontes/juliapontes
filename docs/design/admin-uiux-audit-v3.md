# Auditoria de UI/UX — Estúdio Administrativo (v3)

> **Escopo:** apenas o Estúdio Administrativo — rotas `/admin/**` e componentes `src/components/admin/**`. Site público e Área do Aluno **fora** (decisão do PO, 30/12/2026).
>
> **Data:** 2026-12-30 · **Autora:** @ui-ux · **Base:** `main` em `fa71cb2` · **Benchmark:** [`admin-uiux-benchmark.md`](./admin-uiux-benchmark.md) (@pesquisador, 13 temas, checklist)
>
> **Regra do plano:** hipótese sem evidência (medida ou screenshot) **não** vira achado. Nesta etapa não foi alterado nenhum código de produção — só a spec de captura `tests/e2e/admin-uiux-screens.spec.ts` (opt-in) e `.gitignore`.
>
> **Artefatos de evidência (locais, gitignored):** `docs/design/audit-shots/` — 68 PNGs (34 rotas × 1600/1280) + `axe.json` (102 varreduras) + `metrics.json` (68 medições) + `states.json`, `form-widths.json`, `rail-collapsed-1600.png`, `form-course-1600.png`, `form-campaign-1600.png`. Regenerar: `UIUX_SHOTS=1 npx playwright test tests/e2e/admin-uiux-screens.spec.ts --project=chromium`.

---

## 0. Pré-requisitos do ambiente de auditoria (achado de processo, não de UI)

Rodar o e2e local exige **três** coisas que não estavam documentadas juntas no plano:

1. Postgres do repositório no ar (`docker ps` → `juliapontes-postgres-1`, 127.0.0.1:5432);
2. `DATABASE_URL` **exportada no processo do Playwright** (não basta o `.env.local`: `tests/e2e/admin-studio.spec.ts:43` lê `process.env.DATABASE_URL` e, sem ela, `pool = null` → o `UPDATE users SET role='ADMIN'` não roda e o teste falha em `Acesso restrito`);
3. `ASAAS_API_BASE_URL=https://api-sandbox.asaas.com/v3` exportada (registro responde "Configuração do sistema incompleta." — já registrado em `docs/handoffs/go-live-02-paginas-institucionais.md:45`).

```bash
export $(grep -E '^DATABASE_URL=' .env.local | sed 's/\r$//')
export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3"
npx playwright test tests/e2e/admin-studio.spec.ts --project=chromium   # 1 passed (44.7s)
```

---

## 1. Resumo executivo

- **A base é sólida em acessibilidade automatizada:** 102 varreduras axe (34 rotas × 3 temas, viewport 1600) → **0 violações**; 4 guardas unitárias de design/contraste/a11y → **31/31 verdes**; e2e `admin-studio` (axe em 3 temas + fluxos) → **verde**. Foco visível é `2px outline + 2px offset` em todo o Estúdio (`globals.css:521`).
- **A tipografia está exatamente no contrato do DS:** 0 usos de `text-xs/sm/lg/xl`, 0 `text-[...]` literal; apenas `text-meta` (12), `text-body` (14), `text-block` (18) e `text-section` (28) visíveis. O 16px que aparece em 3 rotas é **falso positivo** (elementos `visually-hidden` + o glifo `✦` de Aulas ao Vivo).
- **O problema não é o token, é a geometria:** sem `max-width` no `<main>` (1620px em 1920, 2260px em 2560), alturas de controle com **11 valores** (18–48px), densidade de tabela com **5 alturas** (36/40/56/62/66), **473 meios-passos** de espaçamento em 86 de 133 arquivos, e um kanban que estoura a página inteira (1773px em qualquer viewport).
- **Navegação é o ponto mais frágil:** grupo **Ensino com 11 itens**, menu com **34 itens abertos por padrão** (1961px de altura, 713px visíveis → 62% exige scroll) e, colapsado, 34 ícones sem rótulo de grupo.
- **Carregamento é o pior buraco de estado:** atrasei a resposta RSC em 2,5s — a tela fica **congelada sem nenhum indicador** (0 `role=status`, 0 `progressbar`, 0 `aria-busy`, 0 skeleton, em 12/12 amostras). O DS §7.1 exige barra de 2px após 150ms; o teste não existe e o componente também não.
- **H6 (contraste de `text-meta`) foi refutada:** `--admin-text-muted` mede **6,02–8,30:1** nos 3 temas. O contraste que falha é **outro**: `--admin-border` em **1,13–1,47:1** (mínimo 3:1 para limite de componente, WCAG 1.4.11) — e é a única borda dos inputs.
- **Duplicação de copy em 4 telas** (Formações, Módulos, Relatórios, Aulas ao Vivo) — a mesma chave i18n é renderizada como subtítulo da página **e** como parágrafo do painel.
- **Vazamento de enum cru na UI:** `/admin/ensino/aulas-101` › Reservas mostra `CANCELED_BY_STUDENT` e `RESCHEDULED`.

### Top 10 (maior severidade × impacto)

| # | ID | Sev | Achado (1 linha) |
|---|----|-----|------------------|
| 1 | UX-01 | **P1** | Kanban de Leads estoura a página: `scrollWidth 1773` em 1280 **e** 1600 (última coluna cortada) |
| 2 | UX-02 | **P1** | Ensino com 11 itens, 34 itens abertos por padrão, rail com 62% do menu fora da dobra |
| 3 | UX-03 | **P1** | `--admin-border` 1,13–1,47:1 (< 3:1) é a única borda de input/select no Estúdio |
| 4 | UX-04 | **P1** | Alturas de controle: 11 valores distintos (18, 28, 30, 32, 34, 36, 38, 40, 42, 44, 48) |
| 5 | UX-05 | **P1** | Densidade de tabela: 36px (Registro) × 62–66px (Usuários/Clientes/Cupons) × 40px (Relatórios) |
| 6 | UX-06 | **P1** | Enum cru na UI: `CANCELED_BY_STUDENT`, `RESCHEDULED` em Aulas 101 › Reservas |
| 7 | UX-07 | **P1** | Navegação sem feedback: 2,5s de RSC atrasado = UI congelada, zero indicadores (DS §7.1) |
| 8 | UX-08 | **P1** | `<main>` sem `max-width`: 1500px@1800 · 1620px@1920 · 2260px@2560 (DS: até 1480px) |
| 9 | UX-09 | **P2** | Subtítulo duplicado em 4 telas (Formações, Módulos, Relatórios, Aulas ao Vivo) |
| 10 | UX-11 | **P2** | 5 rotas com alvos clicáveis < 24px (BulkCheckbox 16×16, pills 16px, linhas 22px) |

---

## 2. Hipóteses do plano — confirmadas ou refutadas

| Hip. | Veredito | Evidência decisiva |
|------|----------|--------------------|
| **H1** Ensino com 11 itens (> 7±2) | ✅ **Confirmada** | `admin-nav.ts:115-131` (11 itens) · `NAV_EXPANDED`: 4/11/5/5/3/6 = 34 itens, `scrollHeight 1961` vs `clientHeight 713` · rail colapsado: `1733` vs `677`, `headingsVisible: 0` · `rail-collapsed-1600.png` |
| **H2** `<main>` sem max-width | ✅ **Confirmada, com nuance** | Único `max-w` do frame: `AdminStudioFrame.tsx:667` (um `<p>`). Medido: 1140@1440 · **1300@1600 · 980@1280** (conforme benchmark 1280–1440) · 1500@1800 · 1620@1920 · 2260@2560 → só viola a partir de ~1780px |
| **H3** Estados do rail (76px) | ✅ **Confirmada em parte** | 76px > faixa 56–72; colapsado: 34 links, `aria-label` ok (bom), mas tooltip só por `title` (não aparece no foco por teclado) e **nenhum rótulo de grupo**; item ativo = `bg accent` + `on-accent` 11,62:1 (conforme 6e) |
| **H4** Densidade de tabelas | ✅ **Confirmada** | `tableRows`: 36 (registro-atividades) · 40 (relatórios/aulas-101) · 56 (pedidos) · 62 (clientes/cupons) · 66 (usuários). Sticky header: **7/7 tabelas** ✅. Números: `text-right + tabular-nums` em `ReportsSalesTable` ✅ |
| **H5** Meios-passos de espaçamento | ✅ **Confirmada (com número)** | 473 ocorrências em 86/133 arquivos: `py-2.5` 93 · `gap-1.5` 89 · `py-0.5` 69 · `px-2.5` 60 · `py-1.5` 35 · `space-y-1.5` 24 · `mt-0.5` 19 · `gap-2.5` 17 · … |
| **H6** Contraste de `text-meta` nos 3 temas | ❌ **Refutada** | `--admin-text-muted`: 6,02 (bg claro) / 6,09 (sépia) / 8,30 (escuro) — todos ≥ 4,5:1. `muted/85%` (cabeçalho de grupo) = 4,72/4,90/5,83. axe 102/102 sem `color-contrast`. **Achado vizinho real:** bordas 1,13–1,47:1 (UX-03) |
| **H7** Consistência de estados | ✅ **Confirmada** | Empty: 30 arquivos usam `EmptyStateCard`, mas **só Mídia** tem CTA dentro do bloco (UX-10). Error: `ErrorRetryCallout` em todas as páginas de dados ✅. Loading: **sem skeleton** em nenhuma lista (só `MediaLibraryModal:401`) e **sem indicador de rota** (UX-07) |

---

## 3. Tabela completa de achados (`UX-NN`)

Severidade conforme o plano: **P0** = ilegível/impede uso/axe bloqueante · **P1** = fora do DS ou inconsistência visível entre telas equivalentes · **P2** = polimento.

| ID | Sev | Tela / componente | Evidência | Regra (benchmark §) | Recomendação | Critério de aceite |
|---|---|---|---|---|---|---|
| UX-01 | P1 | `/admin/comercial/leads` (kanban) | `metrics.json`: `hasPageOverflowX=true`, `docScrollWidth=1773` em **1280 e 1600**; `comercial-leads-1280.png` tem 1773px de largura (4ª coluna "Cl…" cortada) | §13j (nunca `overflow-x` na página); §12c (scroll só dentro do painel) | Envolver o kanban em `overflow-x:auto` + `min-w-0` na coluna flex; largura mínima de coluna 240px; `overscroll-behavior: contain` | `metrics.hasPageOverflowX === false` nas 34 rotas em 1280 e 1600; e2e `document.documentElement.scrollWidth <= innerWidth` em `/admin/comercial/leads` |
| UX-02 | P1 | Sidebar — grupos (34 itens) | `admin-nav.ts:115-131` (Ensino 11) · `NAV_EXPANDED`: `scrollHeight 1961 / clientHeight 713`, grupos 4-11-5-5-3-6 · `EMPTY_COLLAPSED_GROUPS` (`AdminStudioFrame.tsx:172`) = todos abertos no 1º acesso | §6 (≤7 itens/grupo; total ≤15–20); §6c (default = só o grupo ativo aberto) | Dividir Ensino em **Conteúdo** (Formações, Cursos, Módulos, Aulas, Material de Apoio) · **Avaliações** (Quiz/Lista, Perguntas, Correções, Comentários) · **Ao Vivo** (Aulas 101, Aulas ao Vivo); abrir por padrão apenas o grupo da rota ativa | Teste unitário em `admin-nav`: todo grupo ≤ 7 itens; e2e: no 1º acesso (localStorage vazio) só 1 grupo `aria-expanded="true"`; rail sem scroll interno em 1280×800 |
| UX-03 | P1 | Bordas interativas — `.jp-input`, cards, botões ghost | Calculado dos tokens: `--admin-border` vs `--admin-surface` = **1,28** (claro) / **1,47** (sépia) / **1,32** (escuro); `globals.css:86-98` e `559-565`: input tem só essa borda 1px sobre superfície da mesma cor | §5b e §11c (WCAG 2.2 SC 1.4.11: não-texto ≥ 3:1) | Criar `--admin-border-strong` medido ≥3:1 nos 3 temas e aplicá-lo **só** a limites de componente (input, select, checkbox, paginação, botão ghost); manter o hairline em separadores decorativos | `theme-contrast.test.ts` cobre o novo token com ≥3:1 nos 3 temas; inputs passam a usá-lo; axe continua verde |
| UX-04 | P1 | Controles de todo o Estúdio | 147 usos de `h-[NNpx]/min-h-[NNpx]` com **11 alturas**: 32 (29×), 34 (22×), 36 (15×), 38 (20×), 40 (20×), 44 (22×), 48 (3×), 18, 28, 30, 42. Ex.: `AdminPagination.tsx` `h-[34px]`/`min-h-[34px]`; `globals.css:118` `.jp-toolbar-select{height:38px}`; `AdminListToolbar.tsx` `h-[38px]` | §2 (32/40/48); §1 (passos 4/8/…/40) | Colapsar em **3 alturas** (32 sm · 40 md padrão · 44/48 lg e navegação/touch); 34/36/38 → 32 ou 40; usar classe compartilhada em vez de número mágico | Guarda `tests/unit/admin-uiux-guard.test.ts`: falha se `h-[..]/min-h-[..]` fora de {32,40,44,48} em `src/components/admin/**`; suíte e2e verde |
| UX-05 | P1 | Tabelas (`jp-table-wrap`) | `metrics.json tableRows`: 36 (registro-atividades 8 linhas) · 40 (relatórios, aulas-101) · 56 (pedidos) · 62 (clientes, cupons) · 66 (usuários); sticky header **7/7** ✅ | §2c (comfortable 40–48; compact 32–36 opcional); §7 | Padronizar célula `py-2.5` (≈40px) como padrão e `py-1.5` (≈36px) só em variante compacta explícita; cabeçalho 48px | Métrica: 100% das tabelas com row height ∈ [40,48] (ou marcadas `data-density="compact"`); `metrics.json` regerado como prova |
| UX-06 | P1 | `/admin/ensino/aulas-101` › aba Reservas | `ensino-aulas-101-1600.png`: coluna Status mostra `CANCELED_BY_STUDENT` e `RESCHEDULED`; `ScheduleBookingsPanel.tsx:125-133` cai em `: {item.status}` para status fora de {CONFIRMED, COMPLETED, CANCELLED, NO_SHOW} | §13 (anti-padrões: jargão técnico na UI); DS §1.5 (zero sigla/código de engenharia na UI) | Mapear **todos** os status do enum para chaves i18n (`adminStudio.enums.bookingStatus.*`), com fallback humano ("Cancelada pelo aluno", "Remarcada") e sem exibir o código | e2e: `/admin/ensino/aulas-101` não contém `/[A-Z]+_[A-Z_]+/` no texto da tabela; cobertura de todos os membros do enum no mapa |
| UX-07 | P1 | Navegação entre rotas do Estúdio | `states.json navStall`: RSC atrasado 2,5s → 12/12 amostras com `statusRole 0 · progressbar 0 · ariaBusy 0 · skeletons 0`, `h1` continua o da rota anterior. Não existe `src/app/[locale]/admin/loading.tsx` nem barra de progresso (`grep` vazio); o `loading.tsx` do `[locale]` só vale para a 1ª carga | §16 (loading: skeleton); DS §7.1 (barra 2px após 150ms) | Criar `admin/loading.tsx` com esqueleto **na forma do shell** (rail + topbar + 3–5 linhas de tabela) e um indicador 2px no topo em transição de rota | e2e com rota atrasada: existe `[role="status"]` + indicador visível durante a espera; axe verde; screenshot de regressão |
| UX-08 | P1 | `<main>` do Estúdio | `AdminStudioFrame.tsx:675-681` sem `max-w`; medido: 1140@1440 · 1300@1600 · 1500@1800 · **1620@1920** · **2260@2560** | DS §5 ("fluido até **1480px**"); benchmark §3 (1280–1440) | `max-w-[1480px]` na coluna de conteúdo (mantendo o rail sticky); o rail continua a 240/76px | Guarda: `main` com `max-width` ≤1480; métrica em 1920 → `mainWidth 1480`; nenhuma regressão em 1280/1600 |
| UX-09 | P2 | Formações, Módulos, Relatórios, Aulas ao Vivo | `formacoes-1600.png` e `relatorios-1600.png` mostram a mesma frase 2×; `page.tsx:83` + `FormationsPanel.tsx:275`; `page.tsx:83` + `ModulesPanel.tsx:267`; `CommercialReportsPanel.tsx:166`; `aulas-ao-vivo/page.tsx:41-44` duplica **título e corpo** | §13 (anti-padrões) + DS §6 (hierarquia por tipografia, sem repetição) | Remover o parágrafo do painel (a chave já é o `subtitle` do shell) e, em Aulas ao Vivo, deixar só o `EmptyStateCard` | e2e: o texto do subtítulo ocorre **1×** por página nas 4 rotas |
| UX-10 | P2 | Estados vazios das listas | `formacoes-1600.png`, `site-paginas-1600.png`, `site-newsletter-1600.png` sem CTA no bloco × `site-midia-1600.png` com "Adicionar mídia" dentro; `EmptyStateCard.tsx` já tem a prop `action` | §7f (empty = ilustração + texto + **CTA**) | Passar a ação primária ao `EmptyStateCard` em toda lista (Formações, Páginas, Newsletter, Módulos, Leads, Cupons, Campanhas…) | Guarda/e2e: `EmptyStateCard` sem `action` em lista com CTA de página falha o teste |
| UX-11 | P2 | Alvos < 24px (5 rotas) | `metrics.json smallTargets`: `/admin/mensagens` 2× (BulkCheckbox **16×16**, `BulkCheckbox.tsx:44 h-4 w-4`), `/admin/whatsapp-contato` 1× (input 16×16), `/admin/comercial/cupons` 1× (53×16), `/admin/configuracoes/taxonomia` 2× (44×16, 57×16), `/admin/ensino/perguntas` 3× (linhas 22px) | §2b/§11b (WCAG 2.2 SC 2.5.8: 24×24; exceção de espaçamento) | Envolver o checkbox em `<label>` com área ≥32×32; pills/links com `min-h-[24px]`+`py-1`; linhas clicáveis ≥32px | `metrics.smallTargets.length === 0` nas 34 rotas |
| UX-12 | P2 | Busca/filtro das listas | `states.json searchInFlight` (API 2,5s atrasada): `ariaBusy 0 · statusRole 0 · skeletons 0 · spinner 0`, linhas antigas na tela; `NewsletterPanel.tsx:222-226` só marca `aria-busy` | §16 (loading skeleton 3–5 linhas) + §7f | Renderizar 3–5 linhas `jp-skeleton` (ou escurecer a tabela com `aria-busy` + `role=status`) enquanto a página/filtro carrega | e2e com API atrasada: existe skeleton ou `aria-busy="true"` + anúncio; sem CLS visível |
| UX-13 | P2 | Banner de cookies dentro do Estúdio | Presente em **34/34** screenshots (`complementary "Aviso de privacidade…"`), sobrepondo a última linha da tabela; em Leads ele "quebra" porque a página estoura (UX-01) | §9c (overlays não bloqueiam); DS §7.3 | Não renderizar o banner em `/admin/**` (ferramenta interna, só cookies essenciais) ou ancorá-lo sem sobrepor conteúdo | e2e: nenhum `complementary` de cookies em `/admin/**`; decisão do PO registrada |
| UX-14 | P2 | Rail colapsado (76px) | `RAIL_COLLAPSED`: `asideWidth 76`, 35 links, `headingsVisible 0`, tooltip só `title` (`AdminStudioFrame.tsx:323`), `rail-collapsed-1600.png` | §6d (56–72px; **tooltip** em hover/focus); §6f (ícone + label) | Reduzir para 72px; usar o `HelpTooltip`/popover já existente no DS para tooltip acessível (hover **e** foco); separadores de grupo visíveis | e2e: hover/foco em item do rail expõe `role="tooltip"`; largura 72px |
| UX-15 | P2 | Hierarquia de títulos de seção | `relatorios-1600.png` e `site-newsletter-1600.png`: h2/h3 de seção em `text-meta` 12px (ex.: "Receita por produtos", títulos das tabelas) idênticos a rótulos/metadados; `ReportsSalesTable.tsx:47` `h3.text-meta` | §4 (4–6 níveis, título ≠ caption) | Títulos de seção em `text-block` (18px) ou `text-body font-semibold`; `text-meta` fica só para rótulo/eyebrow | Revisão visual + guarda simples: nenhum `h2/h3` com `text-meta` em `src/components/admin/**` |
| UX-16 | P2 | Raios do Estúdio | 38 `rounded-sm` + 24 `rounded-md` em `src/components/admin` (ex.: `AdminPagination.tsx` botões `rounded-md`, `AdminBreadcrumb.tsx:37` `rounded-sm`, `AdminStudioFrame.tsx:555` `rounded-md`); DS §5 define `rounded-control`/`rounded-card`/`rounded-bento` para o Estúdio; `bg-white/20` literal em 2 pontos (`AdminStudioFrame.tsx:345`, `SegmentedControl.tsx`) | DS §5 (raios tokenizados) + §5d (cor de marca) | Trocar por `rounded-control`; substituir `bg-white/20` por token (`--admin-on-accent/20`) | Guarda: em `src/components/admin/**` só {control, card, bento, pill}; zero `bg-white*` |
| UX-17 | P2 | Espaçamento (base 8px / micro 4px) | **473** meios-passos em 86/133 arquivos: `py-2.5` 93 (10px), `gap-1.5` 89 (6px), `py-0.5` 69 (2px), `px-2.5` 60, `py-1.5` 35, `space-y-1.5` 24, `mt-0.5` 19, `gap-2.5` 17, … | §1 (passos 4/8/12/16/20/24/32/40); DS §5 (base 8px, 4px em micro) | Definir allowlist {1,2,3,4,5,6,8,10} (=4–40px) e migrar por **ratchet** (guarda com contagem que só pode cair), começando por tabelas e botões (`py-2.5`/`px-2.5`) | `tests/unit/admin-uiux-guard.test.ts` com baseline 473 e decremento obrigatório; sem regressão de densidade nas screenshots |
| UX-18 | P2 | Formulário de curso (inline) | `form-widths.json`: `#prod-subtitle-input` **1216px** (≈166ch) sobre form de 1298px; `#camp-override-rule` 600px (82ch); os demais campos 395px (≈54ch ✅) | §8b (campo 50–75ch, max 480px) | `max-w-[560px]` no campo de subtítulo (ou textarea de 3 linhas, 100% de uma coluna) | Medição: todo `input/textarea` de texto ≤ 75ch; e2e/medida em `metrics` |
| UX-19 | P2 | Painel do Dia — KPI "Resumo do Mês" | `admin-1600.png`: `R$ 2.008,00` + "4 pedidos pagos · 3 alunos · 4 artigos", sem Δ nem período explícito (só o título); Relatórios já tem Δ (`relatorios-1600.png`) | §13h (todo KPI: label + valor + Δ + período) | Exibir `período` + variação vs. mês anterior (o dado já existe em `CommercialReportsPanel`) | KPI do dashboard mostra Δ e período; snapshot/e2e |
| UX-20 | P2 | Aulas ao Vivo — estado "Em construção" | `ensino-aulas-ao-vivo-1600.png`: ícone é o glifo de texto `✦` (`aulas-ao-vivo/page.tsx:44`), não um ícone Lucide | DS §1.5 (ícones Lucide 16/20, nunca emoji/glifo) | Usar ícone Lucide coerente (ex.: `Radio`/`Video`) via `NavIcon`/`EmptyStateCard` | Revisão visual; nenhum glifo decorativo em `EmptyStateCard` |
| UX-21 | P2 | `EntityDetailTabs` (Formações/Cursos/Módulos/Aulas) | `EntityDetailTabs.tsx:58-76`: `SegmentedControl` (`role="radiogroup"`) + `<div role="tabpanel">` sem `tablist`/`tab` (só `MediaLibraryModal.tsx:291-317` usa o padrão APG completo) | §11d (ARIA em tabs: `tablist`/`tab`/`tabpanel` + `aria-selected`) | Ou assumir o padrão radiogroup (trocar `role="tabpanel"` por `<section aria-label>`) ou migrar para `tablist/tab` com setas/Home/End | axe verde + teste a11y: nenhum `role="tabpanel"` fora de `tablist`; teclado continua funcionando |
| UX-22 | P2 | `text-meta` a 85% no hover do cabeçalho de grupo | Cálculo: `muted/85 %` sobre `--admin-surface-muted` = **4,49:1** no tema claro (`AdminStudioFrame.tsx:375`); sobre surface = 4,72 (ok) | §8 (WCAG 1.4.3 AA 4,5:1) | Remover o `/85` (usar token cheio) ou clarear o token em 1 passo | Contraste ≥4,5:1 no teste de tema; axe verde |
| UX-23 | P2 | Toasts — auto-dismiss sem pausa | `AdminToast.tsx:196` agenda `setTimeout(…, 5000)` incondicional; `grep` por `hover`/`focus-within`/`pause` no toast e no `globals.css` → nenhum | DS §7.3 ("pausando automaticamente em `hover` e `focus-within`") | Pausar o timer em `mouseenter`/`focusin` do card e retomar em `mouseleave`/`focusout` | Teste com timers falsos: hover/foco inibe o dismiss; e2e: toast com foco dentro permanece > 6s |

---

## 4. Checklist do benchmark (conferência item a item)

> **Nota sobre o benchmark:** o documento anuncia "Checklist de Auditoria Objetivo (**20 itens**)" mas a tabela tem **28 linhas** (`#1`–`#28`). Auditei as 28; sugiro ao @pesquisador corrigir o título ou renumerar. "Como usar" pede ✅/❌/⚠️ por item.

| # | Item | Resultado | Evidência curta |
|---|------|-----------|-----------------|
| 1 | Escala de espaçamento 4px | ❌ | 473 meios-passos (2/6/10/14px) — UX-17 |
| 2 | Densidade com opção (seletor) | ❌ (não existe) | Sem seletor comfortable/compact; para 1–3 admins, sugiro declarar "densidade fixa" no DS em vez de construir seletor |
| 3 | Altura de controles ≥40px (md) | ⚠️ | 40px existe (20 usos) mas convive com 18–48px — UX-04 |
| 4 | Target size WCAG 2.5.8 | ⚠️ | 5 rotas com 16–22px; exceção de espaçamento provável em parte — UX-11 |
| 5 | Row height 40–48 + header 48 sticky | ⚠️ | sticky **7/7 ✅**; alturas 36/40/56/62/66 — UX-05 |
| 6 | Max-width 1280–1440 | ❌ | 1620@1920, 2260@2560 — UX-08 |
| 7 | Hierarquia 4–6 níveis + 3 pesos | ✅ | 4 tamanhos (12/14/18/28), pesos 400/500/600; ressalva UX-15 |
| 8 | Contraste AA + não-texto 3:1 nos 3 temas | ⚠️ | Texto ✅ (6,02–8,30); **bordas ❌ 1,13–1,47** — UX-03; axe 102/102 |
| 9 | Tokens contextuais dark (sem hex literal) | ✅ | `tokens.css:200-250` (3 blocos); 0 hex em componente (só `bg-white/20` ×2 — UX-16) |
| 10 | Cor de marca só em ações/estados | ✅ | accent em item ativo, primário, foco; não em superfície de card |
| 11 | Sidebar ≤7/grupo, ≤2 níveis, rail 56–72 | ❌ | Ensino 11; 34 abertos; rail 76 — UX-02, UX-14 |
| 12 | Item ativo com indicador 3:1 | ✅ | `bg accent` + `on-accent` 11,62:1 (claro) + `font-medium` |
| 13 | Breadcrumbs em profundidade ≥2 | ✅ | `AdminBreadcrumb` no frame, `nav aria-label`, `aria-current` |
| 14 | Tabelas: sticky + números à direita | ✅ | 7/7 sticky; `text-right tabular-nums` (`ReportsSalesTable.tsx:60-100`) |
| 15 | Seleção em lote + toolbar | ✅ | `BulkCheckbox`/`BulkActionsBar` (Mensagens etc.), contador + ações |
| 16 | Estados empty/loading/error | ⚠️ | empty ✅/sem CTA (UX-10); error ✅ `ErrorRetryCallout`; **loading ❌** (UX-07/12) |
| 17 | Formulários: label acima + 50–75ch | ⚠️ | labels acima ✅; 395px≈54ch ✅; 1 campo 1216px ❌ (UX-18) |
| 18 | Erro inline com ARIA | ✅ | `.jp-input[aria-invalid]` + `.jp-field-error` (`globals.css:104-158`); e2e prova `aria-invalid` + `#editor-excerpt-error` |
| 19 | Overlays: focus trap + Esc + restore | ✅ | `<dialog>` nativo (`SideDrawer`, drawer mobile, modais) com `onCancel`; e2e Esc fecha |
| 20 | Toasts: top-right, 4–6s, polite, ≤3 | ⚠️ **conflito documentado** | DS §7.3 manda **inferior-direito**; o Estúdio segue o DS (5s, ≤3, `aria-live=polite`) — não é defeito, é divergência benchmark × DS; falta pausa em hover/foco (UX-23) |
| 21 | KPIs 4/2/1 + label+valor+Δ | ⚠️ | grade 4 ✅ (Newsletter); Δ nos Relatórios ✅; dashboard sem Δ (UX-19) |
| 22 | Cartões: borda 1px + padding 16–24 + gap 16 | ✅ | `.jp-bento-card` (1px + `--admin-shadow`), `p-4`/`p-5` (16/20px), `gap-5` |
| 23 | Foco visível 2px + 3:1 + não obscurecido | ✅ | `.jp-admin-studio :focus-visible` 2px + offset 2px (`globals.css:521`); accent ≥7,67:1 |
| 24 | ARIA em tabs/accordion/menu | ⚠️ | Accordion ✅ (`aria-expanded`/`aria-controls`, e2e); tabs de entidade com `tabpanel` órfão — UX-21 |
| 25 | `prefers-reduced-motion` | ✅ | animações sob `@media (prefers-reduced-motion: no-preference)` (`globals.css:631`) |
| 26 | Breakpoints 1280/1024/768 + sidebar | ✅ | `lg:flex` (≥1024 rail fixo) + hambúrguer `<dialog>` <1024; e2e mobile verde |
| 27 | Tabelas mobile: scroll + sticky cols | ⚠️ | `jp-table-wrap` com `overflow:auto` ✅; coluna fixa ❌ (não avaliado em mobile nesta etapa) |
| 28 | Sem anti-padrões críticos | ❌ | overflow de página (UX-01), sem progresso (UX-07), enum cru (UX-06) |

**Placar:** ✅ 10 · ⚠️ 12 · ❌ 6 (dos 28).

---

## 5. Conformidades verificadas (não mexer)

1. **Acessibilidade automatizada limpa:** `axe.json` — 34 rotas × 3 temas = 102 varreduras, **0 violações** (inclusive `color-contrast`).
2. **Guardas de design verdes:** `design-tokens-guard`, `design-color`, `theme-contrast`, `a11y-residual-guard` → **31/31**.
3. **Tipografia no contrato:** 0 `text-xs/sm/base/lg/xl`; 0 `text-[…]` literal; `text-meta` 854 · `text-body` 54 · `text-section` 10.
4. **Foco visível:** 2px solid accent + offset 2px global no Estúdio.
5. **Foco/Esc/restore em overlay:** `<dialog>` nativo em drawer de perfil, drawer mobile, `SideDrawer` e `MediaLibraryModal`.
6. **Toasts:** `aria-live="polite"` + anúncio dedicado, máx. 3, 5s (erro persistente), botão de fechar 44×44, `popover="manual"` que se esconde quando há `dialog[open]`.
7. **Breadcrumb + `aria-current="page"`** em todas as rotas; `h1` único em 34/34 (medido).
8. **Tabelas:** `caption` (visualmente oculto), `<th scope="col">`, header sticky (7/7), `region` com `tabindex=0` para scroll por teclado, números `text-right tabular-nums`.
9. **Toolbar de lista unificada** (`AdminListToolbar`) em 23 componentes; paginação unificada (`AdminPagination`) em 20.
10. **Item ativo da navegação** com contraste 11,62:1 (claro) / 10,77 (sépia) / 8,42 (escuro).
11. **Estados de erro de dados:** `ErrorRetryCallout` + `role="alert"` + "Tentar novamente" em todas as páginas que buscam dados.
12. **`prefers-reduced-motion`** respeitado; `forced-colors` tratado em cards, drawer e toast.
13. **Seleção em lote acessível:** `indeterminate` via ref + `aria-label` por linha/cabeçalho.

---

## 6. Apêndice A — Inventário mecânico (T1.1, comandos e saídas)

```text
# a) tamanhos de texto fora dos tokens — esperado vazio
$ grep -rEoh '\btext-(xs|sm|base|lg|xl|[2-9]xl)\b' src/components/admin | sort | uniq -c
(vazio)

# b) text-[...] literais fora de var(--...) — esperado vazio
$ grep -rEoh 'text-\[[^]]+\]' src/components/admin | grep -v 'var(--' | sort | uniq -c
(vazio)

# c) meios-passos de espaçamento — 473 ocorrências em 86/133 arquivos
$ grep -rEoh '\b(gap|p|px|py|pt|pb|pl|pr|m|mt|mb|ml|mr|space-y|space-x)-(0\.5|1\.5|2\.5|3\.5)\b' src/components/admin | sort | uniq -c | sort -rn | head -8
    93 py-2.5 / 89 gap-1.5 / 69 py-0.5 / 60 px-2.5 / 35 py-1.5 / 24 space-y-1.5 / 19 mt-0.5 / 17 gap-2.5

# d) itens de navegação
$ grep -c 'item("' src/components/admin/admin-nav.ts
38            # 38 chamadas (34 ADMIN + 4 EDITOR); ADMIN = 4/11/5/5/3/6 = 34

# e) max-width no frame do admin
$ grep -n "max-w" src/components/admin/ui/AdminStudioFrame.tsx
667: <p className="max-w-[72ch] … text-body …">     # só o subtítulo (modo foco)

# f) guardas de design/contraste/a11y
$ npx vitest run tests/unit/design-tokens-guard.test.ts tests/unit/design-color.test.ts tests/unit/theme-contrast.test.ts tests/unit/a11y-residual-guard.test.ts
Test Files 4 passed (4) · Tests 31 passed (31) · Duration 1.19s

# g) axe de tela representativa (3 temas + fluxos)
$ npx playwright test tests/e2e/admin-studio.spec.ts --project=chromium
ok 1 … (44.7s) → 1 passed
```

**Complementos medidos nesta auditoria** (não estavam no plano):

```text
alturas de controle      : 147 ocorrências, 11 valores (18,28,30,32,34,36,38,40,42,44,48)
row height de tabela     : 36 (8×), 40 (7×), 56 (6×), 62 (4×), 66 (3×) · sticky 7/7
largura do <main>        : 1140@1440 · 1300@1600 · 980@1280 · 1500@1800 · 1620@1920 · 2260@2560
overflow horizontal      : só /admin/comercial/leads (scrollWidth 1773 em 1280 e 1600)
menu (expandido)         : 34 itens, scrollHeight 1961 / clientHeight 713 (62% fora da dobra)
menu (colapsado 76px)    : 35 links, 0 cabeçalhos de grupo, scrollHeight 1733 / 677
alvos < 24px             : 5 rotas (mensagens 2, perguntas 3, cupons 1, whatsapp 1, taxonomia 2)
fontes visíveis          : 12 / 14 / 18 / 28 px (16px só em visually-hidden + glifo ✦)
contraste (calculado)    : muted 6,02/6,09/8,30 · text 14,83/13,18/15,74 · accent 11,62/10,77/8,42
                           border 1,28/1,47/1,32 (❌ <3:1) · muted@85% s/ surface-muted 4,49 (claro)
estado de navegação      : 2,5s RSC atrasado → 0 indicadores em 12/12 amostras
busca com API atrasada   : aria-busy 0 · status 0 · skeleton 0 · spinner 0
campos de formulário     : 395px (≈54ch) padrão · 1 campo 1216px (≈166ch) · 1 de 600px
```

**Walkthrough heurístico (T1.3) — o que foi lido e visto:** `AdminStudioFrame.tsx`, `admin-nav.ts`, `admin-nav-accordion.ts`, `AdminProfileMenu.tsx`, `AdminStudioShell.tsx`; os 25 arquivos de `src/components/admin/ui/*`; `globals.css` (§jp-admin/jp-bento/jp-table-wrap/jp-input/toasts/diálogos); `tokens.css` (blocos dos 3 temas); e `docs/design/design-system.md` §§1–9. Telas por padrão: **dashboard** (`/admin`), **lista com filtros + paginação** (Artigos, Cursos, Quizzes, Newsletter, Usuários, Registro de Atividades), **tabela com números** (Relatórios), **formulário** (Novo curso, Nova campanha, Gerais), **agenda** (`/admin/agenda`), **abas** (Aparência `?tab=`, Taxonomia), **hub de integrações**, **kanban** (Leads), **estado vazio** (Formações, Páginas, Mídia, Aulas ao Vivo), e os **estados de loading/empty/error**. Cobertura de estados vazio/carregando/erro avaliada em 3+ telas (Artigos, Newsletter, Formações, Cursos).

---

## 7. Apêndice B — Cobertura de capturas (T1.2)

- Spec opt-in criada: `tests/e2e/admin-uiux-screens.spec.ts` (`test.skip(!process.env.UIUX_SHOTS, …)`), reutiliza o cadastro + promoção a ADMIN + 2FA do `admin-studio.spec.ts`.
- Execução: `34 rotas × {1600×900, 1280×800}` → **68 PNGs** (`fullPage`, largura 1600/1280) + **102** varreduras axe (34 × claro/escuro/sépia) + **68** medições de layout. `failures.json` = `[]`.
- Extras gerados para evidência: `rail-collapsed-1600.png`, `form-course-1600.png`, `form-campaign-1600.png`, `state-loading-search-1600.png`, `states.json`, `form-widths.json`.
- `docs/design/audit-shots/` adicionado ao `.gitignore`.
- **Não** capturado (limitação declarada): viewport mobile (fora do escopo declarado), estados de drawer/detalhe aberto (só a rota de entrada), tema escuro em imagem (só em número via axe).

---

## 8. Propostas agrupadas por tema + estimativa

| Tema | Achados | Tipo de card | Estimativa (@dev, TDD) |
|------|---------|--------------|------------------------|
| **T-A · Kanban sem estouro** | UX-01 | fix + guarda | 0,5 dia |
| **T-B · Navegação (grupos ≤7, default, rail)** | UX-02, UX-14 | **spec SDD + Gate 1** (muda estrutura de menu) | 2,5–3 dias (spec 0,5 + testes 0,5 + impl 1,5) |
| **T-C · Geometria de controle e densidade** | UX-04, UX-05, UX-17 | fix + guarda `admin-uiux-guard` (ratchet) | 2 dias (3 cards pequenos) |
| **T-D · Largura e formulários** | UX-08, UX-18 | fix + guarda | 0,5 dia |
| **T-E · Contraste de borda** | UX-03 (+UX-22) | fix + `theme-contrast` | 0,5–1 dia (precisa medir token novo nos 3 temas) |
| **T-F · Estados (loading/empty/erro)** | UX-07, UX-10, UX-12 | fix + `admin/loading.tsx` | 1,5 dia |
| **T-G · Copy e enums** | UX-06, UX-09, UX-20 | fix + e2e | 0,5 dia |
| **T-H · a11y fina (tabs, alvos, hierarquia)** | UX-11, UX-13, UX-15, UX-16, UX-19, UX-21, UX-22, UX-23 | fix (1 card cada) | 2 dias |
| **Docs** | este relatório + benchmark | card `docs` (T2.0) | 0,25 dia |

**Ordem sugerida:** T-A → T-E → T-D → T-G → T-F → T-C → T-H → T-B (o T-B é o único que muda comportamento e pede Gate 1 do PO).

---

## 9. Validação desta entrega

```bash
# 1. inventário (T1.1) — reproduz o Apêndice A
grep -rEoh '\btext-(xs|sm|base|lg|xl|[2-9]xl)\b' src/components/admin | wc -l        # 0
grep -c 'item("' src/components/admin/admin-nav.ts                                 # 38
grep -n "max-w" src/components/admin/ui/AdminStudioFrame.tsx                       # só L667

# 2. guardas
npx vitest run tests/unit/design-tokens-guard.test.ts tests/unit/design-color.test.ts \
  tests/unit/theme-contrast.test.ts tests/unit/a11y-residual-guard.test.ts         # 31 passed

# 3. axe (T1.1 g)
export $(grep -E '^DATABASE_URL=' .env.local | sed 's/\r$//')
export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3"
npx playwright test tests/e2e/admin-studio.spec.ts --project=chromium              # 1 passed (44.7s)

# 4. capturas + axe 3 temas + métricas (T1.2)
UIUX_SHOTS=1 npx playwright test tests/e2e/admin-uiux-screens.spec.ts --project=chromium
ls docs/design/audit-shots | wc -l                                                 # 71 arquivos (68 PNG + 3 JSON)
python - <<'PY'
import json;print(len(json.load(open('docs/design/audit-shots/axe.json'))))        # 102
PY
```

**Roteiro de validação manual (5 min):**
1. Abrir `/pt/admin/comercial/leads` em 1280 → barra de rolagem **horizontal da página** e 4ª coluna cortada (UX-01).
2. Em `/pt/admin`, olhar a barra lateral: rolar até o fim → "Aulas ao Vivo" só aparece após scroll (UX-02). Colapsar → 34 ícones sem rótulo de grupo (UX-14).
3. Em `/pt/admin/ensino/aulas-101` › Reservas → status `CANCELED_BY_STUDENT` (UX-06).
4. Em `/pt/admin/ensino/formacoes` → a frase do subtítulo aparece **duas vezes** (UX-09).
5. Em `/pt/admin`, com DevTools → rede lenta → clicar em "Cursos": nada indica carregamento (UX-07).
6. Janela em 1920 → o conteúdo passa de 1480px e os cards esticam (UX-08).
7. `/pt/admin/site/newsletter` → KPIs ok, mas o estado vazio não tem botão dentro do bloco (UX-10).

---

## 10. Accuracy Score e regras aplicadas

**Accuracy Score: 92 / 100.** O que falta para 100:
- Não medi o **mobile** (≤768) nem o comportamento do rail em 1024–1279 (fora do escopo declarado nesta etapa; benchmark item 27 ficou ⚠️).
- Não abri drawers/detalhes de entidade para auditar o padrão de abas por tela (UX-21 saiu de código + axe, não de screenshot de estado aberto).
- O item 20 do benchmark (toast top-right) **conflita** com o DS §7.3 (inferior-direito): registrei como divergência documentada, não como defeito — decisão final é do PO.

**Regras aplicadas:** escopo cirúrgico (só `/admin/**`; nenhum código de produção alterado; só a spec opt-in + `.gitignore`); hipótese sem evidência não vira achado (H6 **refutada** e relatada como tal); WCAG 2.2 AA com contraste **calculado dos tokens** + axe nos 3 temas; Design System como fonte única de tokens; honestidade sobre limite de medição (mobile não auditado); entrega com roteiro de validação manual + Accuracy Score; sem tocar labels/Projects do GitHub.
