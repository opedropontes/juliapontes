---
feature: "Estúdio IA v3 — Fase F: Aparência em abas + Menu com flags Cabeçalho/Rodapé"
issue: "#126"
status: approved
risco: medio
---

# Estúdio IA v3 — Fase F: Aparência em abas e Menu com flags Cabeçalho/Rodapé

## Contexto e intenção
O PO pediu a Aparência em abas (Preview · Cores · Fontes · Marca · Menu · Textos UI) e um cadastro único
de menu em que cada item escolhe onde exibir (cabeçalho e/ou rodapé), em vez de `navigation_items.area`.
Decisões do PO (29/12): menu é lista única com flags "onde exibir"; Aparência vira abas.

## User Scenarios & Testing

### User Story 1 — Menu único com flag de onde exibir (Priority: P1)
Como admin, quero cadastrar itens de menu e marcar Cabeçalho e/ou Rodapé no mesmo item.

**Acceptance Scenarios**:
1. **Given** um item com `showInHeader=true` e `showInFooter=false`, **When** o site público renderiza, **Then** o item aparece só no cabeçalho.
2. **Given** um item com `showInHeader=true` e `showInFooter=true`, **When** o site público renderiza, **Then** o item aparece nos dois.
3. **Given** um item com `isVisible=false` e ambas as flags ligadas, **When** o site público renderiza, **Then** o item não aparece em nenhum menu.

### User Story 2 — Aparência em abas (Priority: P1)
Como admin, quero abrir `/admin/site/aparencia?tab=…` e alternar entre as seis abas.

**Acceptance Scenarios**:
1. **Given** `/admin/site/aparencia?tab=menu`, **When** abro a página, **Then** vejo a aba Menu ativa com o cadastro único de itens (NavItemsPanel).
2. **Given** `/admin/site/aparencia` sem `tab`, **When** abro, **Then** a aba Preview é a ativa.
3. **Given** `/admin/site/aparencia/textos` (rota antiga), **When** acesso, **Then** sou redirecionado para `/admin/site/aparencia?tab=textos`.
4. **Given** `/admin/site/aparencia/menus` (rota antiga), **When** acesso, **Then** sou redirecionado para `/admin/site/aparencia?tab=menu`.

## Requirements
- **FR-001**: O sistema MUST substituir `navigation_items.area` por `show_in_header` e `show_in_footer` (migração com backfill de `area`: `HEADER` → só cabeçalho, `FOOTER` → só rodapé) e remover a coluna `area`.
- **FR-002**: `buildPublicNavigation` MUST montar `header`/`footer` pelos flags (`showInHeader && isVisible`, `showInFooter && isVisible`), ordenados por `position`.
- **FR-003**: O cadastro de menu MUST ser uma lista única com as duas flags por item (Cabeçalho/Rodapé) e MUST rejeitar item com ambas desmarcadas (validação 400/erro de contrato).
- **FR-004**: `/admin/site/aparencia` MUST suportar as abas `preview|cores|fontes|marca|menu|textos` via `?tab=` (default `preview`), trocando a URL ao alternar.
- **FR-005**: As rotas antigas `/admin/site/aparencia/menus` e `/admin/site/aparencia/textos` MUST redirecionar para `?tab=menu` e `?tab=textos`.

## Success Criteria
- **SC-001**: `npx vitest run` verde, incluindo a guarda `tests/contract/spec-traceability.test.ts` para os FRs acima; e2e das abas verde.

## Edge Cases & Errors
- Item com ambas as flags desmarcadas → rejeitar (400 / validação inline).
- Item invisível nunca aparece em header/footer mesmo com flags.
- `?tab=` inválido → cair em `preview` (sem 500).
- Migração preserva itens existentes (backfill) — nenhum item some do site após deploy.

## Constraints
- Migração Drizzle sequencial — próximo número livre em `drizzle/` (após `0027_live_classes.sql`) e entrada em `drizzle/meta/_journal.json`.
- Não editar migração já mergeada; snapshots conforme `tests/unit/schema-snapshots.test.ts`.
- i18n pt+it (paridade); guardas existentes (admin-modularity, i18n-parity, a11y); e2e `admin-site-config.spec.ts`/`admin-studio.spec.ts` ajustados ao novo fluxo.
- Nada de segredo/PII na spec; threat model (STRIDE/LGPD) fica no acervo interno.

## Out of Scope
- Preview ao vivo com iframe; novos tokens de tema; mudanças em textos UI além da aba.

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 / FR-002 | unit | `tests/unit/navigation-flags.test.ts` |
| FR-001 | integration | `tests/integration/navigation-flags.integration.test.ts` |
| FR-003 | unit/contract | `tests/unit/navigation-flags.test.ts` (+ contrato da rota `/api/admin/navigation`) |
| FR-004 / FR-005 | e2e | `tests/e2e/admin-appearance-tabs.spec.ts` |

> Ordem: contrato → integração → e2e → unidade. Cada arquivo começa com
> `// Spec: docs/specs/0001-estudio-v3-fase-f-aparencia-menu.md`; cada teste cita `// FR-###`.

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: ordem das abas → resolvida: preview, cores, fontes, marca, menu, textos (padrão do plano v3).
- [x] NEEDS CLARIFICATION: flags no contrato → resolvidas: `showInHeader`/`showInFooter` booleanos, obrigatórios a partir da migração.
