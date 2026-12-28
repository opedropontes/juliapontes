# Handoff — Pré-go-live item 2: Páginas Institucionais Editáveis (`#83`)

- **Data:** 2026-12-28
- **Issue:** [#83 — [Pré-go-live][item 2] Páginas institucionais: administração completa no admin (criar novas páginas)](https://github.com/opedropontes/juliapontes/issues/83) (épico [#81](https://github.com/opedropontes/juliapontes/issues/81))
- **Branch:** `feat/issue-83-paginas-institucionais` (base `main` @ `320e5fe`, PR `#94` já mergeado)
- **ADR:** [`ADR-0011`](../adr/0011-conteudo-e-aparencia-editaveis-no-admin.md) §1 (páginas institucionais) e §5 (`content:manage_pages`)
- **Plano:** `.hermes/plans/2026-12-28_030802-pre-golive-admin-evolucoes.md` §13 (T02.1–T02.5)

---

## 1. O que foi feito (Entregas e Validações)

1. **T02.1 — Schema + migração (`drizzle/0018_institutional_pages.sql`):**
   - `src/infrastructure/db/schema.ts`: `institutional_pages` (`id`, `slug` unique global, `status` `content_status` default `DRAFT`, `created_at`, `updated_at`, `deleted_at`; índices `institutional_pages_slug_unique_idx` e `institutional_pages_status_idx`) e `institutional_page_translations` (`page_id` FK cascade, `locale`, `title`, `summary`, `rich_content_json`, `seo_title`, `seo_description`; unique `institutional_page_translations_page_locale_unique_idx` em `(page_id, locale)`).
   - Migração gerada com `npx drizzle-kit generate --name institutional_pages` (2 `CREATE TABLE`, 3 índices, 1 FK) + `drizzle/meta/0018_snapshot.json` e `_journal.json` encadeados; `tests/unit/schema-snapshots.test.ts` verde (inclui o no-op de `drizzle-kit generate`).
   - Aplicada no PostgreSQL local (`npx drizzle-kit migrate`). Total no schema: **70 tabelas** (`0000`–`0018`).
2. **T02.2 — Contrato Schema-First (`admin.contracts.ts`):**
   - `upsertInstitutionalPageContractSchema` (`.strict()`): `id?`, `slug` (`slugSchema`), `status` (`DRAFT|PUBLISHED|ARCHIVED`, default `DRAFT`), `pt?`/`it?` (`title` 2..180, `summary` 10..400, `richContent?` `richTextDocSchema`, `seoTitle?` ≤180, `seoDescription?` ≤320) exigindo ao menos `pt` ou `it`.
   - `restoreInstitutionalPageContractSchema` (`{ action: "restore" }`) para o `PATCH` de restauração.
   - `tests/contract/admin-contracts.test.ts`: +3 testes (PT/IT válidos + default DRAFT, slug maiúsculo/barra/chaves extras/sem tradução, limites de SEO e `richContent` fora da allowlist).
3. **T02.3 — Leitura pública (`content`):**
   - `domain/content/types.ts`: `InstitutionalPageView`.
   - `domain/ports/content.ports.ts`: `getPublishedInstitutionalPage(locale, slug)` e `listPublishedInstitutionalPageSlugs()`.
   - `infrastructure/content/pg-content.repository.ts`: filtro `status = 'PUBLISHED' AND deleted_at IS NULL`, join de traduções com `selectTranslationWithFallback` (PT→IT) e slugs publicados ordenados.
   - `application/content/content.service.ts`: `getPublishedInstitutionalPage` (slug aparado; vazio/`>100` nem consulta o banco) e `listPublishedInstitutionalPageSlugs`.
   - Rota pública `src/app/[locale]/paginas/[slug]/page.tsx` (`dynamic = "force-dynamic"`, `generateMetadata` com `seoTitle`/`seoDescription` + alternates PT-BR/IT, `notFound()` quando ausente) e `src/components/editorial/InstitutionalPageArticle.tsx` + `institutional-page-meta.ts` (header + título/resumo + `EditorialArticleBody`/`RichContentRenderer` + footer).
   - Rotas legadas `/sobre`, `/privacidade` e `/termos` passam a renderizar o registro publicado quando existe (corpo e metadata), mantendo o JSX atual como fallback — zero regressão de URL.
   - `src/app/sitemap.ts` inclui `/pt/paginas/<slug>` e `/it/paginas/<slug>` das páginas publicadas fora dos slugs legados.
4. **T02.4 — Admin (serviço, repositório e rotas):**
   - `domain/admin/types.ts`: `AdminInstitutionalPageRecord`, `AdminInstitutionalPageTranslationRecord`, `AdminInstitutionalPagesQuery` (`search`, `page`, `pageSize`, `includeDeleted`, `deletedOnly`).
   - `domain/ports/admin.ports.ts`: `UpsertInstitutionalPageRepoInput` + 4 métodos no `AdminRepositoryPort`.
   - `application/admin/admin.service.ts`: `listInstitutionalPages`, `upsertInstitutionalPage`, `deleteInstitutionalPage`, `restoreInstitutionalPage` — todos com `assertPermission(actor, "content:manage_pages")` (ADMIN com 2FA ou EDITOR) e auditoria `INSTITUTIONAL_PAGE_CREATED|UPDATED|DELETED|RESTORED` (`resource_type = institutional_page`).
   - `infrastructure/admin/pg-admin.repository.ts`: listagem paginada (2 queries, `EXISTS` para busca em `title`/`summary` das traduções, sem N+1), upsert transacional com `onConflictDoUpdate` em `(page_id, locale)` (slug duplicado → `409 VALIDATION_ERROR` `adminStudio.errors.slugAlreadyExists`), soft delete com `tombstoneSlug` (`--del-<8hex>`) e restauração com `restoreSlugCandidate` (original ou `-restaurado-<4hex>`).
   - Rotas: `GET`/`POST /api/admin/pages` e `DELETE`/`PATCH /api/admin/pages/[pageId]` (todas com `withRouteHandler`, `enforceSameOriginMutation`, Zod `.strict()`, `Cache-Control: no-store`).
5. **T02.5 — UI `/admin/paginas` + i18n + testes:**
   - `src/app/[locale]/admin/paginas/page.tsx` (Server Component com `assertPermission` + redirects 401/2FA/403 no padrão de `/admin/usuarios`) e `src/components/admin/pages/`: `PagesStudioClient.tsx` (orquestrador, 198 linhas), `PagesListPanel.tsx` (tabela com `<caption>` + `<th scope="col">`), `PageEditorDrawer.tsx` (`SideDrawer` com slug, status, abas PT/IT `aria-pressed`, título, resumo, `EditorialTiptapEditor` para `richContent`, SEO e validação no cliente) e `types.ts` (draft/payload/validação de slug).
   - Chaves `adminStudio.pages.*` em `messages/pt.json` e `messages/it.json` (paridade exata).
   - `tests/unit/institutional-pages.test.ts` (ContentService + AdminService: RBAC/2FA, normalização, auditoria, 404, conflito 409), `tests/integration/admin-pages.integration.test.ts` (fluxo completo no PostgreSQL real: criar/publicar, PT+IT e fallback, 409, listar/buscar, rascunho, soft delete + tombstone, Lixeira/`deletedOnly`, restauração com e sem reuso de slug, auditoria), `tests/e2e/admin-pages.spec.ts` (cria página publicada, abre `/pt/paginas/imprensa`, fallback em `/it`, edita título, volta a rascunho → UI 404 + `noindex`, exclui → Lixeira → restaura; axe sem violações bloqueantes).
   - `tests/unit/a11y-residual-guard.test.ts`: contagens atualizadas para 40 `<th>` em 10 tabelas (nova tabela do Estúdio).
6. **Docs no mesmo diff:** [`modelo-dados-der.md`](../architecture/modelo-dados-der.md) (§1 inventário 70 tabelas, DER e §3.2), [`contratos-schema-first.md`](../architecture/contratos-schema-first.md) (§2.13 nova, §2.8/§2.10.1 com as rotas do PR `#94` que faltavam no inventário, §2.11 com 113 arquivos/150 handlers) e este handoff.

## 2. O que deu errado e como foi corrigido

- **`notFound()` com `loading.tsx` em `[locale]` retorna HTTP 200 (streaming):** o primeiro E2E esperava `status 404` em `/pt/paginas/imprensa` (rascunho) e recebeu `200`. Causa: `src/app/[locale]/loading.tsx` inicia o streaming antes do `notFound()`; é o comportamento documentado do Next 16.5 (`node_modules/next/dist/docs/app/api-reference/file-conventions/loading.md#status-codes`) e idêntico ao blog/cursos já existentes. O HTML traz a UI 404 editorial e `<meta name="robots" content="noindex">` (Next injeta em `<head>` e `<body>`). O E2E passou a validar a UI 404 + `noindex` (e não o status HTTP). Um 404 "duro" exigiria remover o `loading.tsx` global de `[locale]` ou checar o slug no Proxy — fora do escopo deste card.
- **`ASAAS_API_BASE_URL` obrigatório no servidor standalone (E2E local):** o registro em `/pt/cadastro` respondia "Configuração do sistema incompleta." porque o build standalone roda com `NODE_ENV=production` e `parseEnv` exige `ASAAS_API_BASE_URL` explícito fora de `development`/`test`. Rodar E2E local exige `export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3"` (além do `DATABASE_URL`).
- **`page.getByRole("cell", ...)`/botões com nomes duplicados:** a CTA "Nova página" aparecia na toolbar e no estado vazio (dois botões com o mesmo nome acessível) — o estado vazio ficou só informativo, com a CTA única na toolbar. Seletores do E2E usam `exact: true` nos rótulos que também são prefixo de outros ("Excluir" × "Excluir página", "Lixeira" × "Lixeira vazia").
- **`meta[name="robots"]` duplicado:** Next injeta o `noindex` em `<head>` e `<body>` no 404 transmitido; o E2E usa `.first()`.
- **Colisão de numeração de migração com a branch WIP do épico 03:** `wip/item3-textos-menus` também tem `drizzle/meta/0018_snapshot.json` (`site_texts`/`navigation_items`, já aplicada no banco local compartilhado). Como este PR (`#83`) é o primeiro a mergear, o épico 03 (`#84`) precisará regenerar a migração como **`0019`** em cima da `main` (e o banco local já tem as duas tabelas, então `drizzle-kit generate` pode propor nada para elas — conferir o `_journal.json` antes do PR).

## 3. Lições Aprendidas e Pontos de Atenção

- **Slug único compartilhado entre PT e IT:** diferente do blog (`blog_post_translations.slug` por locale), a página institucional tem **um** slug global; o fallback de tradução (PT→IT) usa o mesmo endereço em `/pt/paginas/<slug>` e `/it/paginas/<slug>`. Restaurar uma página cujo slug foi reutilizado gera `-restaurado-<4hex>` (padrão ADR-0010) — o endereço antigo continua apontando para a página nova.
- **`deletedOnly=1` vs `includeDeleted=1`:** `includeDeleted` (padrão do repo) inclui a Lixeira junto com os ativos; para a aba "Lixeira" paginada com `total` correto foi adicionado `deletedOnly=1` (somente excluídos, tem precedência). A UI usa `deletedOnly`.
- **Guardas estruturais:** nova tabela no Estúdio exige atualizar as contagens exatas de `tests/unit/a11y-residual-guard.test.ts` (`<th>` 35→40, `<table>` 9→10); toda string do admin vem de `adminStudio.pages.*` (guarda `i18n-ui-strings-guard` + `admin-studio.test.ts`); o `adminStudio` já estava na allowlist do `client-messages-guard`.
- **E2E do Estúdio sem 2FA:** o `EDITOR` tem `content:manage_pages` sem exigir 2FA — o E2E promove o usuário a `EDITOR` direto no banco (mais simples que ADMIN + `two_factor_verified_at`).
- **Editor rico sem picker de mídia:** `EditorialTiptapEditor` só mostra o botão de mídia quando `onRequestMedia` é passado; `/admin/paginas` não recebe o `MediaLibraryModal` (fora do escopo do plano §13) — o conteúdo rico suporta todo o restante (títulos, listas, links, tabelas, destaque, citações).
- **Migração local x main:** o banco local compartilhado pode ter tabelas de branches WIP (`site_texts`, `navigation_items`); a contagem documentada (70) refere-se ao que está na `main` após a `0018`.

## 4. Como verificar

Pré-requisitos: `docker compose up -d postgres`, `npx drizzle-kit migrate` e `.env.local` com `DATABASE_URL`.

1. **Schema e migração:** `npx vitest run tests/unit/schema-snapshots.test.ts` → 1 arquivo / 6 testes verdes (encadeamento de snapshots + no-op do `drizzle-kit generate`); `grep -c 'CREATE TABLE' drizzle/0018_institutional_pages.sql` → `2`; `grep -c 'pgTable(' src/infrastructure/db/schema.ts` → `70`.
2. **Contrato:** `npx vitest run tests/contract/admin-contracts.test.ts` → 1 arquivo / 10 testes verdes (3 novos de páginas institucionais).
3. **Unitários:** `npx vitest run tests/unit/institutional-pages.test.ts tests/unit/content.test.ts` → 2 arquivos / 6 testes verdes (ContentService + AdminService: RBAC/2FA, auditoria, 409/404).
4. **Integração PostgreSQL real:** `export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"; npx vitest run --config vitest.integration.config.mts tests/integration/admin-pages.integration.test.ts` → 1 arquivo / 2 testes verdes (CRUD completo, tombstone/restauração, reuso de slug, fallback PT→IT, auditoria).
5. **Suíte completa + tipos + lint:** `npm run test` → 98 arquivos / 650 testes verdes; `npm run typecheck` → 0 erros; `npm run lint` → 0 erros.
6. **E2E + `axe-core`:** `npm run build` e então
   `export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"; export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3"; npm run test:e2e -- tests/e2e/admin-pages.spec.ts tests/e2e/content-and-privacy.spec.ts` → 2 cenários verdes (`admin-pages` cria/edita/publica/rascunho/Lixeira/restaura; `content-and-privacy` sem regressão em `/sobre` e no sitemap). `tests/e2e/smoke.spec.ts` (8/8 com mobile) e `tests/e2e/admin-studio.spec.ts` também verdes.
7. **Conferência manual (Júlia):** entrar como ADMIN (2FA) ou EDITOR → `/admin/paginas` → "Nova página" → slug `imprensa`, título/resumo PT, status "Publicada" → "Salvar página" → abrir `/pt/paginas/imprensa` (e `/it/paginas/imprensa` com fallback) → editar título e salvar → reflete no público → mudar para "Rascunho" → rota pública mostra o 404 editorial → "Excluir" → "Lixeira" → "Restaurar".

## 5. Pendências e Dívidas Técnicas

- Sem dívidas técnicas novas (`DT-01`…`DT-04` inalteradas).
- **Para o épico 03 (`#84`):** renumerar a migração WIP de `site_texts`/`navigation_items` para `0019` após o merge deste PR (ver §2).
- **Opcional (fora do escopo):** picker de mídia dentro do editor rico de páginas (reaproveitar `MediaLibraryModal`) e 404 com status HTTP 404 (exigiria rever o `loading.tsx` de `[locale]` ou checagem no Proxy).
