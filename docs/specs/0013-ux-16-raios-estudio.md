---
feature: "UX-16: Raios e cores literais do Estúdio Administrativo"
issue: "#150"
status: implemented
risco: baixo
---

# UX-16 — Raios do Estúdio tokenizados (escala do Caderno Modular) e zero `bg-white*`

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3, UX-16) encontrou **38
`rounded-sm` (4px) + 24 `rounded-md` (8px)** em `src/components/admin/**` — raios da escala do
site público/EAD (`DS §5`), não do Estúdio. Exemplos: botões e select de `AdminPagination.tsx`,
link de `AdminBreadcrumb.tsx:40`, botão de colapsar o rail em `AdminStudioFrame.tsx:558`, cartões
e skeletons de `MediaLibraryModal.tsx`, barras de `ReportsRevenueChart.tsx:58`. O mesmo achado
aponta ainda **cor literal `bg-white/20`** em 2 pontos (badge da navegação ativa em
`AdminStudioFrame.tsx:346` e badge da pílula selecionada em `SegmentedControl.tsx:144`) e a
auditoria tem como critério de aceite **zero `bg-white*`** no Estúdio — o que inclui o polegar
branco literal do `ModuleSwitch.tsx:43`. O conserto move todo raio do Estúdio para a escala do
"Caderno Modular" — `rounded-control` (10px, controles), `rounded-card` (12px, superfícies e
mídia), `rounded-bento` (16px, `.jp-bento-card`), `rounded-pill` (999px, badges) e
`rounded-none` (reset 0px dos `jp-table-wrap`) — e troca as cores literais por tokens
(`bg-[var(--admin-on-accent)]/20` nos badges sobre acento; tokens no polegar do switch), com
guarda unitária + prova de runtime.

## User Scenarios & Testing

### User Story 1 — Cantos do Estúdio coerentes com o "Caderno Modular" (Priority: P2)
Como admin, quero que botões, campos, cartões, pré-visualizações e badges do Estúdio tenham os
raios do próprio sistema (10/12/16px e pílulas), para a interface parecer uma só peça — e não
um híbrido com o site público (4/8px) — em todos os 3 temas.

**Acceptance Scenarios**:
1. **Given** `src/components/admin/**`, **When** rodo
   `npx vitest run tests/unit/admin-radius-guard.test.ts`, **Then** nenhum utilitário de raio
   fora de `{rounded-control, rounded-card, rounded-bento, rounded-pill, rounded-none}` é
   encontrado (antes: 38 `rounded-sm` + 24 `rounded-md` em 62 linhas) e a guarda reporta
   `arquivo:linha: token` para qualquer infrator novo (inclusive variantes `focus-visible:`,
   `file:`, `sm:`).
2. **Given** `AdminPagination`, `AdminBreadcrumb`, `AdminStudioFrame` (botão de colapsar) e
   `AdminTitleEditButton`, **When** renderizo ou inspeciono o `className`, **Then** os
   controles usam `rounded-control` (10px) e não há `rounded-sm`/`rounded-md`.
3. **Given** `ReportsRevenueChart` (barras), `MediaLibraryModal` (cards e skeletons),
   `ContentMaterialsPanel` (miniatura 40×40), `MediaProvidersManager` (lista) e `AgendaClient`
   (células e evento da semana), **When** renderizo, **Then** as superfícies usam
   `rounded-card` (12px); chips/badges de `CourseBuilderCurriculumTab`, `ContentBlogPanel` e
   `ContentMaterialsPanel` usam `rounded-pill`.
4. **Given** um componente novo em `src/components/admin/**` com `<div className="rounded-md">`
   ou `<span className="bg-white/10">`, **When** rodo a guarda, **Then** ela falha listando
   arquivo, linha e token infrator.
5. **Given** `/pt/admin/relatorios` no e2e `admin-commercial`, **When** a página termina de
   carregar, **Then** o `border-top-left-radius` computado de todo elemento dentro de `<main>`
   pertence a `{0, 10, 12, 16, 999}px` (fora de escala = lista vazia).
6. **Given** o `ModuleSwitch` desligado e ligado, **When** renderizo no SSR, **Then** o polegar
   não usa `bg-white`: `bg-[var(--admin-on-accent)]` (ligado) e `bg-[var(--admin-text-muted)]`
   (desligado) — contraste ≥ 6:1 do polegar contra a trilha nos 3 temas.

## Requirements
- **FR-001**: Em `src/components/admin/**` (`.ts`/`.tsx`), todo utilitário `rounded*` MUST ser
  da escala do Estúdio — `rounded-control` (10px), `rounded-card` (12px), `rounded-bento`
  (16px), `rounded-pill` (999px) ou `rounded-none` (reset 0px). `rounded-sm` (4px),
  `rounded-md` (8px), `rounded-lg`/`rounded-full`/`rounded-[…]`, `rounded` puro e raios por lado
  (`rounded-t-md`…) MUST reprovar, inclusive com prefixo de variante (`focus-visible:rounded-sm`,
  `file:rounded-control`, `sm:rounded-md`). A guarda `tests/unit/admin-radius-guard.test.ts`
  MUST varrer todos os arquivos de `src/components/admin/**`, relatar `arquivo:linha: token`
  infrator e cobrir ≥ 300 tokens de raio em ≥ 90 arquivos do Estúdio.
- **FR-002**: Os 38 `rounded-sm` e 24 `rounded-md` de `src/components/admin/**` MUST ser
  substituídos pela escala do Estúdio conforme o papel do elemento: **controles interativos**
  (botões, ícone-botões, inputs, selects, links de navegação, itens clicáveis) →
  `rounded-control`; **superfícies/blocos** (cards, containers de lista, previews de mídia,
  thumbnails, skeletons, células e evento da agenda, barras do gráfico) → `rounded-card`;
  **chips/badges** → `rounded-pill`. Exemplos canônicos: `AdminPagination.tsx` (select + botões
  `rounded-control`), `AdminBreadcrumb.tsx` link `rounded-control`, `AdminStudioFrame.tsx`
  botão de colapsar `rounded-control`, `AdminTitleEditButton.tsx`
  `focus-visible:rounded-control`, `ReportsRevenueChart.tsx` barra `rounded-control`,
  `MediaLibraryModal.tsx` cards/skeletons `rounded-card`, `CourseBuilderCurriculumTab.tsx` chip
  `rounded-pill`. Nenhum elemento, prop, texto, `aria-*`, `id` ou chave i18n muda — só o
  `className`.
- **FR-003**: Zero cor literal `bg-white*` em `src/components/admin/**`: o `bg-white/20` do
  badge da navegação ativa (`AdminStudioFrame.tsx`) e do badge da pílula selecionada
  (`SegmentedControl.tsx`) MUST virar `bg-[var(--admin-on-accent)]/20`; o polegar do
  `ModuleSwitch` MUST usar `bg-[var(--admin-on-accent)]` quando ligado e
  `bg-[var(--admin-text-muted)]` quando desligado (contraste ≥ 6:1 contra a trilha nos 3 temas,
  sem `bg-white`). A guarda MUST reprovar qualquer `bg-white` (com ou sem `/NN`, inclusive em
  variante) em `src/components/admin/**`.
- **FR-004**: `docs/design/design-system.md` §5 MUST registrar a regra do Estúdio (`UX-16`):
  em `src/components/admin/**` só `rounded-control` (controles), `rounded-card`
  (cards/mídia/skeletons), `rounded-bento` (bento), `rounded-pill` (badges) e `rounded-none`
  (reset dos `jp-table-wrap`); zero `bg-white*` — badge sobre acento usa
  `bg-[var(--admin-on-accent)]/20` — e MUST citar `tests/unit/admin-radius-guard.test.ts`.
- **FR-005**: Runtime: `tests/e2e/admin-commercial.spec.ts` MUST medir, em
  `/pt/admin/relatorios`, o `border-top-left-radius` computado de todo elemento dentro de
  `<main>` e falhar quando algum valor não pertencer a `{0, 10, 12, 16, 999}` px, listando
  `tag`, raio e classes dos infratores (variável `offScaleRadii`).
- **FR-006**: Prova de SSR (markup renderizado, não só fonte): a guarda MUST renderizar
  `SegmentedControl` (com `badge` na opção selecionada → `bg-[var(--admin-on-accent)]/20`, sem
  `bg-white`), `ModuleSwitch` (ligado/desligado → sem `bg-white`, tokens do polegar),
  `AdminTitleEditButton` (`focus-visible:rounded-control`, sem `rounded-sm`) e `AdminPagination`
  (mock de `next-intl`; select e botões com `rounded-control`, sem `rounded-md`).

## Success Criteria
- **SC-001**: `tests/unit/admin-radius-guard.test.ts` passa com 0 raios fora da escala e 0
  `bg-white*` em `src/components/admin/**`; `npx vitest run`, `npm run lint`,
  `npm run typecheck`, `npm run build`, a integração (0 pulados) e os e2e `admin-commercial`
  (com a medição de raio em `<main>`) e `a11y.spec` verdes.
- **SC-002**: Contagem de tokens de raio do Estúdio depois da troca: `rounded-sm` 38 → 0,
  `rounded-md` 24 → 0, `bg-white*` 3 → 0; o total de tokens `rounded-*` permanece 359 (só
  muda o token de cada linha), distribuído em `{control, card, bento, pill, none}`.

## Edge Cases & Errors
- **Variantes**: `focus-visible:rounded-sm` (`AdminTitleEditButton`), `file:rounded-control`
  (`AppearanceBrandPanel`), `md:rounded-card` contam pelo token base (o segmento após o último
  `:`). `rounded` puro e `rounded-t-*`/`rounded-b-*` são proibidos.
- **`rounded-none` é reset, não raio**: os 13 `jp-table-wrap rounded-none border-0` (tabelas
  dentro de `.jp-bento-card`) ficam como estão — `0px` já é permitido pelo
  `design-tokens-guard` e o `--radius-card` do `.jp-admin-studio .jp-table-wrap` continua
  valendo no CSS do Estúdio.
- **Comentário conta**: a varredura da guarda é por texto-fonte (como `admin-spacing-guard`);
  não cite `rounded-sm`/`rounded-md`/`bg-white` em comentários de `src/components/admin/**`.
- **Tokens em constantes**: `className` vindo de constante string do arquivo é varrido pelo
  mesmo regex de texto (ex.: `CHECKBOX_CLASS`, `previewClassName`).
- **`rounded-none` vs. `rounded-card` em mídia**: miniaturas/previews/skeletons são
  superfícies → `rounded-card` (12px); o raio não é herdado, cada bloco declara o seu.
- **Fora do escopo (observação)**: componentes compartilhados de `src/components/ui` —
  `Button` (`rounded-sm`), `EditorialCallout` (`rounded-sm`) e `ReadingThemeControl` variante
  `studio` (`rounded-md` nos botões) — são usados pelo site público/EAD (DS §5 mantém 4/8px lá)
  e ficam fora desta guarda; um pente fino neles é de outro card.

## Constraints
- Sem dependências novas, sem tokens novos em `docs/design/tokens.css` e sem tocar em
  `src/app/globals.css` ou em `docs/specs/` de outros cards.
- Sem mudar espaçamentos (o ratchet `admin-spacing-guard` segue com a baseline intacta), sem
  alterar hierarquia de títulos (`admin-heading-hierarchy-guard`), bordas interativas
  (`admin-interactive-border-guard`), alvos (`admin-target-size-guard`) ou textos/i18n.
- `docs/specs/estudio-v3-fase-g-area-gratuita.md` (WIP não rastreado de outro card) fica fora
  do stage.

## Out of Scope
- Demais achados da auditoria UX v3 (UX-19, UX-21, UX-22, UX-23 — cards T-H5..T-H7) e a
  dívida `DT-11`.
- Redesenhar componentes (só o token de raio e a cor literal mudam); site público, Área do
  Aluno e componentes compartilhados de `src/components/ui`.

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/admin-radius-guard.test.ts` |
| FR-002 | unit | `tests/unit/admin-radius-guard.test.ts` |
| FR-003 | unit | `tests/unit/admin-radius-guard.test.ts` |
| FR-004 | unit | `tests/unit/admin-radius-guard.test.ts` |
| FR-005 | e2e | `tests/e2e/admin-commercial.spec.ts` |
| FR-006 | unit | `tests/unit/admin-radius-guard.test.ts` |

> Cada arquivo de teste começa com `// Spec: docs/specs/0013-ux-16-raios-estudio.md`; cada teste cita
> `// FR-###` e descreve comportamento. A prova de runtime é o e2e `admin-commercial` (raio
> computado em `<main>` de `/pt/admin/relatorios` dentro da escala do Estúdio) e a prova de SSR
> dos primitivos na própria guarda unitária.

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: trocar todos os 62 raios por `rounded-control` (recomendação da
  auditoria) ou diferenciar por papel? → resolvida: por papel — `rounded-control` (10px) em
  controles interativos (botões, inputs, selects, links, itens clicáveis), `rounded-card` (12px)
  em superfícies/blocos (cards, listas, previews de mídia, thumbnails, skeletons, células da
  agenda, barras do gráfico) e `rounded-pill` em chips/badges; `rounded-bento` segue exclusivo
  do `.jp-bento-card`. Mantém a hierarquia visual do DS §5 (controle 10 < card 12 < bento 16).
- [x] NEEDS CLARIFICATION: `rounded-none` entra na allowlist da guarda (a auditoria diz "só
  {control, card, bento, pill}")? → resolvida: sim — `rounded-none` é ausência de raio (reset)
  já permitido pelo `design-tokens-guard`, usado nos 13 `jp-table-wrap rounded-none border-0`;
  a guarda reprova `rounded-sm`, `rounded-md`, `rounded-lg/full/[…]` e `rounded` puro.
- [x] NEEDS CLARIFICATION: o `bg-white` do polegar do `ModuleSwitch` entra no escopo, se a
  linha UX-16 só cita `bg-white/20` em 2 pontos? → resolvida: sim — o critério de aceite é
  **zero `bg-white*`** em `src/components/admin/**`; o polegar passa a
  `bg-[var(--admin-on-accent)]` (ligado) e `bg-[var(--admin-text-muted)]` (desligado),
  contraste ≥ 6:1 contra a trilha nos 3 temas (claro 7,6:1 / sépia ~8:1 / escuro 8,7:1 quando
  ligado; ≥ 6:1 desligado).
- [x] NEEDS CLARIFICATION: a medição de runtime deve varrer todas as 34 rotas da auditoria ou
  uma rota representativa? → resolvida: `/pt/admin/relatorios` no e2e `admin-commercial`
  (como UX-15 fez com `h2/h3`) — é a rota com gráfico, tabelas (`jp-table-wrap`), `SegmentedControl`
  e `jp-bento-card`, sem componentes compartilhados de `src/components/ui` dentro de `<main>`;
  a varredura das 34 rotas ficaria poluída por `Button`/`ReadingThemeControl` (fora do escopo).
- [x] NEEDS CLARIFICATION: `ReadingThemeControl` variante `studio` (em `src/components/ui`) usa
  `rounded-md` nos botões — corrigir aqui? → resolvida: não — fora de `src/components/admin/**`
  (escopo do achado e da guarda); fica registrado como observação em Out of Scope.
