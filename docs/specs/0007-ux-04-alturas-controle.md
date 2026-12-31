---
feature: "UX-04: Alturas de controle do Estúdio em 3 tokens do DS"
issue: "#145"
status: implemented
risco: baixo
---

# UX-04 — Alturas de controle do Estúdio Administrativo em 3 tokens do Design System

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3, UX-04) mediu **11 alturas distintas
de controle** no Estúdio Administrativo (18, 28, 30, 32, 34, 36, 38, 40, 42, 44 e 48 px — 137 usos
de `h-[NNpx]`/`min-h-[NNpx]` em 61 componentes, mais 7 alturas de contêiner de editor/agenda). O
resultado é que botões, chips, inputs e selects mudam de altura de uma tela para outra sem regra.
O Estúdio passa a ter **3 alturas de controle** — `sm` 32px, `md` 40px (padrão) e `lg` 44px
(navegação/toque) — tokenizadas no Design System (`--spacing-control-*` →
`min-h-control-*`/`h-control-*`) e usadas em todo `src/components/admin/**`; uma guarda de
ratchet impede que alturas cruas voltem.

## User Scenarios & Testing

### User Story 1 — Controles com a mesma altura em todo o Estúdio (Priority: P1)
Como admin, quero que botões, chips, inputs, selects e paginação tenham as mesmas 3 alturas em
todas as telas do Estúdio para reconhecer rapidamente o que é ação primária, secundária ou
compacta.

**Acceptance Scenarios**:
1. **Given** o arquivo `docs/design/tokens.css`, **When** leio o `@theme`, **Then** existem
   exatamente `--spacing-control-sm: 32px`, `--spacing-control-md: 40px` e
   `--spacing-control-lg: 44px` — nenhum quarto token de altura de controle.
2. **Given** um controle de `src/components/admin/**` (botão, chip, input, select, paginação, aba,
   switch), **When** inspeciono a classe, **Then** a altura vem de `min-h-control-*`/`h-control-*`
   (antes `h-[34px]`, `min-h-[38px]`, `min-h-[44px]`, etc.).
3. **Given** um componente novo com `min-h-[34px]` em `src/components/admin/**`, **When** rodo
   `npx vitest run tests/unit/admin-uiux-guard.test.ts`, **Then** a guarda falha apontando
   arquivo e linha.
4. **Given** a barra de busca/filtro das listas, **When** o select `.jp-toolbar-select` é
   renderizado, **Then** sua altura é `var(--spacing-control-md)` (40px), não um valor literal.
5. **Given** o rail do Estúdio, **When** comparo os itens de navegação, **Then** eles usam a
   altura `lg` (44px) e os subitens `md` (40px); ícones não são tratados como controle.

## Requirements
- **FR-001**: `docs/design/tokens.css` MUST declarar, em `@theme static`, exatamente 3 tokens de
  altura de controle — `--spacing-control-sm: 32px`, `--spacing-control-md: 40px` e
  `--spacing-control-lg: 44px` — de forma que o Tailwind gere `min-h-control-*`/`h-control-*`; e
  `docs/design/design-system.md` §5 MUST documentar os 3 tokens, os utilitários e o uso de cada um.
- **FR-002**: `src/components/admin/**` MUST usar `min-h-control-*`/`h-control-*` em todos os
  controles (botões, chips, inputs, selects, paginação, abas, switches, links de navegação); os
  únicos `h-[NNpx]`/`min-h-[NNpx]` restantes MUST ser alturas de contêiner (editor, agenda, estado
  vazio) listadas na allowlist da guarda, cuja baseline de ratchet só pode diminuir — nenhuma
  altura crua de controle pode permanecer.
- **FR-003**: O `.jp-toolbar-select` de `src/app/globals.css` MUST usar
  `height: var(--spacing-control-md)` (40px); e a guarda `tests/unit/admin-uiux-guard.test.ts`
  MUST reprovar: (a) `h-[NNpx]`/`min-h-[NNpx]` de controle fora de `{32,40,44,48}` em
  `src/components/admin/**`, (b) qualquer altura crua de controle em `{32,40,44,48}` (já migrada
  para token, baseline 0), (c) altura de contêiner acima da baseline ou (d) um quarto token
  `--spacing-control-*`.

## Success Criteria
- **SC-001**: `tests/unit/admin-uiux-guard.test.ts` passa com 0 alturas cruas de controle e 0
  tokens além dos 3; `npx vitest run`, `npm run lint`, `npm run typecheck`, `npm run build` e o
  e2e `admin-studio` (+ axe) verdes.

## Edge Cases & Errors
- Alturas de contêiner (`min-h-[420px]` do editor Tiptap, `min-h-[96px]` de célula da agenda)
  não são controles: ficam na allowlist de ratchet e não podem ser confundidas com controle.
- `max-h-[…]` e `min-h-[calc(…)]` não são alturas de controle e ficam fora do escopo da guarda.
- Ícone `NavIcon` de 18px (não é controle) → `h-5 w-5` (20px, padrão Lucide 16/20 do DS).
- Mapeamento das alturas intermediárias: 28/30/34 → `sm` (32); 36/38/42 → `md` (40); 48 → `lg`
  (44). Os valores já existentes 32/40/44 viram `sm`/`md`/`lg`.
- A altura crua permitida em `{32,40,44,48}` (critério da auditoria) é aceita pela regra (a), mas
  o ratchet (b) exige 0: quem precisar de altura usa o token.

## Constraints
- Sem dependências novas; sem tocar no `Button` compartilhado (site público/EAD) nem em
  `src/components/admin` fora de classes de altura; tokens vivem em `docs/design/tokens.css`
  (fonte única — `tests/unit/design-tokens-guard.test.ts`).
- Sem texto de UI novo (nenhuma chave i18n muda).

## Out of Scope
- Densidade de linhas de tabela (UX-05, card T-C2) e meios-passos de espaçamento (UX-17, T-C3).
- Utilitários de largura (`min-w-*`) e alturas de ícones/avatares (`h-8`, `h-9`, `h-10`…);
  altura de alvo de toque de checkboxes (UX-11).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/admin-uiux-guard.test.ts` |
| FR-002 | unit | `tests/unit/admin-uiux-guard.test.ts` |
| FR-003 | unit | `tests/unit/admin-uiux-guard.test.ts` |

> Cada arquivo de teste começa com `// Spec: docs/specs/0007-ux-04-alturas-controle.md`; cada teste
> cita `// FR-###` e descreve comportamento.

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: quais são as 3 alturas? → resolvida: `sm` 32px, `md` 40px e `lg` 44px
  (a auditoria §3 UX-04 admite 32/40/44/48; 48 vira 44 para fechar em 3 tokens).
- [x] NEEDS CLARIFICATION: para onde vão 28/30/34/36/38/42/48 e o ícone de 18? → resolvida:
  28/30/34 → `sm` (32); 36/38/42 → `md` (40); 48 → `lg` (44); 18 (ícone) → `h-5 w-5`.
