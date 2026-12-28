# Handoff — Pré-go-live item 9: Biblioteca de Aulas reutilizável entre cursos (CRUD no admin) (`#90`)

- **Data:** 2026-12-28
- **Issue:** [#90 — [Pré-go-live][item 9] Biblioteca de Aulas reutilizável entre cursos (CRUD no admin)](https://github.com/opedropontes/juliapontes/issues/90) (épico [#81](https://github.com/opedropontes/juliapontes/issues/81))
- **Plano:** `.hermes/plans/2026-12-28_030802-pre-golive-admin-evolucoes.md` §16 (T09.1–T09.4)
- **ADR:** [`ADR-0013`](../adr/0013-biblioteca-de-aulas-reutilizaveis.md)

---

## 1. O que foi feito (Entregas e Validações)

1. **T09.1 — Schema + migração `0020_lessons_library_module_items.sql`:**
   - `lessons.module_id` passa a **nullable** com `ON DELETE SET NULL` (`@deprecated` no schema, TSDoc de coluna legada); `lessons.position` continua apenas como legado.
   - SQL gerado por `drizzle-kit generate` + **backfill idempotente** apenso: `INSERT INTO module_items (id, module_id, position, item_type, lesson_id) SELECT gen_random_uuid(), l.module_id, l.position, 'LESSON', l.id FROM lessons l WHERE l.module_id IS NOT NULL AND NOT EXISTS (...)` — rodar 2× inseriu 0 linhas na 2ª; pós-migração `module_items(LESSON) = 5 ≥ lessons(module_id NOT NULL) = 5`; FK confirmada com `confdeltype = 'n'` (set null).
   - Snapshot `drizzle/meta/0020_snapshot.json` + `_journal.json` atualizados; `schema-snapshots` (no-op do generate) verde.
2. **T09.2 — Leituras LMS/admin via `module_items`:**
   - Novo `src/infrastructure/lms/lesson-links.ts` (`listLessonIdsByModule(db, moduleIds)` → `Map<moduleId, lessonIds[]>` ordenado por `module_items.position`, com TSDoc + example).
   - `PgLmsRepository`: dashboard do aluno, sala de aula, `findLessonOwnership`, `upsertLessonProgress`, `findAttachmentForAccess`, `findQuizForGrading`, `findAssignmentForAccess` e `getCourseCompletionStatus` passam a ler `module_items` (`item_type = 'LESSON'`); contagem de aulas do curso usa `SELECT DISTINCT lesson_id`; progresso do curso deduplica aula vinculada a dois módulos do mesmo curso.
   - **Regra de acesso (`ADR-0013`):** `hasActiveProductEntitlement(userId, productIdOrIds, now)` aceita lista de produtos (um `inArray`); `LessonOwnershipRecord`/`AttachmentAccessRecord`/`QuizGradingData`/`AssignmentAccessRecord` ganham `productIds` (todos os cursos que contêm a aula); `findLessonOwnership(lessonId, { userId, now })` prioriza como curso primário um curso com matrícula ativa do usuário (ordem determinística por `courses.created_at, id, module_items.position`) — o certificado sai para esse curso e o progresso (`lesson_progress` único por aluno+aula) é compartilhado entre os cursos.
   - `PgAdminRepository`: `listProductsAndCourses` monta `modules[].lessons` por `module_items`; `listSubmissionsQueue` e `listCommentsForModeration` (só exibição) escolhem o produto do primeiro curso da aula por subquery correlacionada (`firstCourseProductIdForLesson`) — sem multiplicar linhas.
3. **T09.3 — Serviço, contratos e rotas da biblioteca:**
   - Contratos (`admin.contracts.ts`): `upsertLessonContractSchema.moduleId` agora `optional().nullable()`; novo `upsertLibraryLessonContractSchema` (mesmo shape de conteúdo sem `moduleId`/`position`, `.strict()`, defaults `durationSeconds=600`, `isFreePreview=false`, `indexInTutor=false`).
   - `AdminRepositoryPort` + `PgAdminRepository`: `listLibraryLessons(query)` (busca `ILIKE` em `lesson_translations.title|summary` com curingas escapados, paginação `created_at DESC, id DESC`, traduções/vínculos/documentos do Tutor em lote sem 1+N, `usageCount` = nº de `module_items LESSON`, `courses` distintos com títulos PT/IT, `indexInTutor` = `rag_documents` habilitado); `libraryLessonExists`; `deleteLibraryLesson` (transação com `SELECT … FOR UPDATE` na linha da aula, `409` quando há `lesson_progress`, apaga também o `rag_document` do Tutor que não tem FK).
   - `PgAdminRepository.upsertLesson`: `moduleId` opcional; aula nova grava `lessons.module_id = NULL` e `position = 1` (legado intocado); com `moduleId`, garante o `module_item` (`onConflictDoNothing` no unique parcial) na mesma transação; dono do documento RAG (`PRODUCT_SPECIFIC`) = módulo informado ou primeiro vínculo atual (aula sem vínculo não indexa no Tutor).
   - `AdminService`: `upsertLesson` (permissão `lms:manage_lessons`, retorna `Result<string>`), `listLibraryLessons`, `updateLibraryLesson` (`404` quando não existe), `deleteLibraryLesson` (`404`/`409 LESSON_IN_USE`/auditoria `LESSON_DELETED`); auditoria `LESSON_CREATED`/`LESSON_UPDATED`.
   - Novo `ErrorCode` **`LESSON_IN_USE`** (`409`, `adminStudio.lessons.errors.inUse`) na tabela canônica de `contratos-schema-first.md`.
   - Rotas: `GET`/`POST /api/admin/lessons` e `PATCH`/`DELETE /api/admin/lessons/[lessonId]` (`lms:manage_lessons` — ADMIN com 2FA ou EDITOR; mesma origem; `Cache-Control: no-store`; UUID do path validado). `/api/admin/courses/lessons` mantido compatível (contrato com `moduleId` opcional).
4. **T09.4 — UI `/admin/cursos` → aba "Aulas" + i18n + docs:**
   - `AdminCoursesClient`: nova aba `"lessons"` (badge com total atualizado via `onTotalChange`) → `CoursesLessonsPanel` (`AdminListToolbar` com busca debounced, `useAdminPagedList`, cards `<ul>` com duração/prévia grátis/Tutor/uso e cursos, `ConfirmInlineAction` para excluir, `AdminPagination`), `CoursesLessonForm` (criar/editar com provedor + ID de vídeo, duração, preview grátis, `indexInTutor`, PT+IT) e `CoursesLessonAttachForm` (curso → módulo → `POST /api/admin/courses/[courseId]/items` `attach LESSON`). `<h2>` visualmente oculto para ordem de cabeçalhos.
   - `CourseManagePanel`: removido o antigo formulário de criação de aula por módulo (fica só módulo + turma).
   - `admin/cursos/page.tsx`: carrega a 1ª página da biblioteca (`listLibraryLessons`) no `Promise.all` do ADMIN e repassa `initialLessons`.
   - i18n: `adminStudio.lessons.*` (51 folhas) + `adminStudio.tabLessons` em `messages/pt.json` e `messages/it.json` (paridade exata).
   - Docs: `contratos-schema-first.md` §2.17 nova + §2.8/§2.10.3/§2.11 (→ **121 arquivos / 164 handlers**), `modelo-dados-der.md` §3.4, `dividas-tecnicas.md` **DT-08** (coluna legada `lessons.module_id`), este handoff.
5. **Testes:**
   - `tests/unit/admin-lessons-library.test.ts` (9 — RBAC/2FA, EDITOR permitido, delegação, upsert com/sem `moduleId`, `updateLibraryLesson` 404, `deleteLibraryLesson` 404/409/ok + auditoria).
   - `tests/unit/admin-lessons-route.test.ts` (8 — GET/POST/PATCH/DELETE, validação de query/corpo/uuid, 403/404/409).
   - `tests/contract/admin-contracts.test.ts` (+2 — `upsertLibraryLessonContractSchema` e `moduleId` opcional no legado).
   - `tests/integration/lms-lessons-library.integration.test.ts` (5 — aula da biblioteca com `module_id` nulo; `attachModuleItem` idempotente nos módulos de A e B; `listLessonIdsByModule` devolve em ambos; `listLibraryLessons` com `usageCount=2` e 2 cursos; aluno só de B vê/conclui e recebe certificado de B; aluno de A+B com `totalLessons=1` nos dois cursos e progresso único compartilhado; `updateLibraryLesson` indexa no Tutor com o produto do 1º vínculo; `deleteLibraryLesson` 409 com progresso; exclusão sem uso cascateia traduções/vínculos/RAG e audita `LESSON_DELETED`).
   - `tests/e2e/admin-lessons-library.spec.ts` (1 — ADMIN com 2FA: aba Aulas, axe moderate+ limpo no formulário e na lista, cria aula, anexa ao módulo de um curso criado via SQL, badge "1 vínculo com módulo" + "Cursos: …", edita título, exclui com confirmação; cleanup em `finally`).
   - Guardas atualizadas: `admin-modularity-guard` (import `/courses/CoursesLessonsPanel`), `admin-clients-split` (painel listado), `ui-states-resilience` (mock `listLibraryLessons`). `tests/integration/audit-logs.integration.test.ts`: cleanup agora apaga explicitamente as 2 aulas do teste (com `ON DELETE SET NULL`, deletar o módulo não as remove mais).

## 2. O que deu errado e como foi corrigido

- **`PATCH /api/admin/lessons/:lessonId` com `body.id`:** o contrato `.strict()` da biblioteca aceitava `id`; para o PATCH usei `upsertLibraryLessonContractSchema.omit({ id: true })` (o Zod 4 preserva `unknownKeys: never` no omit — testado; `id` no corpo vira `400`).
- **Axe no E2E: "Heading order invalid"** — os cards usavam `<h3>` sem um `<h2>` intermediário na aba (o `h1` é o título do Estúdio). Corrigido com `<h2 className="visually-hidden">{t("sectionTitle")}</h2>` no topo do painel; axe voltou limpo.
- **Cleanup do teste de auditoria após a mudança de FK:** `audit-logs.integration.test.ts` inseria 2 aulas num módulo temporário e confiava no cascade `modules → lessons`; com `ON DELETE SET NULL` da `0020` sobravam 2 aulas órfãs (sem tradução) por execução, que apareciam na biblioteca. Corrigido rastreando `createdLessonIds` e apagando-as no `afterAll` (comentário no teste explica); as 4 linhas órfãs já gravadas no banco local foram removidas (`lessons.module_id IS NULL` = 0).
- **CI de integração vermelho em `lms.integration.test.ts` (banco novo):** em ambiente limpo as migrações rodam **antes** do seed, então o backfill da `0008`/`0020` não encontra aulas e `module_items` ficava vazio para as aulas do seed — as leituras agora canônicas (via `module_items`) davam `404` no anexo do seed. Corrigido no próprio seed (`seedInitialLms` passa a inserir os 5 `module_items` `LESSON` das aulas seedadas, idempotente por `onConflictDoNothing`); reproduzido localmente num banco novo (`drizzle-kit migrate` → `test:integration` → 23 arquivos / 45 testes verdes; `npm run db:seed` 2× → 5 lessons / 5 module_items).
- **Nota de build:** o `upsertLesson` com `moduleId` ainda existe para o construtor do curso (`/api/admin/courses/lessons`); sem `moduleId` (biblioteca) não cria documento do Tutor até haver vínculo (documentado na §2.17).

## 3. Lições Aprendidas e Pontos de Atenção

- **`ON DELETE SET NULL` muda o contrato de limpeza de testes:** qualquer teste que apague `modules` esperando cascatear `lessons` precisa apagar as aulas explicitamente (ver §2). Leituras em `src/` não usam mais `lessons.module_id` (grep conferido).
- **Acesso multi-curso exige checar "qualquer produto":** `hasActiveProductEntitlement` aceita lista; `findLessonOwnership` recebe `{ userId, now }` para priorizar um curso com matrícula ativa — sem isso, um aluno do curso B poderia ser barrado (ou receber certificado do curso A) quando a aula está em A e B.
- **Anexar continua sendo `module_items`:** o unique parcial `(module_id, lesson_id)` + `onConflictDoNothing` tornam o `attach` idempotente; a UI "Anexar a módulo" reusa `POST /api/admin/courses/[courseId]/items` sem rota nova.
- **`rag_documents.source_ref_id` não tem FK:** o delete da aula apaga o documento do Tutor na mesma transação para não deixar lixo.
- **E2E de admin: `admin-studio.spec.ts` continua flaky localmente** no `#register-cpf` (duplicata transitória do chunk `S:0` do streaming) — mesma falha pré-existente documentada no handoff do item 6; com o `waitForStreamedPage` temporário (não commitado) o spec completo passou 1/1, confirmando que a aba Aulas/construção de curso não regrediu. Nos specs novos use sempre o helper de espera.

## 4. Como verificar

Pré-requisitos: `docker compose up -d postgres` e `.env.local` com `DATABASE_URL`; aplicar a migração `0020` (`npx drizzle-kit migrate`).

1. **Migração/backfill:** `SELECT count(*) FROM module_items WHERE item_type='LESSON'` ≥ `SELECT count(*) FROM lessons WHERE module_id IS NOT NULL` (5 ≥ 5 no seed); rodar de novo o `INSERT` do backfill insere 0 linhas; `\d lessons` mostra `module_id` nullable e FK `ON DELETE SET NULL`.
2. **Unitários + contrato:** `npm run test` → 113 arquivos / 739 testes verdes (novos: `admin-lessons-library.test.ts` 9, `admin-lessons-route.test.ts` 8, +2 em `admin-contracts.test.ts`).
3. **Integração PostgreSQL real:** `export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"; CI=true npm run test:integration` → **23 arquivos / 45 testes verdes, 0 pulados** (novo `lms-lessons-library.integration.test.ts` 5/5; `lms.integration.test.ts` 1/1 inalterado). **Banco novo (como no CI):** `npx drizzle-kit migrate` num banco vazio → `CI=true npx vitest run --config vitest.integration.config.mts` → 23 arquivos / 45 testes verdes (o seed cria os `module_items` das aulas seedadas); `npm run db:seed` 2× → 5 `lessons` / 5 `module_items (LESSON)`.
4. **Tipos + lint:** `npm run typecheck` → 0 erros; `npm run lint` → 0 erros.
5. **Build + E2E:** `npm run build`; então `export DATABASE_URL=...; export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3"` e `npx playwright test tests/e2e/admin-lessons-library.spec.ts tests/e2e/lms.spec.ts --project=chromium` → **2/2 verdes** (1/1 cada). `admin-studio.spec.ts` isolado falha localmente em `#register-cpf` (flake pré-existente do streaming); com a espera de `waitForStreamedPage` aplicada localmente passou 1/1.
6. **Conferência manual (Júlia):** entrar como ADMIN (2FA) → `/pt/admin/cursos` → aba **Aulas** → "Nova aula" (títulos/resumos/notas PT+IT, provedor + ID do vídeo, duração, prévia grátis, Tutor) → "Salvar aula" → a aula aparece na lista com "Ainda não usada em nenhum curso" → "Anexar a módulo" → escolher curso → módulo → "Anexar aula ao módulo" → badge "1 vínculo com módulo" + "Cursos: <nome>" → repetir em outro curso/módulo (a mesma aula aparece nos dois cursos; o aluno de qualquer um deles vê a aula na sala de aula e o progresso é o mesmo nos dois) → "Editar aula" → alterar título → "Salvar aula" → "Excluir aula" → "Confirmar exclusão" (aula sem progresso some; com progresso de aluno aparece o bloqueio "Esta aula já tem progresso de alunos e não pode ser excluída").

## 5. Pendências e Dívidas Técnicas

- **DT-08 aberta:** remover a coluna legada `lessons.module_id` (+ índice `lessons_module_pos_idx`) numa migração futura, após uma fase de uso da biblioteca e auditoria de leituras (gatilho no registro de dívidas).
- **Permissão/UI:** as rotas `/api/admin/lessons*` exigem `lms:manage_lessons` (ADMIN com 2FA **ou** EDITOR, conforme ADR-0013), mas a aba "Aulas" vive em `/admin/cursos`, que para `EDITOR` mostra somente a aba de Moderação (o `page.tsx` carrega as listagens administrativas só para `ADMIN`). Se o PO quiser que `EDITOR` edite a biblioteca pela UI, é um card de UI (expor a aba para EDITOR com `initialLessons`).
- **Superfície pública:** nenhuma rota pública nova; `/api/admin/lessons*` e `/admin/cursos` são privadas (sem mudança de CORS/Cloudflare Access).
- **Follow-up pré-existente (fora do escopo):** extrair `waitForStreamedPage` para `tests/e2e/` e aplicá-lo após `page.goto("/pt/cadastro")` nos specs que usam `#register-cpf` (`admin-studio.spec.ts` etc.) — já registrado no handoff do item 6; continua valendo.
- **Limite conhecido:** uma aula compartilhada indexada no Tutor (`indexInTutor`) grava um único `rag_documents` (`PRODUCT_SPECIFIC`) no produto do primeiro vínculo; para escopo em mais de um produto seria preciso um documento por produto (fora do escopo deste item).
