# Handoff — Estúdio IA v2, Fase 6a: Ensino — Relações Reutilizáveis (M2) + Serviços/Rotas (`#115`)

- **Data:** 2026-12-29
- **Issue:** [#115 — [Estúdio IA v2][fase 6a] Ensino: relações reutilizáveis (M2) + serviços/rotas](https://github.com/opedropontes/juliapontes/issues/115) (épico [#102](https://github.com/opedropontes/juliapontes/issues/102))
- **Plano:** `.hermes/plans/2026-12-28_201317-ia-v2-ensino-site-comercial-configuracoes.md` → **M2 — Relações de Ensino reutilizáveis** + **Fase 6 (backend)**
- **Branch:** `feat/issue-115-ensino-relacoes-m2` (base `8282632`, Fase 5)
- **Commits:** `cd32168` (grafo de pré-requisitos + tipos) · `f5af3bc` (migração 0025) · `5796f16` (contratos, permissão, erros, i18n) · `ae0f589` (serviços + repositório PG + container) · `a4679cc` (rotas admin) · `b3a01c8` (taxonomia N-N + gate 403 no acesso do aluno) · `5cdf4e4` (integração do aceite + leituras canônicas LMS) · `6668d83` (ajuste `ModuleRecord`) · este handoff

---

## 1. O que foi feito (Entregas e Validações)

1. **Migração `0025_ensino_relacoes_reutilizaveis`** (`npx drizzle-kit generate --name ensino_relacoes_reutilizaveis` → SQL conferido → `npx drizzle-kit migrate` aplicada no PG local):
   - enums `teaching_entity_type` (`SUPPORT_MATERIAL`, `LESSON`, `QUESTION`, `ASSESSMENT`, `MODULE`, `COURSE`, `FORMATION`), `content_link_parent` (`LESSON`, `MODULE`, `COURSE`, `FORMATION`) e `content_link_child` (`SUPPORT_MATERIAL`, `ASSESSMENT`);
   - tabelas `course_modules` (PK `(course_id, module_id)` + índice `(course_id, position)`), `module_lessons` (PK `(module_id, lesson_id)` + índice `(module_id, position)`), `content_links` (unique `(parent_type, parent_id, child_type, child_id)` + índices de pai/filho), `formations` (slug unique, `status content_status DEFAULT 'DRAFT'`, `position`, `deleted_at`), `formation_translations` (unique `(formation_id, locale)`), `formation_courses` (PK `(formation_id, course_id)` + índice `(formation_id, position)`) e `prerequisites` (unique `(entity_type, entity_id, prerequisite_type, prerequisite_id)`, índices por entidade e por pré-requisito, `CHECK prerequisites_not_self`);
   - `modules` ganha `slug` (unique), `status content_status DEFAULT 'DRAFT'` e `deleted_at`; `modules.course_id` vira legado **nullable**; `quizzes.lesson_id` vira nullable (Quiz novo = `assessments.kind = 'QUIZ'`);
   - **backfills idempotentes** (`ON CONFLICT DO NOTHING`): `modules.course_id` → `course_modules` e `module_items` (`item_type = 'LESSON'`) → `module_lessons`; nada de `DROP`;
   - `tests/unit/schema-snapshots.test.ts` atualizado (diff 24→25 e bloco 23→24) e asserção de não-destrutivo.
2. **Domínio puro do grafo de pré-requisitos** (`src/domain/teaching/prerequisite-graph.ts`, TDD): `hasPrerequisiteCycle(edges)` por Kahn iterativo (O(V+E); detecta auto-laço, ciclo de 2+ nós e componentes desconexos; ids iguais em tipos diferentes são nós distintos) e `wouldCreatePrerequisiteCycle(edges, candidate)`. `tests/unit/prerequisite-graph.test.ts`.
3. **Contratos Zod** (`src/application/contracts/teaching.contracts.ts`, `.strict()`): `upsertFormationSchema` (≥ 1 tradução; `status` não é aceito — publicar é ação própria), `formationActionSchema` (`publish` | `add_course` | `remove_course` | `reorder_courses`), `upsertModuleSchema`, `moduleActionSchema` (`link_course` | `unlink_course`), `linkModuleLessonSchema`, `linkContentSchema`, `contentLinksQuerySchema`, `addPrerequisiteSchema`, `prerequisitesQuerySchema`. `tests/contract/teaching-contracts.test.ts`.
4. **Permissão nova `lms:manage_curriculum`** (`ADMIN` + 2FA; ausente de `EDITOR`/`STUDENT`). `tests/unit/rbac.test.ts` atualizado.
5. **Códigos de erro novos** (`src/domain/shared/result.ts`): `FORMATION_MIN_COURSES` (422), `PREREQUISITE_CYCLE` (422), `PREREQUISITE_NOT_MET` (403) + i18n `teaching.errors.{formationMinCourses, prerequisiteNotMet, prerequisiteCycle, prerequisiteSelf, prerequisiteExists, contentLinkExists}` em `messages/pt.json` e `messages/it.json`.
6. **Serviços + repositório PG + container** (`src/application/teaching/`, `src/infrastructure/teaching/pg-teaching.repository.ts`, `src/infrastructure/bootstrap/teaching.container.ts`):
   - `FormationsService`: CRUD + `addCourse`/`removeCourse`/`reorderCourses`/`publish`; publicar exige **≥ 2 cursos** (`422 FORMATION_MIN_COURSES`, revalidado na transação); remover curso de formação publicada que a deixaria com < 2 cursos → `422`; `reorderCourses` exige permutação exata; slug duplicado → `409`;
   - `ModulesService`: CRUD standalone (`modules.course_id` fica `null`) + `linkLesson`/`unlinkLesson` (canônico `module_lessons` **espelhado** em `module_items` na mesma transação) + `linkToCourse`/`unlinkFromCourse` (`course_modules`; módulo em N cursos);
   - `ContentLinksService`: `link` valida pai e filho (`404`), duplicado → `409`; `unlink`; `list` por pai ordenado por `position`;
   - `PrerequisitesService`: `add` valida auto-referência (`422 VALIDATION_ERROR teaching.errors.prerequisiteSelf`), existência (`404`), ciclo (`422 PREREQUISITE_CYCLE`) e duplicidade (`409`); `remove`; `list`; `checkAccess` → `403 PREREQUISITE_NOT_MET` com `details.prerequisites = [{ type, id }]`.
   - `PgTeachingRepository` estende `PrerequisiteGatePort` (`findUnmetBlockingPrerequisites`): conclusão por `lesson_progress.completed_at` (LESSON), `assessment_attempts.passed` (ASSESSMENT), todas as aulas concluídas (MODULE/COURSE/FORMATION); `SUPPORT_MATERIAL`/`QUESTION` sem rastreamento de conclusão → advisory (`DT-09`).
7. **Gate no acesso do aluno** (dependência opcional `prerequisiteGate` injetada nos containers de LMS/Assessments/Content): `LmsService.getCourseWorkspace`, `AssessmentsService.startAssessment` e `ContentService.downloadFreeResource` retornam `403 PREREQUISITE_NOT_MET` para `STUDENT` com pré-requisito `blocks_access = true` não concluído (`ADMIN`/`EDITOR` em preview e anônimo não são bloqueados). `tests/unit/prerequisite-gate.test.ts`.
8. **Taxonomia N-N ampliada**: `disciplineIds[]` (default `[]`) em `upsertSupportMaterialSchema`, `upsertQuestionSchema`, `upsertAssessmentSchema`, `upsertLessonContractSchema`/`upsertLibraryLessonContractSchema` — validado como disciplina existente/não excluída (`422 adminStudio.errors.disciplineNotFound`); os registros expõem `disciplineIds` (e `categoryIds`/`tagIds` nas aulas). A coluna legada `discipline_id` permanece.
9. **Leituras LMS canônicas**: `getCourseWorkspace`, `getStudentDashboard`, `upsertLessonProgress` e `lessonCourseLinks` leem `course_modules`/`module_lessons` em união com o legado (`modules.course_id`/`module_items`), sem duplicar — módulo vinculado via `linkToCourse` aparece no workspace e os cursos vinculados entram na posse da aula. `src/infrastructure/lms/lesson-links.ts` (`listLessonIdsByModule`).
10. **Rotas admin novas (8 arquivos, 19 handlers)** — todas com `lms:manage_curriculum`, mesma origem em mutações, `Cache-Control: no-store`:
    - `/api/admin/formations` (`GET`, `POST`), `/api/admin/formations/[formationId]` (`GET`, `PATCH`, `DELETE`);
    - `/api/admin/modules` (`GET`, `POST`), `/api/admin/modules/[moduleId]` (`GET`, `PATCH`, `DELETE`), `/api/admin/modules/[moduleId]/lessons` (`GET`, `POST`, `DELETE ?lessonId=`);
    - `/api/admin/prerequisites` (`GET ?entityType=&entityId=`, `POST`), `/api/admin/prerequisites/[prerequisiteId]` (`DELETE`);
    - `/api/admin/content-links` (`GET ?parentType=&parentId=`, `POST`, `DELETE ?id=`).
    `tests/unit/teaching-routes.test.ts` (545 linhas).
11. **Testes de aceite do plano** (`tests/integration/teaching-relations.integration.test.ts`, 6 casos): (a) formação 2 cursos publica / 1 falha; (b) módulo reutilizado em 2 cursos (inclui workspace do aluno e espelho `module_items`); (c) material anexado a curso e aula; (d) pré-requisito circular rejeitado; (e) gate 403 × advisory (aula e avaliação); (f) disciplina N-N em aula e curso.
12. **Docs viva:** `docs/architecture/contratos-schema-first.md` (3 códigos de erro, inventário **148 arquivos / 208 handlers**, 8 rotas na tabela, nova **§2.21**), `docs/architecture/modelo-dados-der.md` (inventário **84 tabelas** `0000`–`0025`, relações no diagrama, nova **§3.10**) e `docs/planning/dividas-tecnicas.md` (`DT-09` e `DT-10`).

## 2. Validação executada

- `npm run typecheck` → **exit 0**
- `npm run lint` → **exit 0**
- `npx vitest run` → **143 arquivos / 1007 testes passed**
- `export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)" && CI=true npm run test:integration` → **29 arquivos / 79 testes passed** (`[strict-skipped] testes=79 executados=79 pulados=0`)
- `npm run build` → **exit 0** (rotas `/api/admin/{formations,modules,prerequisites,content-links}*` no manifest)

## 3. O que deu errado e como foi corrigido

- **`/* … */` dentro de JSDoc** em `formations.service.ts` quebrava o parser (vite:oxc `PARSE_ERROR` + TS1128/1109/1161) → comentário reescrito.
- **Retorno de transação**: `return err(createAppError(...))` dentro de `db.transaction` devolvia `Result<void>` onde o contrato esperava `FormationRecord` (TS2322) → transações passaram a devolver `AppError | null` e o `err()` é aplicado fora.
- **`findUnmetBlockingPrerequisites` fora do port**: `TeachingRepositoryPort` passou a estender `PrerequisiteGatePort`; mock do teste ganhou o método.
- **`pg-taxonomy.repository.ts`**: `this.db()` não existe na classe (`this.db` é propriedade) → corrigido.
- **Fixture do contrato de aula**: os testes `admin-lessons-route`/`admin-contracts` esperavam o objeto exato sem `categoryIds/tagIds/disciplineIds` (agora com default `[]`) → expectativas atualizadas; fixtures de `QuestionBankItemRecord`/`AssessmentRecord`/`SupportMaterialRecord`/`AdminLibraryLessonRecord` ganharam `disciplineIds: []`.
- **eslint**: variável `module` renomeada para `record` (regra `no-assign-module-variable`), imports não usados removidos.
- **`ModuleRecord.updatedAt`** não existe na tabela `modules` (só `created_at`) → campo removido do tipo.

## 4. Lições aprendidas / pontos de atenção

- **Fonte dupla canônico ∪ legado** (`DT-10`): `modules.course_id`, `module_items` (espelho de `module_lessons`) e `quizzes.lesson_id` seguem no schema até a Fase 9. Qualquer leitura nova de módulos/aulas deve usar `listModulesByCourse`/`listLessonIdsByModule`/`lessonCourseLinks` (união) — não consultar só `modules.course_id`.
- **`SUPPORT_MATERIAL`/`QUESTION` como pré-requisito** não bloqueiam (sem rastreamento de conclusão por aluno) — `DT-09`; o restante do grafo (ciclo, auto-referência, existência, duplicidade) é validado.
- **Flake pré-existente (não relacionado a este PR)**: `tests/integration/admin-contacts-read.integration.test.ts` falhou uma vez na suíte completa (`expected 0 to be beforeCount - 1`) porque `content.integration.test.ts` cria mensagens de contato em paralelo e `contactMessagesCount` do dashboard é global; passa isolado e na re-execução. Nenhum arquivo deste PR toca contato/mensagens/dashboard.
- **`FormationsService.upsert` não aceita `status`** — publicar/despublicar é via `PATCH { action: "publish" }`; o contrato garante que ninguém publica por acidente num upsert.
- **Fase 6b (UI do Estúdio)** fica para issue própria: painéis/formulários de Formações, Módulos, `content_links`, pré-requisitos e seletores múltiplos (`categoryIds`/`disciplineIds`/`tagIds`) nas telas existentes.

## 5. Como verificar

```bash
npm run typecheck && npm run lint
npx vitest run
npm run build

export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"
CI=true npm run test:integration
```

**Roteiro manual (após a UI da Fase 6b; via API hoje):**
1. `POST /api/admin/formations` (ADMIN 2FA) → `PATCH /api/admin/formations/{id}` `{ action: "publish" }` com 0/1 curso → `422 FORMATION_MIN_COURSES`; adicionar 2 cursos (`add_course`) → publica.
2. `POST /api/admin/modules` → `POST /api/admin/modules/{id}/lessons` com 2 aulas → `PATCH { action: "link_course" }` para 2 cursos → `GET /api/admin/modules/{id}` mostra `courses` com 2.
3. `POST /api/admin/content-links` com `parentType: "COURSE"` e depois `"LESSON"` para o mesmo material → `GET ?parentType=COURSE&parentId=…` lista; duplicado → `409`.
4. `POST /api/admin/prerequisites` A→B e depois B→A → `422 PREREQUISITE_CYCLE`; A→A → `422 VALIDATION_ERROR`.
5. Aluno sem concluir o pré-requisito bloqueante: abrir a aula/avaliação → `403 PREREQUISITE_NOT_MET`; concluir a aula pré-requisito → libera; pré-requisito `blocksAccess=false` nunca bloqueia.
6. `PUT /api/admin/lessons` / `POST /api/admin/questions` / `POST /api/admin/assessments` / `POST /api/admin/materials` com `disciplineIds: [id]` → `GET` correspondente devolve `disciplineIds` com o id.

## 6. Pendências e dívidas técnicas (próximas fases do plano)

- **Fase 6b (UI):** painéis/formulários do Estúdio para Formações, Módulos reutilizáveis, `content_links`, pré-requisitos e seletores múltiplos de taxonomia (issue própria).
- **Fase 7 (M5):** Aulas 101 + Aulas Ao Vivo; liberar `sellable_type = 'LIVE_CLASS'`.
- **Fase 8 (M6):** Notificações para Alunos (Área do Aluno + e-mail/outbox; opt-in em `/conta`).
- **Fase 9 (limpeza):** remover `modules.course_id`, espelho `module_items`, `quizzes` legado, `AdminContentClient`/`AdminCoursesClient`/`AdminExercisesClient` e abas/chaves i18n órfãs (`DT-08`/`DT-10`).
- **Dívidas abertas nesta fase:** `DT-09` (pré-requisitos de material/pergunta advisory) e `DT-10` (fontes duplas legadas do Ensino).
