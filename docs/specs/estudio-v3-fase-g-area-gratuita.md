---
feature: "Estúdio IA v3 — Fase G: Área Gratuita por flag + validade"
issue: "#127"
status: implemented
risco: medio
---

# Estúdio IA v3 — Fase G: Área Gratuita por flag nas 7 entidades de Ensino, com validade

## Contexto e intenção
O PO decidiu (29/12) que a Área Gratuita deixa de ser cadastro à parte: qualquer um dos 7 itens de Ensino
(Formações, Cursos, Módulos, Aulas, Materiais de Apoio, Listas de Exercícios, Quizzes) pode ser marcado
"Disponível na Área Gratuita", com data de validade opcional — depois da data o item sai sozinho da Área
Gratuita. O menu/rota "Área Gratuita" do admin já foi removido na Fase B (redirect para `/admin/ensino/materiais`).

## User Scenarios & Testing

### User Story 1 — Marcar item de Ensino como gratuito, com validade (Priority: P1)
Como admin, quero marcar "Disponível na Área Gratuita" e opcionalmente "Válido até" em qualquer item de Ensino.

**Acceptance Scenarios**:
1. **Given** uma Aula com `isFreeArea=true` e `freeAreaUntil=null`, **When** a Área Gratuita pública é montada (hoje ≤ data de hoje), **Then** a Aula aparece.
2. **Given** um Módulo com `isFreeArea=true` e `freeAreaUntil` = ontem, **When** a Área Gratuita é montada, **Then** o Módulo não aparece.
3. **Given** um Curso com `isFreeArea=false` e `freeAreaUntil` = amanhã, **When** a Área Gratuita é montada, **Then** não aparece (flag desligada).

### User Story 2 — Editar as flags nos 7 formulários (Priority: P1)
Como admin, quero ligar/desligar a gratuidade e a data em cada formulário de Ensino e ver um badge na listagem.

**Acceptance Scenarios**:
1. **Given** o formulário de Formação (aba Dados), **When** marco "Disponível na Área Gratuita", **Then** o campo "Válido até" (data, opcional) habilita e salva.
2. **Given** um item salvo com gratuidade ativa, **When** abro a listagem, **Then** vejo badge "Grátis" / "Grátis até DD/MM" (e "expirado" quando vencido).

## Requirements
- **FR-001**: O sistema MUST adicionar `is_free_area boolean NOT NULL DEFAULT false` em `formations`, `courses`, `modules`, `lessons` e `free_area_until date` (nullable) nas 7 entidades de Ensino (`formations`, `courses`, `modules`, `lessons`, `support_materials`, `assessments` — as duas últimas já têm `is_free_area`) — migração Drizzle sequencial com `_journal.json` + snapshot.
- **FR-002**: O sistema MUST ter uma regra única de domínio `isFreeToday({ isFreeArea, freeAreaUntil }, todayIso)` → `isFreeArea && (sem validade || validade >= todayIso)` (data inclusiva), usada por todos os pontos.
- **FR-003**: A Área Gratuita pública (`/[locale]/gratis` + agregador `listUnifiedFreeAreaItems`) MUST filtrar por essa regra (vencidos somem) e MUST listar itens de Ensino flagrados/vigentes (Formações, Cursos, Módulos, Aulas, Materiais, Listas, Quizzes).
- **FR-004**: Contratos e serviços de criar/editar das 7 entidades MUST aceitar `isFreeArea` e `freeAreaUntil` (data `YYYY-MM-DD` opcional; `isFreeArea=false` grava `free_area_until = null`).
- **FR-005**: Os formulários (aba Dados) das 7 entidades MUST ter checkbox "Disponível na Área Gratuita" + campo data "Válido até" (habilitado só com a flag ligada); as listagens MUST mostrar badge de gratuidade (com validade/expirado).

## Success Criteria
- **SC-001**: `npx vitest run` verde incluindo a guarda `tests/contract/spec-traceability.test.ts` para FR-001…FR-005.

## Edge Cases & Errors
- Item vencido (`freeAreaUntil < hoje`) → não aparece.
- `freeAreaUntil = hoje` → aparece (inclusivo).
- Flag desligada com data preenchida → não aparece e o serviço grava `free_area_until = null`.
- Data inválida no contrato → 400.

## Constraints
- Migração sequencial (próximo número livre após o `0028` da Fase F); snapshots em `tests/unit/schema-snapshots.test.ts`.
- i18n pt+it (paridade); guardas existentes (modularity, dedup, a11y); e2e `/gratis` e formulários.
- Nada de segredo/PII na spec (threat model no acervo interno).

## Out of Scope
- Cadastro legado `free_resources` (permanece como está; não é removido nesta fase).
- Preço/desconto de produtos; cupons.

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste |
|---|---|---|
| FR-001 | integration | `tests/integration/ensino-free-area.integration.test.ts` |
| FR-002 | unit | `tests/unit/free-area.test.ts` |
| FR-003 | integration | `tests/integration/ensino-free-area.integration.test.ts` |
| FR-004 | unit + integration | `tests/unit/free-area.test.ts` + `tests/integration/ensino-free-area.integration.test.ts` |
| FR-005 | unit + e2e | `tests/unit/free-area-ui.test.ts` + `tests/e2e/admin-free-area.spec.ts` |

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: `products.is_free_area` entra nesta fase? → **resolvida (PO, 30/12): NÃO** — só as 7 entidades de Ensino; `products` permanece como está.
- [x] NEEDS CLARIFICATION: `blog_posts.is_free_area` (ARTIGO) ganha validade nesta fase? → **resolvida (PO, 30/12): NÃO** — só as 7 de Ensino ganham `free_area_until`.
