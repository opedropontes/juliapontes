# Handoff — Estúdio IA v2, Fase 4: Comercial — Produtos (casca), Pedidos 1-N e Leads kanban (`#111`)

- **Data:** 2026-12-29
- **Issue:** [#111 — [Estúdio IA v2][fase 4] Comercial: Produtos (casca), Pedidos 1-N e Leads kanban](https://github.com/opedropontes/juliapontes/issues/111) (épico [#102](https://github.com/opedropontes/juliapontes/issues/102))
- **Plano:** `.hermes/plans/2026-12-28_201317-ia-v2-ensino-site-comercial-configuracoes.md` → **M3 — Comercial** + § Fase 4
- **Branch:** `feat/issue-111-comercial-produtos-leads` (base `dea8172`, Fase 3)
- **Commits:** `cf5dd37` (migração 0023) · `bc1a37b` (domínio/aplicação/rotas/testes) · `4bf94d3` (UI + i18n + e2e) · este handoff

---

## 1. O que foi feito (Entregas e Validações)

1. **Migração `0023_comercial_products_leads`** (`npx drizzle-kit generate --name comercial_products_leads` → SQL conferido → `npx drizzle-kit migrate` aplicada no PG local):
   - enum `product_sellable_enum` (`MATERIAL`, `LESSON`, `COURSE`, `FORMATION`, `LIVE_CLASS`, `SUBSCRIPTION_PLAN`, `LESSON_PACK_101`);
   - `products.sellable_type` (nullable nas linhas legadas) + `products.sellable_id` (nullable) + índice `products_sellable_idx(sellable_type, sellable_id)` + índice único parcial **`products_sellable_unique_idx`** `(sellable_type, sellable_id) WHERE deleted_at IS NULL` (1 produto por entidade vendável);
   - **backfill**: todo produto com linha em `courses` recebe `sellable_type = 'COURSE'`, `sellable_id = courses.id` (6 produtos / 2 backfillados no banco de dev);
   - `lead_stages`, `leads`, `lead_notes` (conforme M3) + **seed das 5 etapas padrão** (`Novo`, `Contatado`, `Proposta`, `Cliente` `isWon`, `Perdido` `isLost`) + índices `lead_stages_position_idx`, `leads_stage_pos_idx`, `leads_deleted_at_idx`, `lead_notes_lead_id_idx`;
   - `order_items` conferido: já suporta **N itens por pedido** (só `order_items_order_id_idx`, sem unique por pedido) — Pedido 1-N Produtos coberto por integração (pedido com 2 produtos).
   - `tests/unit/schema-snapshots.test.ts` atualizado (snapshot 0023, diff 22→23, índice parcial novo, asserção do backfill + seed no SQL da migração).
2. **Produtos como casca comercial (`AdminService` + `PgAdminRepository`)**:
   - contrato `productSellableTypeSchema` + `sellableType`/`sellableId` em `upsertProductContractSchema` (`.superRefine`: `SUBSCRIPTION_PLAN`/`LESSON_PACK_101` são configurados no produto e proíbem `sellableId`; os demais exigem UUID; `sellableId` sem `sellableType` é rejeitado);
   - `validateSellable` no serviço: `FORMATION`/`LIVE_CLASS` → `422` (`adminStudio.errors.sellableTypeUnavailable`, tabelas das Fases 6/7 ainda inexistentes); alvo inexistente (`COURSE`→`courses`, `MATERIAL`→`support_materials` com `deleted_at IS NULL`, `LESSON`→`lessons`) → `422` (`sellableNotFound`); alvo encapsulado por outro produto ativo → **`409 PRODUCT_ALREADY_EXISTS`** (`adminStudio.errors.productAlreadyExists`), novo `ErrorCode` catalogado; o repositório mapeia a violação `23505` da constraint `products_sellable_unique_idx` para o mesmo 409 (fecha a corrida);
   - `sellableType` ausente mantém o comportamento legado (update preserva colunas; insert grava `null`); produto com `sellable_type` preenchido **não** cria/atualiza a linha legada de `courses`; `sellableType: null` limpa a casca;
   - `listSellableOptions` (exige `lms:manage_courses`) devolve `{ courses, materials, lessons }` com títulos PT/IT (consultas em lote, sem 1+N) para o seletor do formulário; `AdminProductCourseSummary` ganhou `sellableType`/`sellableId` e `GET /api/admin/courses` os expõe.
3. **RBAC `commercial:manage_leads`**: nova ação em `PermissionAction`, `ADMIN_2FA_ENFORCED_ACTIONS` e `ROLE_PERMISSIONS.ADMIN` (somente `ADMIN` + 2FA; `EDITOR` não recebe). `tests/unit/rbac.test.ts` ajustado.
4. **Leads (`src/application/leads/leads.service.ts` + `PgLeadsRepository` + `leads.container.ts` + `src/application/contracts/leads.contracts.ts`)**:
   - `LeadsService`: `getBoard`, `listStages`, `createStage` (`position = max + 1`), `updateStage` (`isWon: true` limpa `isLost` e vice-versa), `deleteStage` (recusa com `409 stageHasLeads` se há leads ativos; leads soft-deleted são reaproveitados na primeira etapa restante), `reorderStages` (exige permutação exata dos ids existentes → `422 reorderMismatch`), `listLeads`, `getLead` (com `notes`), `createLead` (fim da etapa; sem etapa → primeira por `position`; `422 stageNotFound`/`noStages`), `updateLead` (dados + `stageId`/`position` 0-based com renumeração atômica das etapas fonte e destino), `deleteLead` (soft delete), `addNote` (autor = ator), `convertLead` (delega ao fluxo de Clientes via `AdminService.createClient`, grava `converted_user_id`/`converted_at` e move o lead ao fim da primeira etapa `isWon` na mesma transação; já convertido → `409`, sem e-mail → `422`);
   - rotas: `/api/admin/leads` (`GET`, `POST`), `/api/admin/leads/[leadId]` (`GET`, `PATCH`, `DELETE`), `/api/admin/leads/[leadId]/notes` (`POST`), `/api/admin/leads/[leadId]/convert` (`POST`), `/api/admin/lead-stages` (`GET`, `POST`), `/api/admin/lead-stages/[stageId]` (`PATCH`, `DELETE`), `/api/admin/lead-stages/reorder` (`POST`).
5. **UI**:
   - `/admin/comercial/produtos` (substitui o stub): `ProductsClient` + `ProductForm` — lista com título/status/entidade vendável/ formato legado/ preço/parcelas/créditos e formulário inline (tipo vendável, entidade com opções já vinculadas desabilitadas, formato legado, títulos PT/IT com slug automático, preço em R$, parcelas, créditos, condição comercial e status); exige `lms:manage_courses`;
   - `/admin/comercial/leads` (substitui o stub): `LeadsKanbanClient` + `LeadsBoard` + `NewLeadForm` + `LeadDrawer` — colunas = `lead_stages` (criar/renomear com cor e `isWon`/`isLost`/reordenar ←→/excluir com confirmação inline), cards com mover por `<select>` acessível e subir/descer, drawer com dados pessoais, "como conheceu" (`source`), status, histórico (`lead_notes` + nova anotação), "Tornar Cliente/Aluno" (CPF obrigatório → `/convert`) e exclusão lógica; exige `commercial:manage_leads`;
   - i18n pt/it: `adminStudio.products.*`, `adminStudio.leads.*`, `adminStudio.enums.productSellable.*` e `adminStudio.errors.{productAlreadyExists,sellableNotFound,sellableTypeUnavailable}` (paridade preservada).
6. **Docs viva**: `docs/architecture/contratos-schema-first.md` (novo `ErrorCode` `PRODUCT_ALREADY_EXISTS`, §2.9.5 com a casca vendável, §2.11 inventário **135 arquivos / 184 handlers** + 7 rotas novas, nova **§2.19**) e `docs/architecture/modelo-dados-der.md` (inventário **76 tabelas** `0000`–`0023`, §3.3 `products`/`order_items` e nova **§3.8** `lead_stages`/`leads`/`lead_notes`).

## 2. Validação executada

- `npm run typecheck` → **exit 0** (sem saída)
- `npm run lint` → **exit 0** (sem saída)
- `npx vitest run` → **134 arquivos / 917 testes passed**
- `export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)" && CI=true npm run test:integration` → **27 arquivos / 68 testes passed** (`[strict-skipped] executados=68 pulados=0`, duas execuções seguidas)
- `npm run build` → **exit 0** (rotas novas presentes no `app-paths-manifest.json`)
- `export DATABASE_URL=… && export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3" && npx playwright test tests/e2e/admin-studio.spec.ts --project=chromium` → **1 passed (29.2 s)** — cobre §5b (Produtos: abrir/fechar formulário + axe) e §5c (Leads: criar lead via API, abrir drawer, adicionar anotação, fechar com Esc + axe)

## 3. O que deu errado e como foi corrigido

- **Contagem de notas vinha 0 no `getLead`/`listLeads`:** a subquery `sql\`(SELECT COUNT(*) FROM ${leadNotes} … WHERE lead_id = ${leads.id})\`` não contava as linhas (0). Trocada por consultas agregadas em lote (`GROUP BY lead_id` em `listLeads`, `COUNT(*)` em `getLead`) — sem 1+N.
- **`reorderStages` aceitava ids repetidos (`[A, A]`):** `Set` só comparava tamanho com a lista atual; passou a exigir `Set(stageIds).size === stageIds.length`. O novo teste unitário pegou o caso.
- **E2E travou em 90 s na etapa de Leads:** `aria-label={t("…openLeadLabel")}: ${lead.name}` deixava `{name}` literal (parâmetro não passado ao `next-intl`). Corrigido para `t("…openLeadLabel", { name: lead.name })` (idem `moveUpLabel`/`moveDownLabel`) e o toque subiu o `test.setTimeout` de 90 s → 150 s (o fluxo ganhou 4 navegações/passos novos + axe).
- **`tests/integration/products-sellable` falhou quando a suíte inteira rodou em paralelo:** o teste varria *todos* os `courses` do banco cobrando backfill, mas outros arquivos de integração criam produtos legados (sem `sellable`, correto) ao mesmo tempo. Substituído por um teste controlado: insere produto+curso direto, executa o statement de backfill extraído do próprio `0023_comercial_products_leads.sql` e confere `COURSE`/`course.id`.
- **Lint React 19 (`react-hooks/set-state-in-effect`) no `LeadDrawer`:** o reset de `noteBody`/`cpf` num `useEffect` virou um subcomponente `LeadDrawerDetails` montado com `key={detail.id}` (estado reseta por montagem, sem efeito).
- **Guardas do repo:** `rounded-full` proibido pelo design-token guard → `rounded-pill`; `placeholder="#336699"` literal no admin → chave i18n `leads.stageColorPlaceholder`; `text-[var(--state-error)]` inexistente neste projeto → `text-[var(--admin-alert)]`; `--admin-positive-soft` confirmado em `tokens.css`.
- **EOL:** scripts Python gravaram alguns arquivos com CRLF; blobs do Git ficaram LF (`.gitattributes`) e o working tree foi renomeado para LF.

## 4. Lições aprendidas / pontos de atenção

- **Casca vendável vs. linha legada de `courses`:** `sellableType` **ausente** no payload = comportamento legado (update preserva colunas; insert grava `NULL`); `null` explícito limpa; tipo definido aponta para entidade existente e **não** cria/atualiza a linha `courses` do produto (o alvo é a própria entidade). O formulário de `/admin/ensino/cursos` segue funcionando sem mudança.
- **`FORMATION` e `LIVE_CLASS` falham fechado** (`422 sellableTypeUnavailable`) até as Fases 6/7 criarem `formations`/`live_classes`; `sellableTargetExists` também devolve `false` para esses tipos. Quando a fase dona chegar, basta trocar a validação e adicionar os `case`s no repositório + `listSellableOptions`.
- **Conversão de lead** exige **ambos** `commercial:manage_leads` (porta de entrada do `LeadsService`) e `clients:manage` (o `createClient` revalida); o lead vai para o fim da primeira etapa `isWon` (por `position`) e sem etapa `isWon` permanece na etapa atual.
- **Exclusão de etapa:** a FK `leads.stage_id` é `RESTRICT`; leads soft-deleted são movidos para a primeira etapa restante dentro da transação de exclusão — sem outra etapa, `409 stageHasLeads`.
- **`getLead`/`listLeads` com contagem de notas:** manter as consultas agregadas (não voltar para subquery correlacionada).

## 5. Como verificar

```bash
npm run typecheck && npm run lint
npx vitest run
npm run build

export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"
CI=true npm run test:integration

export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3"
npx playwright test tests/e2e/admin-studio.spec.ts --project=chromium
```

**Roteiro manual:** logar como ADMIN (2FA) → Comercial →
1. **Produtos** (`/pt/admin/comercial/produtos`): clicar "Novo produto" → escolher tipo vendável (ex.: Material de Apoio), selecionar a entidade (já vinculadas aparecem "já vinculada" e desabilitadas), preencher título/subtítulo PT/IT e valor/parcelas/créditos/situação → salvar; conferir o card na lista com a entidade vinculada; tentar criar um segundo produto para a mesma entidade via API (`POST /api/admin/products`) → `409 PRODUCT_ALREADY_EXISTS`.
2. **Leads** (`/pt/admin/comercial/leads`): "Nova etapa" (criar/renomear/reordenar ←→/excluir vazia); "Novo lead" com nome/e-mail/origem → salvar; arrastar pelo `<select>` do card ou subir/descer; clicar no nome → drawer: conferir dados pessoais, "como conheceu", status, adicionar anotação no histórico, "Tornar Cliente/Aluno" com CPF (`529.982.247-25`) → lead vira badge "Cliente/Aluno" na coluna "Cliente"; excluir etapa com lead ativo → `409`.

## 6. Pendências e dívidas técnicas (próximas fases do plano)

- **Fase 5:** Site — Newsletter (M4), Artigos/Páginas/Aparência (Menus/Textos).
- **Fase 6 (M2):** `formations` → liberar `sellable_type = 'FORMATION'` (validação + `listSellableOptions`) e aceitar `categoryIds`/`disciplineIds` nas rotas de produto.
- **Fase 7 (M5):** `live_classes` → liberar `sellable_type = 'LIVE_CLASS'`.
- **Fase 9 (limpeza):** `productType` legado, orquestradores antigos sem rota e chaves i18n órfãs.
- Sem outras mudanças fora do escopo: `category-tree`/taxonomia, rotas de Ensino e relatórios seguem intactos.
