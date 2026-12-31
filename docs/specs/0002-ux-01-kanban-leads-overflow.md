---
feature: "UX-01: Kanban de Leads sem estouro horizontal"
issue: "#143"
status: implemented
risco: baixo
---

# UX-01 — Kanban de Leads sem estouro horizontal

## Contexto e intenção
A auditoria de UI/UX v3 (`docs/design/admin-uiux-audit-v3.md` §3, UX-01) mediu `docScrollWidth = 1773`
em `/admin/comercial/leads` tanto em 1280 quanto em 1600: a página inteira ganha rolagem horizontal e a
4ª coluna do kanban aparece cortada. O quadro deve rolar **dentro da própria região** do kanban, sem
empurrar a largura do documento.

## User Scenarios & Testing

### User Story 1 — Quadro de leads contido na página (Priority: P1)
Como admin, quero ver o kanban de leads rolando apenas dentro do quadro para que a página do Estúdio não
estoure horizontalmente em nenhuma largura de tela.

**Acceptance Scenarios**:
1. **Given** `/admin/comercial/leads` com etapas cadastradas em viewport 1280×800, **When** a página
   carrega, **Then** `document.documentElement.scrollWidth <= window.innerWidth` e o quadro rola
   horizontalmente só dentro da sua região.
2. **Given** a mesma página em viewport 1600×900, **When** a página carrega, **Then**
   `document.documentElement.scrollWidth <= window.innerWidth` e todas as colunas cabem quando há espaço.
3. **Given** o quadro com muitas etapas numa largura estreita, **When** o admin rola o quadro até o fim,
   **Then** a rolagem não encadeia para a página (`overscroll-behavior-x: contain`).

## Requirements
- **FR-001**: `/admin/comercial/leads` MUST NOT causar rolagem horizontal da página em 1280×800 e
  1600×900 (`document.documentElement.scrollWidth <= window.innerWidth`).
- **FR-002**: O quadro de leads MUST ser o único contentor de rolagem horizontal (`overflow-x: auto`,
  `overscroll-behavior-x: contain`, `position: relative` para conter descendentes absolutos como os
  `.visually-hidden` dos cards), com colunas de largura mínima 240px que se expandem para preencher o
  espaço disponível quando as etapas cabem.
- **FR-003**: O quadro MUST preservar a estrutura acessível existente: região rotulada
  (`role="region"` + `aria-label`), uma `<section aria-label={etapa}>` por coluna e os controles de
  mover/reordenar/editar/excluir etapa e criar lead inalterados.

## Success Criteria
- **SC-001**: e2e `admin-studio` mede `scrollWidth <= innerWidth` em 1280 e 1600 em
  `/admin/comercial/leads`; guarda unitária garante as classes do contentor e o mínimo de 240px por
  coluna; `npx vitest run`, `npm run lint`, `npm run typecheck` e `npm run build` verdes.

## Edge Cases & Errors
- Sem etapas (`stages = []`): o estado vazio continua visível e centralizado, sem overflow de página.
- Muitas etapas em viewport estreita: a rolagem fica restrita ao quadro; a página não rola.
- Poucas etapas em viewport largo: as colunas se expandem (mínimo 240px) em vez de deixar buraco.
- Textos longos (`stage.name`, `lead.name`): truncam dentro da coluna (`min-w-0`) sem alargá-la.

## Constraints
- Só `LeadsBoard.tsx` e testes/spec; sem novas dependências, sem mudança de API/contrato ou i18n.
- Guardas existentes (design tokens, i18n, a11y, axe) continuam verdes.

## Out of Scope
- Redesenho do kanban, drag & drop, mudanças no drawer de lead ou nas rotas `/api/admin/leads*`.
- Demais achados da auditoria v3 (UX-02 em diante).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | e2e | `tests/e2e/admin-studio.spec.ts` |
| FR-002 | unit | `tests/unit/leads-board-overflow.test.ts` |
| FR-002 | e2e | `tests/e2e/admin-studio.spec.ts` |
| FR-003 | unit | `tests/unit/leads-board-overflow.test.ts` |

> Cada arquivo de teste começa com `// Spec: docs/specs/0002-ux-01-kanban-leads-overflow.md`; cada teste
> cita `// FR-###` e descreve comportamento.

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: scroll interno do quadro ou colunas fixas? → resolvida: rolagem interna do
  quadro (`overflow-x: auto`) com colunas responsivas de mínimo 240px (recomendação da auditoria §3).
- [x] NEEDS CLARIFICATION: causa raiz do `docScrollWidth 1773`? → resolvida: os `.visually-hidden`
  (`position: absolute`) dos `select` dos cards têm como containing block o documento porque o quadro
  de scroll não é posicionado; viram `position: relative` no contentor do quadro.
