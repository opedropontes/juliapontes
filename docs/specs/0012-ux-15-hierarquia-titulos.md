---
feature: "UX-15: Hierarquia de títulos de seção no Estúdio Administrativo"
issue: "#150"
status: implemented
risco: baixo
---

# UX-15 — Hierarquia de títulos de seção do Estúdio (título ≠ rótulo)

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3, UX-15) encontrou **16 `<h3>` de
seção em `text-meta` (12px, o mesmo tamanho de rótulos, chips e metadados)** em 9 componentes do
Estúdio — ex.: "Receita por produto" (`ReportsSalesTable.tsx:40`), "Curva ABC"
(`ReportsAbcTable.tsx:59`), série temporal (`ReportsRevenueChart.tsx:39`), tabela de cohorts
(`ReportsSubscriptionsSummary.tsx:119`), títulos das seções dos editores de Ensino e as rubricas
`uppercase` dos drawers de Cliente e Lead. O resultado é um título de seção visualmente idêntico a
uma legenda (o §4 do benchmark exige 4–6 níveis e **título ≠ caption**). O conserto moves esses
`h3` para a escala tipográfica do DS — `text-body font-semibold` (14px/22px, IBM Plex Sans), o
mesmo nível das seções irmãs já existentes nos relatórios ("Visão geral", "Assinaturas") e em
`AppearancePalettePanel`/`CoursesLessonsPanel` — e **reserva `text-meta` para rubricas, rótulos,
metadados e captions**. A escada tipográfica do Estúdio passa a ser: `h1` `text-section` (28px) →
`h2` `text-block`/`text-reading` (18px) → `h3` de seção `text-body font-semibold` (14px) →
rótulo/caption `text-meta` (12px).

## User Scenarios & Testing

### User Story 1 — Distinguir título de seção de rótulo no primeiro olhar (Priority: P2)
Como admin, quero que os títulos de seção das tabelas, cards e drawers do Estúdio tenham tamanho e
peso acima dos rótulos e metadados, para escanear a página e saber onde cada seção começa.

**Acceptance Scenarios**:
1. **Given** `/pt/admin/relatorios`, **When** inspeciono os títulos das seções ("Série temporal",
   "Receita por produto", "Curva ABC", "Cohorts" e "Visão geral"/"Assinaturas"), **Then** todo
   `h2`/`h3` tem fonte computada ≥ 14px (`text-body font-semibold`) — nenhum em `text-meta` 12px.
2. **Given** o drawer de Cliente (`/pt/admin/comercial/clientes`) ou o drawer de Lead
   (`/pt/admin/comercial/leads`), **When** abro o detalhe, **Then** os títulos de seção (Perfil,
   Acesso, Concessão, Pedidos; Dados pessoais, Origem, Status, Histórico, Converter) são
   `text-body font-semibold text-[var(--admin-text)]` — sem `uppercase`, `tracking-*` nem cor
   muted que os façam parecer eyebrow.
3. **Given** `/pt/admin/ensino/formacoes`, `/pt/admin/ensino/modulos` ou o cadastro de módulo,
   **When** abro a aba que renderiza os editores de vínculo ("Cursos da formação", "Cursos do
   módulo", "Aulas do módulo"), **Then** o `h3` de cada `<section>` é `text-body font-semibold`
   (14px) e a contagem de vínculos à direita continua em `text-meta`.
4. **Given** um componente novo em `src/components/admin/**` com `<h2 className="text-meta …">`
   ou `<h3 className="text-body …">` substituído por `<h3 className="text-meta …">`, **When** rodo
   `npx vitest run tests/unit/admin-heading-hierarchy-guard.test.ts`, **Then** a guarda falha
   apontando `arquivo:linha` e o `className` infrator.
5. **Given** `UIUX_SHOTS=1 npx playwright test tests/e2e/admin-uiux-screens.spec.ts --project=chromium`,
   **When** a auditoria mede as 34 rotas em 1600 e 1280, **Then** `metrics.json` tem
   `metaHeadings: []` em todas as medições (antes: 4 em `/admin/relatorios` — série temporal,
   receita por produto, curva ABC e cohorts).
6. **Given** `npx playwright test tests/e2e/admin-commercial.spec.ts --project=chromium`,
   **When** a rota `/pt/admin/relatorios` termina de carregar os relatórios, **Then** todo `h2`/`h3`
   dentro de `<main>` tem `font-size` computado ≥ 14px.

## Requirements
- **FR-001**: Nenhuma heading (`h1`–`h6`) visível de `src/components/admin/**` pode usar
  `text-meta`; toda heading visível MUST declarar um token da escala de títulos do DS — `text-body`
  (14px), `text-block` (18px), `text-reading` (18px), `text-section` (28px) ou `text-display`
  (40px). Headings `visually-hidden` (títulos sr-only) ficam isentas de token. A guarda
  `tests/unit/admin-heading-hierarchy-guard.test.ts` MUST reprovar `arquivo:linha` de heading em
  `text-meta` (inclusive em variante, ex.: `md:text-meta`) ou sem token da escala, e MUST varrer
  todas as headings do Estúdio (≥ 50 elementos, incluindo os 9 arquivos corrigidos).
- **FR-002**: Os `h3` de seção dos relatórios (`ReportsSalesTable` — "Receita por produto",
  `ReportsRevenueChart` — série temporal, `ReportsAbcTable` — "Curva ABC" e o cabeçalho da tabela
  de cohorts em `ReportsSubscriptionsSummary`) MUST usar `text-body font-semibold
  text-[var(--admin-text)]` (14px/22px, o mesmo estilo de "Visão geral" e "Assinaturas"),
  preservando título/`aria-label`/link de export CSV e o `caption` sr-only das tabelas.
- **FR-003**: Os `h3` de seção dos editores de Ensino (`FormationCoursesEditor`,
  `ModuleCoursesEditor`, `ModuleLessonsEditor`) MUST usar `text-body font-semibold` (14px),
  preservando o `aria-label` da `<section>`, o `tracking-[-0.01em]` existente e a contagem de
  vínculos em `text-meta`.
- **FR-004**: Os `h3` de seção dos drawers (`ClientDetailDrawer` — Perfil, Acesso, Concessão,
  Pedidos; `LeadDrawer` — Dados pessoais, Origem, Status, Histórico, Converter) MUST usar
  `text-body font-semibold text-[var(--admin-text)]`, **sem** `uppercase`, `tracking-*` nem
  `text-[var(--admin-text-muted)]`; os `id`/`aria-labelledby` de `ClientDetailDrawer` e os rótulos
  i18n das seções MUST permanecer intactos.
- **FR-005**: `docs/design/design-system.md` §3 MUST registrar a regra de hierarquia de títulos de
  seção (`UX-15`): nenhum `h1`–`h6` do Estúdio em `text-meta`; `h3` de seção em `text-body
  font-semibold` (14px); `h1`/`h2` em `text-section`/`text-block`/`text-reading`; `text-meta` só
  para rubricas/rótulos/metadados/captions — e citar a guarda
  `tests/unit/admin-heading-hierarchy-guard.test.ts`.
- **FR-006**: Runtime: `tests/e2e/admin-commercial.spec.ts` MUST asserir que todo `h2`/`h3` de
  `<main>` em `/pt/admin/relatorios` tem `font-size` computado ≥ 14px (lista de infratores vazia),
  e `tests/e2e/admin-uiux-screens.spec.ts` MUST coletar a métrica `metaHeadings` (`main h2, main
  h3` com texto e `font-size` < 14px) no `metrics.json`.

## Success Criteria
- **SC-001**: `tests/unit/admin-heading-hierarchy-guard.test.ts` passa com 0 headings em
  `text-meta`; `npx vitest run`, `npm run lint`, `npm run typecheck`, `npm run build`, a
  integração (0 pulados) e o e2e `admin-commercial` (com a asserção de fonte ≥ 14px) verdes.
- **SC-002**: `UIUX_SHOTS=1` (`tests/e2e/admin-uiux-screens.spec.ts`) regenera `metrics.json` com
  `metaHeadings: []` nas 34 rotas × 2 viewports (4 → 0 em `/admin/relatorios`), `smallTargets` 0,
  `cookieBannerLandmarks` 0, `hasPageOverflowX` 0, `h1Count` 1 em 34/34 e os 102 scans axe em 0
  violações moderate+; `tableRows` ficam na linha de base do `main` (44/48px é do PR #156 de UX-05,
  ainda aberto — não deste card).

## Edge Cases & Errors
- **Headings `visually-hidden`**: o `h1` sr-only do editor de blog (`ContentBlogEditor`) e o `h2`
  sr-only da biblioteca de aulas (`CoursesLessonsPanel`) não declaram token de tipo — a guarda os
  isenta (sr-only nunca é caption visual).
- **Variantes e constantes**: `sm:text-meta`/`md:text-body` contam pelo token base; `className`
  vindo de constante string do próprio arquivo é resolvido como nas demais guardas
  (`admin-target-size-guard`), e expressão não resolvida reprova (força token explícito).
- **`site-newsletter`**: o `NewsletterPanel` não tem `h2`/`h3` — o `h1` "Newsletter" do frame já é
  `text-section` (28px) e os rótulos dos contadores (`Total`, `Confirmados`…) são `<p
  class="text-meta">` (caption de KPI, não heading); ficam como estão.
- **Hierarquia em drawer**: o `h3` de seção (14px) fica abaixo do `h2` do `SideDrawer` (`text-block`
  18px) e acima do corpo em `text-meta` (12px); não há `h4`/`h5`.
- **Fora do escopo**: headings do site público e da Área do Aluno (`StudentTutorClient`,
  `AccountPanelClient`, `CourseWorkspaceClient`) continuam em `text-meta` — não são rotas da
  auditoria v3 do Estúdio.
- **Sem mudança de texto**: nenhuma chave i18n, `aria-label` ou `caption` muda; só `className`.

## Constraints
- Sem dependências novas, sem tokens novos em `docs/design/tokens.css` e sem tocar em
  `src/app/globals.css` ou `docs/specs/` de outros cards.
- Sem espaçamentos novos fora dos já existentes (o ratchet `admin-spacing-guard` de UX-17 segue com
  a baseline intacta) e sem alterar a família tipográfica.
- `docs/specs/estudio-v3-fase-g-area-gratuita.md` (WIP não rastreado de outro card) fica fora do
  stage.

## Out of Scope
- Demais achados da auditoria UX v3 (UX-16, UX-19, UX-21, UX-22, UX-23 — cards T-H4..T-H7) e a
  dívida `DT-11`.
- Site público, Área do Aluno e o Tutor IA (`StudentTutorClient`).
- Redesenhar os cards dos relatórios ou os drawers (só a escala tipográfica do título muda).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/admin-heading-hierarchy-guard.test.ts` |
| FR-002 | unit | `tests/unit/admin-heading-hierarchy-guard.test.ts` |
| FR-003 | unit | `tests/unit/admin-heading-hierarchy-guard.test.ts` |
| FR-004 | unit | `tests/unit/admin-heading-hierarchy-guard.test.ts` |
| FR-005 | unit | `tests/unit/admin-heading-hierarchy-guard.test.ts` |
| FR-006 | e2e | `tests/e2e/admin-commercial.spec.ts` + `tests/e2e/admin-uiux-screens.spec.ts` |

> Cada arquivo de teste começa com `// Spec: docs/specs/0012-ux-15-hierarquia-titulos.md`; cada teste
> cita `// FR-###` e descreve comportamento. A prova de runtime é o e2e `admin-commercial`
> (`h2/h3` ≥ 14px em `/pt/admin/relatorios`) e a auditoria opt-in `UIUX_SHOTS=1` (`metrics.json`
> `metaHeadings`).

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: `text-block` (18px) ou `text-body font-semibold` (14px) para os `h3`
  de seção? → resolvida: `text-body font-semibold` (14px) em todos — é o nível das seções irmãs já
  existentes nos relatórios ("Visão geral", "Assinaturas"), em `AppearancePalettePanel`
  ("Contraste") e em `CoursesLessonsPanel`; `text-block` (18px) segue reservado aos títulos de
  card/painel (`h2`), mantendo a escada `h1` 28 → `h2` 18 → `h3` 14 → rótulo 12.
- [x] NEEDS CLARIFICATION: os `h3` dos drawers são rubricas `uppercase` muted — manter o olhar de
  eyebrow ou virar título? → resolvida: viram título (sentence case) — `text-body font-semibold
  text-[var(--admin-text)]` sem `uppercase`/`tracking-*`/muted, porque o critério da auditoria é
  título ≠ caption; `text-meta` fica só para rótulo/eyebrow.
- [x] NEEDS CLARIFICATION: o escopo inclui as headings em `text-meta` do site público/Área do
  Aluno (`StudentTutorClient`, `AccountPanelClient`, `CourseWorkspaceClient`)? → resolvida: não —
  a auditoria v3 e o critério de aceite são do Estúdio (`src/components/admin/**`); ficam como
  estão.
- [x] NEEDS CLARIFICATION: a auditoria cita `site-newsletter-1600.png` — há `h2`/`h3` em
  `text-meta` na newsletter? → resolvida: não; o `h1` do frame é `text-section` (28px) e os
  rótulos dos KPIs são `<p class="text-meta">` (caption, não heading). A captura ilustra o sintoma
  (título de card confundido com rótulo) e a guarda cobre todas as headings do Estúdio.
