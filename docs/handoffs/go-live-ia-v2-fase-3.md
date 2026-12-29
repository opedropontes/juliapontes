# Handoff — Estúdio IA v2, Fase 3: Configurações — Taxonomia em árvore (Categorias) + Disciplinas N-N (`#109`)

- **Data:** 2026-12-28
- **Issue:** [#109 — [Estúdio IA v2][fase 3] Configurações: Taxonomia em árvore (Categorias) + Disciplinas N-N](https://github.com/opedropontes/juliapontes/issues/109) (épico [#102](https://github.com/opedropontes/juliapontes/issues/102))
- **Plano:** `.hermes/plans/2026-12-28_201317-ia-v2-ensino-site-comercial-configuracoes.md` → **M1 — Taxonomia** + § Fase 3
- **Branch:** `feat/issue-109-taxonomia-arvore-nn` (base `d02c3a1`, Fase 2)
- **Commits:** `da6314b` (TDD domínio) · `9fd3f3e` (migração 0022) · `45784df` (contratos + RBAC) · `508608f` (service/repositório) · `435dca5` (rota PATCH) · `0177ff0` (integração PostgreSQL + auditoria) · `a93e72f` (UI + i18n + docs) · este handoff

---

## 1. O que foi feito (Entregas e Validações)

1. **Migração `0022_taxonomy_tree_entity_disciplines`** (`npx drizzle-kit generate --name …` → SQL conferido → `npx drizzle-kit migrate` aplicada no PG local):
   - `categories.parent_id uuid NULL REFERENCES categories(id) ON DELETE SET NULL` + `CHECK (parent_id IS NULL OR parent_id <> id)` (`categories_parent_not_self`) + índice `categories_parent_pos_idx(parent_id, position)`;
   - `taxonomy_entity_type` += `LESSON`, `MODULE`, `COURSE`, `FORMATION` (`ALTER TYPE … ADD VALUE`);
   - tabela `entity_disciplines(entity_type, entity_id, discipline_id)` com PK composta e índice `entity_disciplines_discipline_idx(discipline_id, entity_type)`.
   - `tests/unit/schema-snapshots.test.ts` atualizado: CHECK novo declarado no `schema.ts`, presente no snapshot 0022 e diff 21→22 assertado (enum, tabela, coluna, índices).
2. **TDD puro — `src/domain/taxonomy/category-tree.ts`** (teste primeiro, RED pelo módulo ausente):
   - `wouldCreateCategoryCycle(categoryId, parentId, parentOf)`: raiz → `false`; auto-mãe/filho/neto/bisneto → `true`; irmã/tio/outra raiz → `false`; mãe inexistente → `false`; laço pré-existente não entra em loop.
   - `flattenCategoryTree(categories)` (bônus para a UI): ordem de árvore (mãe → filhas por `position`/`namePt`), `depth` para indentação, órfãs e ciclos pré-existentes viram raízes sem sumir.
   - `tests/unit/category-tree.test.ts` (11 testes).
3. **Contratos e tipos**: `taxonomyEntityTypeSchema`/`TaxonomyEntityType` com as 4 entidades de Ensino; `upsertCategorySchema.parentId?: uuid | null`; novos `setCategoryParentSchema` (`{ parentId: uuid | null }` estrito) e `setEntityDisciplinesSchema` (`{ entityType, entityId, disciplineIds: uuid[] ≤ 30 }`); `CategoryRecord.parentId`.
4. **RBAC**: nova ação `content:manage_taxonomy` em `PermissionAction`, `ADMIN_2FA_ENFORCED_ACTIONS` e `ROLE_PERMISSIONS.ADMIN` (somente `ADMIN` + 2FA; `EDITOR` não recebe). `TaxonomyService` passou a exigir `content:manage_taxonomy` em todo o catálogo (disciplinas, categorias, tags, `setCategoryParent`, `setEntityDisciplines`/`getEntityDisciplines`); `getSnapshot` continua `admin:access_studio` e `setEntityTaxonomy` (vínculo de conteúdo) continua `content:manage_blog` para não quebrar o `EDITOR` em Artigos/Materiais. `tests/unit/rbac.test.ts` e `tests/unit/taxonomy-service-audit.test.ts` ajustados.
5. **TaxonomyService + repositório**:
   - `setCategoryParent(actor, categoryId, parentId)` valida ciclo → `422 VALIDATION_ERROR` (`adminStudio.errors.categoryCycle`) antes de tocar o repositório; o repositório **repete a validação dentro da transação que escreve** com `SELECT … FOR UPDATE` em `categories` (fecha a janela de corrida entre dois movimentos concorrentes), valida mãe existente/não excluída (`422 adminStudio.errors.parentCategoryNotFound`), grava `audit_logs` `TAXONOMY_CATEGORY_MOVED`.
   - `upsertCategory` valida ciclo quando `id` + `parentId` (serviço e transação) e persiste `parentId` (create/update); auditoria de categoria inclui `parentId` no `metadataSafe`.
   - `setEntityDisciplines(entityType, entityId, disciplineIds)` substitui o conjunto na mesma transação (valida disciplinas existentes/não excluídas → `422 adminStudio.errors.disciplineNotFound`; auditoria `TAXONOMY_ENTITY_DISCIPLINES_UPDATED`); `getEntityDisciplines(entityType, entityId)`.
   - Porta `TaxonomyRepositoryPort` ampliada (`getCategoryParentLinks`, `setCategoryParent`, `setEntityDisciplines`, `getEntityDisciplines`).
6. **Rota**: `src/app/api/admin/taxonomy/categories/[id]/route.ts` renomeada para `[categoryId]/route.ts` (Next não aceita dois nomes de slug dinâmico no mesmo nível) com **`PATCH`** novo (`setCategoryParentSchema` → `{ category }`; `400` id/corpo inválido, `422` ciclo/mãe inexistente, `404`), mantendo `PUT` e `DELETE`.
7. **UI**:
   - `TaxonomyPanel`: prop `section?: "all" | "disciplines" | "categories" | "keywords"` — `/admin/configuracoes/taxonomia` mostra as 3 colunas e `/disciplinas`, `/categorias`, `/palavras-chave` mostram só a sua;
   - Categoria ganhou o campo **“Categoria mãe”** (opções filtradas por `wouldCreateCategoryCycle`: a própria categoria e descendentes não aparecem) e a lista virou **árvore com indentação** (`flattenCategoryTree` + `padding-left: 16 + depth×20px` + glifo `↳` `aria-hidden`); erro de ciclo na gravação mostra toast específico (`categoryCycleError`);
   - Aba “Taxonomia” removida de `AdminContentClient.tsx` e `ContentTaxonomyTab.tsx` excluído (guardas `admin-clients-split`/`admin-modularity-guard` ajustadas; `tabTaxonomy` órfã removida de pt/it);
   - i18n pt/it: `taxonomy.{parentCategoryLabel,noParentCategory,categoryCycleError,parentCategoryNotFoundError}` e `errors.{categoryCycle,parentCategoryNotFound,disciplineNotFound}` (paridade preservada).
   - Páginas `/admin/configuracoes/taxonomia*` passam a exigir `content:manage_taxonomy`.
8. **Docs viva**: `docs/architecture/contratos-schema-first.md` §2.9.2 (permissões novas, `PATCH /api/admin/taxonomy/categories/[categoryId]`, `parentId`, ciclo 422, `entity_disciplines`) e tabela de rotas (`[categoryId]` com `PATCH`).

## 2. Validação executada

- `npx vitest run tests/unit/category-tree.test.ts` → **1 arquivo / 11 testes passed** (RED inicial: módulo `@/domain/taxonomy/category-tree` ausente)
- `npx vitest run tests/unit/category-tree.test.ts tests/unit/*taxonomy* tests/contract/taxonomy-contracts.test.ts tests/unit/rbac.test.ts` → **7 arquivos / 47 testes passed**
- `npx drizzle-kit migrate` → migrations applied successfully (conferido: `parent_id uuid`, `entity_disciplines`, `categories_parent_not_self` no PG 16.10 local)
- `export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"`
  - `npx vitest run --config vitest.integration.config.mts tests/integration/*taxonomy*` → **1 arquivo / 4 testes passed**
  - `npx vitest run --config vitest.integration.config.mts` → **25 arquivos / 58 testes passed**
- `npm run typecheck` → exit 0 (sem saída)
- `npm run lint` → exit 0 (sem saída)
- `npm run test` → **129 arquivos / 872 testes passed**
- `npm run build` → exit 0 (rota `/api/admin/taxonomy/categories/[categoryId]` no manifesto)
- `export DATABASE_URL=… && export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3" && npx playwright test tests/e2e/admin-studio.spec.ts --project=chromium` → **1 passed** (inclui axe de `/pt/admin/configuracoes/taxonomia`)

## 3. O que deu errado e como foi corrigido

- **`.next/types/validator.ts` obsoleto** após renomear `[id]` → `[categoryId]`: `npm run typecheck` acusava módulo inexistente até remover o `validator.ts` gerado (o `npm run build` seguinte regenerou tudo).
- **Auditoria de categoria**: incluir `parentId` no `metadataSafe` de `TAXONOMY_CATEGORY_CREATED` quebrou a expectativa exata em `tests/integration/audit-logs.integration.test.ts` — expectativa atualizada para `{ slug, disciplineId, parentId: null }` (contrato de auditoria mais completo, sem afrouxar asserção).
- **`schema-snapshots.test.ts`**: adicionar o CHECK novo à lista `PHYSICAL_CHECKS` quebrou o loop que exige todos os checks no diff 0008 — mantido o CHECK fora dessa lista e assertado explicitamente no snapshot 0022 e no `schema.ts`.
- **Lint `react/display-name`** no mock de botões do novo teste de render (`taxonomy-panel-tree.test.ts`): componentes de stub nomeados.
- **i18n**: patch em `it.json` alterou acidentalmente o valor de `tabMediaLibrary`; revertido para `"Libreria Media"` (paridade e textos conferidos).
- **Ordem de árvore no teste de render**: os nomes apareciam antes no `<select>` de categoria mãe; asserção passou a olhar só o trecho da `<ul>`.

## 4. Lições aprendidas / pontos de atenção

- O `CHECK (parent_id <> id)` do banco não impede ciclos de 2+ nós; a garantia real é o `wouldCreateCategoryCycle` rodando **dentro da transação** com `FOR UPDATE` em `categories` (tabela pequena; serializa movimentos concorrentes).
- `EDITOR` mantém `getSnapshot` (`admin:access_studio`) para os formulários de conteúdo, mas **não** cria/edita mais disciplinas/categorias/tags — o `TaxonomyInlinePicker` (criação rápida dentro de Artigos/Materiais) mostra erro de permissão para `EDITOR`; se o PO quiser quick-create no editor, decidir em fase futura (nova permissão ou mover o quick-create para ADMIN).
- `setEntityDisciplines`/`getEntityDisciplines` estão prontos no serviço/repositório; as rotas de entidade (Aula/Curso/Módulo/Formação) consomem na **Fase 6**.
- `categories.discipline_id` continua existindo (coluna legada opcional) — decisão de remoção fica para depois da migração N-N das entidades (Fase 6/9).

## 5. Como verificar

```bash
npm run typecheck && npm run lint
npx vitest run tests/unit/category-tree.test.ts tests/unit/*taxonomy* \
  tests/contract/taxonomy-contracts.test.ts tests/unit/rbac.test.ts
npm run test
npm run build

export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"
npx vitest run --config vitest.integration.config.mts tests/integration/*taxonomy*
npx vitest run --config vitest.integration.config.mts

export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3"
npx playwright test tests/e2e/admin-studio.spec.ts --project=chromium
```

**Roteiro manual:** logar como ADMIN (2FA) → Configurações → **Taxonomia** (`/pt/admin/configuracoes/taxonomia`): criar 3 categorias (Raiz → Filha → Neta) escolhendo “Categoria mãe” em cada uma; conferir a lista indentada em árvore (`↳`); editar a Raiz e ver que “Filha”/“Neta” não aparecem no seletor de Categoria mãe; tentar via API `PATCH /api/admin/taxonomy/categories/<raiz>` com `{ "parentId": "<neta>" }` → `422 adminStudio.errors.categoryCycle`; abrir `/admin/configuracoes/taxonomia/categorias` (só Categorias), `/disciplinas` (só Disciplinas) e `/palavras-chave` (só Palavras-chave); confirmar que `/admin/site/artigos` não tem mais a aba Taxonomia; logar como EDITOR → `/pt/admin/configuracoes/taxonomia` → tela de acesso negado (`content:manage_taxonomy`).

## 6. Pendências e dívidas técnicas (próximas fases do plano)

- **Fase 4:** Comercial — Produtos (casca `sellable_type/sellable_id`), Pedidos 1-N, Leads (kanban) + migração M3.
- **Fase 5:** Site — Newsletter (M4), Artigos/Páginas/Aparência (Menus/Textos).
- **Fase 6:** Ensino — Módulos/Formações/pré-requisitos (M2), rotas de entidade aceitando `categoryIds`/`disciplineIds`/`tagIds` (usando `setEntityDisciplines`) e CRUDs próprios.
- **Fase 7/8:** Aulas Ao Vivo (M5) e Notificações para Alunos (M6).
- **Fase 9 (limpeza):** orquestradores antigos sem rota (`AdminContentClient`, `AdminCoursesClient`, `AdminExercisesClient`, `TextsStudioClient`) e chaves i18n órfãs; decidir sobre `categories.discipline_id` legada e quick-create de taxonomia para `EDITOR`.
