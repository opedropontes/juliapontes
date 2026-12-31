---
feature: "UX-11: Alvos de toque ≥ 24×24 no Estúdio (WCAG 2.5.8)"
issue: "#150"
status: implemented
risco: baixo
---

# UX-11 — Alvos de toque ≥ 24×24 no Estúdio Administrativo (WCAG 2.2 SC 2.5.8)

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3, UX-11) mediu **18 alvos clicáveis
menores que 24px** em 5 das 34 rotas do Estúdio (`metrics.json smallTargets`, 1600 e 1280):
`/admin/mensagens` 2× (`BulkCheckbox` 16×16), `/admin/whatsapp-contato` 1× (checkbox 16×16),
`/admin/comercial/cupons` 1× (`ITALIA10` 53×16), `/admin/configuracoes/taxonomia` 2× (44×16 e 57×16)
e `/admin/ensino/perguntas` 3× (linhas de 22px). São **três controles** que explicam todos os achados:
`BulkCheckbox`, o checkbox nativo do `AdminSettingsClient` e o título clicável `AdminTitleEditButton`
(16px em linhas `text-meta`, 22px em `text-body`). O Estúdio passa a ter **alvo mínimo de 24×24px**
em todo controle de seleção nativo (`<input type="checkbox">`/`radio`) e nos títulos clicáveis —
`h-6 w-6` e `inline-flex min-h-6 min-w-6 items-center` — com guarda que reprova alvos menores.

## User Scenarios & Testing

### User Story 1 — Acertar o alvo com o mouse, o dedo ou o olho (Priority: P2)
Como admin (ou pessoa com tremor/baixa visão), quero que checkboxes, radios e títulos clicáveis
tenham área de acerto de ao menos 24×24px para não errar o clique em telas densas do Estúdio.

**Acceptance Scenarios**:
1. **Given** `/admin/mensagens` com mensagens listadas, **When** inspeciono o checkbox "selecionar
   todos" e o de cada linha, **Then** cada `<input type="checkbox">` mede 24×24px (`h-6 w-6`) e
   continua com `aria-label`, `checked`, `disabled` e `indeterminate` funcionando.
2. **Given** `/admin/whatsapp-contato`, **When** inspeciono o checkbox "botão de WhatsApp
   habilitado", **Then** ele mede 24×24px.
3. **Given** `/admin/comercial/cupons`, `/admin/configuracoes/taxonomia` e
   `/admin/ensino/perguntas`, **When** inspeciono o título clicável de cada item, **Then** o botão
   `AdminTitleEditButton` tem ao menos 24px de altura e 24px de largura (`min-h-6 min-w-6`), com o
   tooltip `Editar: <item>`.
4. **Given** um formulário ou drawer do Estúdio com checkbox/radio nativo (cupom, campanha,
   questão, taxonomia, menu, pré-requisitos, tutor etc.), **When** abro o controle, **Then** o
   `<input>` tem alvo ≥ 24×24.
5. **Given** um componente novo com `<input type="checkbox" className="h-4 w-4">` em
   `src/components/admin/**`, **When** rodo
   `npx vitest run tests/unit/admin-target-size-guard.test.ts`, **Then** a guarda falha apontando
   arquivo e linha.
6. **Given** `UIUX_SHOTS=1 npx playwright test tests/e2e/admin-uiux-screens.spec.ts --project=chromium`,
   **When** a auditoria mede as 34 rotas em 1600 e 1280, **Then** `metrics.json` tem
   `smallTargets: []` em todas as medições (antes: 18 entradas em 5 rotas).

## Requirements
- **FR-001**: `src/components/admin/ui/BulkCheckbox.tsx` MUST renderizar o `<input type="checkbox">`
  com alvo de **24×24px** (`h-6 w-6`), preservando `aria-label`, `checked`, `disabled` e o estado
  `indeterminate` aplicado via ref — zerando os 2 alvos de `/admin/mensagens`.
- **FR-002**: `src/components/admin/ui/AdminTitleEditButton.tsx` MUST renderizar o botão com alvo
  ≥ **24×24px** (`inline-flex min-h-6 min-w-6 max-w-full items-center`), preservando `title`
  (`<prefixo>: <label>`), hover e `focus-visible`; com `disabled` (Lixeira) MUST continuar
  renderizando texto estático sem botão. As rotas `/admin/comercial/cupons`,
  `/admin/configuracoes/taxonomia` e `/admin/ensino/perguntas` MUST deixar de ter alvos < 24px (os
  `className="block truncate"` da taxonomia saem: `inline-flex` não combina com `block`/`truncate`).
- **FR-003**: Todo `<input type="checkbox">` e `<input type="radio">` de `src/components/admin/**`
  MUST ter alvo ≥ **24×24px** — `h-6 w-6` (24px) ou `min-h-6 min-w-6` (ou `h-control-*`/`w-control-*`)
  — incluindo o checkbox de `/admin/whatsapp-contato` (`AdminSettingsClient`), `TaxonomyMultiPicker`,
  `NavItemsPanel`, `LeadsBoard` e os formulários/drawers (cupom, campanha, regras, questão, curso,
  aula, tutor, pré-requisitos).
- **FR-004**: `docs/design/design-system.md` §5 MUST documentar a regra de **alvo mínimo 24×24px
  (WCAG 2.2 SC 2.5.8)** com os utilitários (`h-6 w-6`, `inline-flex min-h-6 min-w-6 items-center`)
  e a guarda `tests/unit/admin-target-size-guard.test.ts`; a guarda MUST reprovar checkbox/radio do
  Estúdio sem alvo ≥ 24×24 (ex.: `h-4 w-4`, sem classe de tamanho, só altura ou só largura) e
  `AdminTitleEditButton` sem `min-h-6`/`min-w-6`, apontando arquivo e linha.

## Success Criteria
- **SC-001**: `tests/unit/admin-target-size-guard.test.ts` passa com 0 seletores < 24px;
  `npx vitest run`, `npm run lint`, `npm run typecheck`, `npm run build`, a integração e os e2e
  `admin-studio` (+ axe nos 3 temas) e `admin-messages-bulk` verdes.
- **SC-002**: `UIUX_SHOTS=1` (`tests/e2e/admin-uiux-screens.spec.ts`) regenera `metrics.json` com
  `smallTargets` **vazio** nas 34 rotas × 2 viewports (18 → 0), `hasPageOverflowX` 0, `h1Count` 1
  em 34/34 e os 102 scans axe em 0 violações moderate+; `tableRows` ficam na linha de base do
  `main` (a densidade única 44/48px é do PR #156 de UX-05, ainda aberto — não deste card).

## Edge Cases & Errors
- **Checkbox/radio nativo 24px**: `h-6 w-6` mantém a aparência nativa (`accent-[var(--admin-accent)]`,
  `accent-color` global), foco e teclado do agente de usuário — sem `appearance-none` nem caixa
  desenhada.
- **Título em `text-meta` (16px)** sobe para 24px; em `text-body` (22px) sobe para 24px; em
  `<h2 class="text-block">` (line-height 24px) a altura não muda (24 → 24).
- **Taxonomia (Lixeira)**: `disabled` continua `<span>` estático sem `min-h-6`; nomes longos no
  botão habilitado passam a quebrar linha (`max-w-full`) em vez de truncar — o `<p>` do nome em
  italiano segue com `truncate`.
- **Alinhamento**: `mt-0.5` dos checkboxes de cupom/blog é mantido (meio-passo já registrado em
  `DT-11`/ratchet; nunca aumentar a baseline).
- **Tiles de pagamento (`CommercialRulesPanel`, `px-3 py-2`)**: com checkbox de 24px o tile cresce
  de ~32px para ~40px — alinhado ao controle `md` (40px) do Estúdio, não é regressão.
- **Fora do controle nativo**: `<select>`, `<input type="text">` (`.jp-input`, 40px), botões
  (`min-h-control-*`) e pills (`min-h-6`) já têm alvo ≥ 24px e não mudam.
- **Variantes e constantes**: a guarda resolve `className={CONST}` (constante string do próprio
  arquivo, ex.: `CHECKBOX_CLASS` em `TaxonomyMultiPicker`) e reconhece o token base em variantes
  (`sm:h-6`); `h-[24px]` é aceito, valores em unidade não-`px` não contam como alvo.
- **Um eixo só não basta**: `h-6` sem largura (ou `w-6` sem altura) reprova — WCAG 2.5.8 exige os
  dois lados ≥ 24px.

## Constraints
- Sem dependências novas e sem tokens novos em `docs/design/tokens.css` (`h-6`/`w-6`/`min-h-6`/
  `min-w-6` vêm da escala de 4px do Tailwind: passo 6 = 24px).
- Sem texto de UI novo (nenhuma chave i18n muda) e sem tocar em `src/app/globals.css`.
- Sem alterar espaçamentos/alturas existentes fora dos controles de seleção e do título clicável
  (o ratchet `admin-spacing-guard` de UX-17 segue com a baseline intacta).

## Out of Scope
- Demais achados da auditoria UX v3 (UX-13, UX-15, UX-16, UX-19, UX-21, UX-23 — cards T-H2..T-H7)
  e a dívida `DT-11`.
- Site público e Área do Aluno (alvos ≥ 24px já cobertos por
  `tests/unit/a11y-residual-guard.test.ts`).
- Reestilizar checkboxes (caixa customizada) ou aumentar para 32/44px: a regra é o mínimo WCAG
  2.5.8 (24×24).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/admin-target-size-guard.test.ts` |
| FR-002 | unit | `tests/unit/admin-target-size-guard.test.ts` |
| FR-003 | unit | `tests/unit/admin-target-size-guard.test.ts` |
| FR-004 | unit | `tests/unit/admin-target-size-guard.test.ts` |

> Cada arquivo de teste começa com `// Spec: docs/specs/0010-ux-11-alvos-24px.md`; cada teste cita
> `// FR-###` e descreve comportamento. A prova de runtime (medição e axe) é a auditoria opt-in
> `tests/e2e/admin-uiux-screens.spec.ts` (`UIUX_SHOTS=1` → `metrics.json` `smallTargets`).

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: checkbox de 24px direto ou caixa de 16px com área de 32px? → resolvida:
  `h-6 w-6` (24×24) no próprio `<input>` nativo — é o mínimo WCAG 2.5.8, mantém a aparência/foco
  nativos e é o que a métrica `smallTargets` mede (retângulo do elemento).
- [x] NEEDS CLARIFICATION: o conserto cobre só as 5 rotas ou todos os checkboxes/radios do
  Estúdio? → resolvida: todos — os mesmos componentes aparecem em formulários/drawers de outras
  rotas; a guarda vale para `src/components/admin/**` (24 checkboxes + 5 radios em 15 arquivos).
- [x] NEEDS CLARIFICATION: o que fazer com `className="block truncate"` da taxonomia? → resolvida:
  remover — `AdminTitleEditButton` passa a `inline-flex min-h-6 min-w-6 max-w-full items-center` e
  nomes longos quebram linha; o nome italiano segue truncado.
