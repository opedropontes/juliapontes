---
feature: "UX-08/UX-18: Largura máxima do <main> e dos campos de formulário inline do Estúdio"
issue: "#146"
status: implemented
risco: baixo
---

# UX-08 / UX-18 — Largura do `<main>` e campos de formulário inline

## Contexto e intenção
A auditoria de UI/UX v3 (`docs/design/admin-uiux-audit-v3.md` §3) mediu que a coluna de conteúdo
do Estúdio não tem largura máxima: `<main>` mede **1500px@1800 · 1620px@1920 · 2260px@2560**
(DS §5: fluido até **1480px**), e os formulários inline esticam campos de texto até a largura
toda — `#prod-subtitle-input` **1216px (≈166ch)**, `#camp-override-rule` **600px (≈82ch)**.
O Estúdio passa a limitar a coluna de conteúdo a 1480px centralizada ao lado do rail e a
limitar todo campo `.jp-input` de formulário inline à largura de leitura de 480px (50–75ch).

## User Scenarios & Testing

### User Story 1 — Conteúdo do Estúdio com largura de leitura em monitores largos (Priority: P1)
Como admin, quero que o conteúdo do Estúdio pare de esticar em monitores de 1800–2560px para
que cards e linhas de texto mantenham proporção de leitura e o olho não precise varrer a tela.

**Acceptance Scenarios**:
1. **Given** a janela em 1920px, **When** abro qualquer rota do Estúdio, **Then** `<main>` mede
   1480px e fica centralizado na área à direita do rail (folgas iguais dos dois lados).
2. **Given** a janela em 1280px ou 1600px (abaixo do teto), **When** abro o Estúdio, **Then**
   `<main>` continua ocupando toda a largura disponível (980px / 1300px) — sem regressão.
3. **Given** a janela em 2560px, **When** abro o Estúdio, **Then** `<main>` mede 1480px (não 2260px).
4. **Given** o rail lateral, **When** a coluna de conteúdo é limitada, **Then** o rail continua
   `sticky` com 240px (expandido) / 76px (colapsado) e o contêiner externo segue com 100% da viewport.

### User Story 2 — Campos de formulário inline com largura de leitura (Priority: P2)
Como admin, quero preencher campos de texto de formulários inline com largura confortável
(50–75ch) para não perder a linha ao digitar títulos, slugs, resumos e seletores longos.

**Acceptance Scenarios**:
1. **Given** o formulário inline "Novo curso ou produto" em 1600px e 1920px, **When** o abro,
   **Then** `#prod-title-input`, `#prod-slug-input` e `#prod-subtitle-input` medem ≤ 480px e
   ≤ 75ch cada (o subtítulo deixa de medir 1216px/1536px).
2. **Given** o formulário inline "Nova campanha", **When** o abro, **Then** o select
   `#camp-override-rule` mede ≤ 480px (não 600px/760px) e o restante dos campos ≤ 75ch.
3. **Given** o formulário inline "Novo material de apoio" e "Nova formação", **When** o abro,
   **Then** os campos `.jp-input` também respeitam o teto de 480px.
4. **Given** um campo com largura própria menor (`w-auto`, `w-[72px]`, `max-w-[170px]`),
   **When** renderizado dentro de um formulário inline, **Then** ele mantém a sua largura.

## Requirements
- **FR-001**: a coluna de conteúdo do Estúdio (`AdminStudioFrame`, que envolve `<header>` e
  `<main id="conteudo-principal">`) MUST limitar a largura a `1480px` (`max-w-[1480px]`) e ficar
  centralizada na área ao lado do rail (`mx-auto`), mantendo o rail `sticky` em 240/76px e o
  contêiner externo em 100% da viewport.
- **FR-002**: o CSS do Estúdio (`src/app/globals.css`) MUST limitar todo `.jp-input` dentro de
  formulário inline (`AdminInlineFormPanel`, classe `jp-inline-form`) a `max-width: 480px`
  (50–75ch; benchmark §8b) — inputs, selects e textareas — sem afetar campos com utilitário de
  largura própria (`w-auto`, `max-w-[…]`) nem campos fora de formulário inline.
- **FR-003**: em viewports de 1600px e 1920px, todo `.jp-input` visível dos formulários inline de
  curso, material de apoio, campanha e formação MUST medir ≤ 480px e ≤ 75ch (medido no browser
  com o avanço de `"0"` da fonte computada); em especial `#prod-subtitle-input` e
  `#camp-override-rule` deixam de medir 1216px/600px (1600) e 1536px/760px (1920).

## Success Criteria
- **SC-001**: métrica real no browser — `mainWidth` = 1480 em 1800/1920/2560, 980 em 1280 e 1300
  em 1600; em 1920 a folga entre o rail e `<main>` é igual à folga entre `<main>` e a borda da
  viewport (±1px); rail 240; nenhum overflow horizontal.
- **SC-002**: guarda unitária (`tests/unit/admin-width-guard.test.ts`) + e2e
  (`tests/e2e/admin-width.spec.ts`) verdes; `admin-studio` (axe nos 3 temas) sem regressão;
  `npx vitest run`, `npm run lint`, `npm run typecheck` e `npm run build` verdes.

## Edge Cases & Errors
- Viewport menor que o teto + rail (ex.: 1280, 1440): a coluna ocupa toda a largura disponível;
  `max-width` não impede encolher (`width: 100%` + `max-width`).
- Modo Estúdio Expandido (`focusMode`, rail 76px): a coluna também respeita os 1480px.
- Campo com largura própria (`w-auto`, `w-[72px]`, `max-w-[170px]`): o utilitário vence a regra
  em `@layer components` e a largura própria é preservada.
- Select com opções longas (`#camp-override-rule`): trunca dentro dos 480px, sem scroll
  horizontal da página.
- Mobile (< 640px): campo continua 100% da coluna (≤ 480px), sem overflow.

## Constraints
- Sem novas dependências; sem mudança de API/contrato; i18n, tokens e raios inalterados;
  guardas existentes (design tokens, i18n, a11y, modularity) e axe continuam verdes.

## Out of Scope
- Campos fora de `AdminInlineFormPanel` (drawers, modais, editor de artigos, filtros de toolbar
  já limitados por `.jp-toolbar-select`).
- Redesenhar grids/colunas dos formulários (as colunas continuam como estão; limita-se a largura
  do controle).
- Largura do rail (UX-14) e `<main>` das áreas públicas / Área do Aluno.

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/admin-width-guard.test.ts` |
| FR-001 | e2e | `tests/e2e/admin-width.spec.ts` |
| FR-002 | unit | `tests/unit/admin-width-guard.test.ts` |
| FR-003 | e2e | `tests/e2e/admin-width.spec.ts` |

> Cada arquivo de teste começa com `// Spec: docs/specs/0004-ux-08-ux-18-largura-main-campos.md`;
> cada teste cita `// FR-###` e descreve comportamento.

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: `max-w` no `<main>` ou na coluna que o envolve? → resolvida: na coluna
  de conteúdo (`<header>` + `<main>`), com `mx-auto`, para o título/breadcrumb ficarem alinhados
  ao `<main>`; o `<main>` resultante mede ≤1480px (1480 em 1920).
- [x] NEEDS CLARIFICATION: `max-w-[560px]` (coluna de recomendação da auditoria) ou 480px
  (benchmark §8b e critério da issue "50–75ch / ~480px")? → resolvida: **480px** — 480px =
  57ch em `text-body` (14px) e 67ch em `text-meta` (12px), dentro de 50–75ch em qualquer medição;
  560px passaria de 75ch pela régua da auditoria (7,32px/ch).
- [x] NEEDS CLARIFICATION: só os dois campos medidos ou uma regra geral para formulários inline?
  → resolvida: regra geral no `AdminInlineFormPanel` (`.jp-inline-form .jp-input` ≤ 480px), que
  cobre `#prod-subtitle-input`, `#prod-title-input`/`#prod-slug-input` (passariam de 75ch em
  1920), `#camp-override-rule`, o bloco de material de apoio e os demais formulários inline.
