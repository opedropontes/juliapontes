---
feature: "Estúdio IA v3 — Fase H: ações em lote nas listagens"
issue: "#128"
status: implemented
risco: medio
---

# Estúdio IA v3 — Fase H: ações em lote nas listagens (bloco 1/4 — conteúdo/site)

## Contexto e intenção
O Estúdio já tem o kit de multiseleção (`useBulkSelection`, `BulkCheckbox`, `BulkActionsBar`) e a
convenção `POST /api/admin/<recurso>/bulk` com `{ ids, action }` (Fase A, `#121`), plugada até agora
só em **Mensagens** (Fase C, `#123`). Esta entrega é o **bloco 1/4 da Fase H** (plano
`.hermes/plans/2026-12-29_172939-estudio-v3-sidebar-abas-lote.md` §Fase H): levar o lote às quatro
listagens de conteúdo/site — **Artigos**, **Páginas**, **Biblioteca de Mídias** e **Newsletter** —
com ações de publicar/despublicar/lixeira/restaurar/excluir/desinscrever conforme a necessidade de
cada entidade.

Os blocos 2–4 da Fase H (ensino, comercial, usuários/reset de senha, taxonomia) acrescentam novos
`FR-###` a esta mesma spec quando forem implementados, cada um com seus testes.

## User Scenarios & Testing

### User Story 1 — Publicar, despublicar ou mandar artigos para a lixeira em lote (Priority: P1)
Como editora do Estúdio, quero marcar vários artigos e publicar, despublicar ou movê-los para a
Lixeira de uma vez, para não repetir a edição artigo por artigo.

**Acceptance Scenarios**:
1. **Given** dois artigos em rascunho visíveis na página de Artigos, **When** seleciono os dois e clico
   "Publicar", **Then** os dois passam a `PUBLISHED` (com `published_at` na primeira publicação), o
   toast confirma, a seleção é limpa e a lista recarrega.
2. **Given** um artigo publicado, **When** seleciono e clico "Despublicar", **Then** ele volta para
   `DRAFT` mantendo `published_at`, sai do blog público e o documento do Tutor IA existente é
   desabilitado.
3. **Given** um artigo selecionado, **When** clico "Mover para a Lixeira" e confirmo, **Then** ele é
   soft-deletado (slug com tombstone) e entra em `failed` se já estiver na Lixeira.

### User Story 2 — Publicar, despublicar, excluir e restaurar páginas em lote (Priority: P1)
Como editora, quero alternar o status editorial, mandar páginas à Lixeira e restaurá-las em lote.

**Acceptance Scenarios**:
1. **Given** duas páginas em rascunho, **When** seleciono e clico "Publicar", **Then** ambas ficam
   `PUBLISHED` e aparecem nas rotas públicas.
2. **Given** uma página publicada, **When** clico "Despublicar", **Then** volta para `DRAFT` e some do
   site.
3. **Given** páginas na Lixeira, **When** clico "Restaurar", **Then** voltam para a lista ativa (slug
   original ou variante segura) e a seleção da Lixeira fica limpa.

### User Story 3 — Excluir mídias e desinscrever/excluir inscritos em lote (Priority: P1)
Como admin, quero limpar a Biblioteca de Mídias e a base da Newsletter em lote com confirmação,
porque são ações destrutivas na visão do usuário.

**Acceptance Scenarios**:
1. **Given** dois arquivos de mídia selecionados, **When** confirmo "Excluir", **Then** os dois vão
   para a Lixeira (soft delete preservando o objeto no R2) e a grade recarrega.
2. **Given** dois inscritos selecionados, **When** clico "Desinscrever", **Then** ambos ficam
   `UNSUBSCRIBED` com `unsubscribed_at` e os contadores do painel atualizam.
3. **Given** um inscrito selecionado, **When** confirmo "Excluir", **Then** o registro é removido
   definitivamente (Newsletter não tem Lixeira) e os contadores atualizam.

## Requirements
- **FR-001**: `src/application/contracts/bulk.contracts.ts` MUST definir os contratos estritos de lote
  (base `{ ids: uuid[1..200] }` + `action`): `bulkBlogSchema` (`publish|unpublish|trash`),
  `bulkPagesSchema` (`publish|unpublish|trash|restore`), `bulkMediaSchema` (`delete`) e
  `bulkNewsletterSchema` (`unsubscribe|delete`). Ids vazios, > 200, não-UUID, `action` fora do enum,
  ausência de `action` ou campo extra MUST ser rejeitados (`safeParse.success === false`).
- **FR-002**: `POST /api/admin/blog/bulk` MUST aplicar em lote, com `Cache-Control: no-store`:
  `publish` → `status = PUBLISHED` (define `published_at` se nulo; documento RAG existente do artigo
  volta a `is_enabled = true`); `unpublish` → `status = DRAFT` (mantém `published_at`; documento RAG
  existente fica `is_enabled = false`); `trash` → `deleteBlogPost` (soft delete com tombstone de slug
  e RAG desabilitado). Aplicar status/`trash` a id inexistente ou já na Lixeira MUST falhar naquele
  id. Sucesso grava auditoria `BLOG_POST_UPDATED` (`resourceType = "blog_post"`, metadados `{ status }`)
  ou `BLOG_POST_DELETED`. Operações em id já no estado pedido são idempotentes (contam em `updated`).
- **FR-003**: `POST /api/admin/pages/bulk` MUST aplicar em lote: `publish`/`unpublish` →
  `status = PUBLISHED`/`DRAFT` em página ativa (página na Lixeira falha no id); `trash` →
  `deleteInstitutionalPage` (soft delete com tombstone de slug); `restore` → `restoreInstitutionalPage`.
  Sucesso grava auditoria `INSTITUTIONAL_PAGE_UPDATED` (`{ status }`) / `*_DELETED` / `*_RESTORED`.
- **FR-004**: `POST /api/admin/media/bulk` MUST aplicar `action: "delete"` chamando
  `deleteMediaAsset` por id (soft delete, objeto físico preservado no R2) e gravar auditoria
  `MEDIA_ASSET_DELETED` por item; id inexistente ou já excluído falha no id.
- **FR-005**: `POST /api/admin/newsletter/bulk` MUST aplicar `unsubscribe` (status `UNSUBSCRIBED` +
  `unsubscribed_at`; idempotente se já descadastrado) e `delete` (remoção definitiva do inscrito —
  Newsletter não tem Lixeira). Exige `content:manage_newsletter` (ADMIN + 2FA) e grava auditoria
  `NEWSLETTER_SUBSCRIBER_UNSUBSCRIBED` / `NEWSLETTER_SUBSCRIBER_DELETED` (`resourceType =
  "newsletter_subscriber"`). Id inexistente falha no id.
- **FR-006**: Na listagem **Artigos** (`ContentBlogPanel.tsx` + `ContentBlogBulkBar.tsx`), o Estúdio
  MUST plugar o kit de lote: `useBulkSelection` com os ids da página visível, `BulkCheckbox` por
  linha e "selecionar todos" em `AdminListToolbar.filters`, `<BulkActionsBar>` com "Publicar",
  "Despublicar" e "Mover para a Lixeira" (com confirmação inline). Na Lixeira não há seleção. Após
  sucesso MUST dar toast, limpar a seleção e recarregar a lista (`refreshPosts`). O painel MUST
  continuar ≤ 800 linhas (guarda de modularidade).
- **FR-007**: Na listagem **Páginas** (`PagesStudioClient.tsx` + `PagesListPanel.tsx`), o Estúdio MUST
  plugar o kit: seleção múltipla com checkboxes na tabela (prop opcional `selection` no painel) e
  "selecionar todos" na toolbar; na lista ativa ações "Publicar", "Despublicar" e "Excluir" (com
  confirmação inline); na Lixeira ação "Restaurar". Após sucesso MUST dar toast, limpar a seleção e
  chamar `list.reload()`.
- **FR-008**: Na **Biblioteca de Mídias** (`ContentMediaPanel.tsx`, renderizado por
  `SiteMediaClient.tsx` e `/admin/conteudo`), o Estúdio MUST plugar o kit na lista ativa com ação
  "Excluir" (confirmação inline) → `POST /api/admin/media/bulk`; na Lixeira não há seleção; após
  sucesso MUST dar toast, limpar a seleção e recarregar a biblioteca.
- **FR-009**: Na **Newsletter** (`NewsletterPanel.tsx`), o Estúdio MUST plugar o kit: coluna de
  checkbox na tabela + "selecionar todos" na toolbar + `<BulkActionsBar>` com "Desinscrever" (direto)
  e "Excluir" (com confirmação inline) → `POST /api/admin/newsletter/bulk`; após sucesso MUST dar
  toast, limpar a seleção e recarregar a página atual (contadores atualizam).
- **FR-010**: Todas as chaves i18n novas das ações em lote MUST existir em `messages/pt.json` **e**
  `messages/it.json` em paridade (namespace `adminStudio.bulkActions`, sem alterar o conjunto
  existente de `adminStudio.bulk`).

## Success Criteria
- **SC-001**: `npx vitest run` e `CI=true npm run test:integration` verdes (incluindo a guarda
  `tests/contract/spec-traceability.test.ts` para FR-001…FR-010); `npm run typecheck` e `npm run lint`
  com 0 erros.

## Edge Cases & Errors
- Corpo inválido (ids vazios, > 200, id não-UUID, `action` desconhecida, campo extra) → `400
  VALIDATION_ERROR` sem chamar o serviço.
- Requisição cross-site → `403 FORBIDDEN` antes de tocar no serviço (`enforceSameOriginMutation`).
- Id parcialmente inválido/inexistente → resposta `200 { updated, failed }`; os demais ids aplicam.
- Todos os ids falharem por RBAC/2FA/sessão (`FORBIDDEN`, `TWO_FACTOR_REQUIRED`, `UNAUTHORIZED`) →
  erro canônico do primeiro (`403`/`401`).
- Todos os ids inexistentes (não é erro de acesso) → `200 { updated: 0, failed: [...] }`.
- Container indisponível (env inválida) → `500 INTERNAL_ERROR` sem chamar o serviço.
- Exceção inesperada no serviço → `500 INTERNAL_ERROR` com envelope e `correlationId` (rota embrulhada
  por `withRouteHandler`).
- Publicar item já publicado / despublicar já em rascunho / desinscrever já `UNSUBSCRIBED` →
  idempotente (sucesso, conta em `updated`).
- Newsletter `delete` de id já removido → falha no id (`NOT_FOUND`).

## Constraints
- Reusar o kit de lote (`useBulkSelection`/`BulkCheckbox`/`BulkActionsBar`) e a convenção
  `POST /api/admin/<recurso>/bulk` com `{ ids, action }`; RBAC/2FA ficam nos serviços existentes (ou
  nos novos métodos de serviço com a mesma permissão da entidade) — nenhuma permissão nova.
- Loop por id sobre o método de serviço (nunca um "service bulk" novo); `Promise.all` e coleta de
  `failed`; id inexistente não derruba o lote.
- Migração/`schema.ts` **não muda** neste bloco (Newsletter exclui definitivamente; mídia/blog/páginas
  já têm `deleted_at`).
- i18n pt+it em paridade; guardas existentes de design (raios, tipografia, espaçamento, alvos ≥ 24px,
  densidade de tabela), a11y, modularidade (≤ 800 linhas) e copy do Estúdio.
- Sem segredo/PII nas respostas ou na spec.

## Out of Scope
- Blocos 2–4 da Fase H (`#128`): ensino (Formações, Cursos, Módulos, Aulas, Materiais, Avaliações,
  Perguntas, Comentários), comercial (Produtos, Condições, Leads, Cupons, Campanhas), Taxonomia e
  reset de senha em Usuários — cada bloco acrescenta seus `FR-###` e testes a esta spec.
- E2E de fechamento da Fase H (bloco final) e PR (fora deste card; branch
  `feat/issue-128-acoes-em-lote`).
- Lote em Correções (submissions), Clientes, Pedidos e Assinaturas (sem ação em lote — não recebem
  checkbox).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste |
|---|---|---|
| FR-001 | unit | `tests/unit/bulk-phase-h-contracts.test.ts` |
| FR-002 | unit + integration | `tests/unit/blog-bulk-route.test.ts` + `tests/integration/admin-content-bulk.integration.test.ts` |
| FR-003 | unit + integration | `tests/unit/pages-bulk-route.test.ts` + `tests/integration/admin-content-bulk.integration.test.ts` |
| FR-004 | unit + integration | `tests/unit/media-bulk-route.test.ts` + `tests/integration/admin-content-bulk.integration.test.ts` |
| FR-005 | unit + integration | `tests/unit/newsletter-bulk-route.test.ts` + `tests/integration/admin-content-bulk.integration.test.ts` |
| FR-006 | unit | `tests/unit/content-bulk-ui.test.ts` |
| FR-007 | unit | `tests/unit/content-bulk-ui.test.ts` |
| FR-008 | unit | `tests/unit/site-bulk-ui.test.ts` |
| FR-009 | unit | `tests/unit/site-bulk-ui.test.ts` |
| FR-010 | unit | `tests/unit/bulk-actions-i18n.test.ts` |

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: "despublicar" volta para `DRAFT` ou `ARCHIVED`? → resolvida (plano §Fase H / status editorial existente): **`DRAFT`** em Artigos e Páginas; `ARCHIVED` continua sendo escolha explícita no editor.
- [x] NEEDS CLARIFICATION: exclusão em Newsletter (sem `deleted_at`) é soft delete ou definitiva? → resolvida (regra de "excluir em entidades sem lixeira" do plano): **definitiva**, com confirmação inline no `<BulkActionsBar>`; mídia/blog/páginas seguem soft delete por já terem `deleted_at`.
- [x] NEEDS CLARIFICATION: a ação de restaurar entra no lote de Artigos? → resolvida (tabela do card/plano): **não neste bloco** — Artigos tem publicar/despublicar/lixeira; Páginas tem também restaurar; a restauração individual de artigos segue pelo `/api/admin/trash/restore`.
