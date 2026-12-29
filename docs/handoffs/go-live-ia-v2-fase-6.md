# Handoff — Estúdio IA v2, Fase 6: Ensino — Relações Reutilizáveis (6a) + UI do Estúdio (6b) (`#115` + `#117`)

- **Data:** 2026-12-29
- **Issues:**
  - [#115 — [Estúdio IA v2][fase 6a] Ensino: relações reutilizáveis (M2) + serviços/rotas](https://github.com/opedropontes/juliapontes/issues/115) → PR [#116](https://github.com/opedropontes/juliapontes/pull/116) **mergeado** (squash `10b1ad8`)
  - [#117 — [Estúdio IA v2][fase 6b] Ensino: UI — painéis de Formações/Módulos, taxonomia N-N e Pré-requisitos nos formulários, Quiz sem Aula](https://github.com/opedropontes/juliapontes/issues/117) → PR aberto com `Closes #117` a partir de `feat/issue-117-ensino-ui`
- **Épico:** [#102 — Estúdio IA v2](https://github.com/opedropontes/juliapontes/issues/102)
- **Plano:** `.hermes/plans/2026-12-28_201317-ia-v2-ensino-site-comercial-configuracoes.md` → **M2 — Relações de Ensino reutilizáveis** + **Fase 6**
- **Handoff da fase 6a:** `docs/handoffs/go-live-ia-v2-fase-6a.md` (escopo backend completo, decisões e validações da #115)

---

## 1. Escopo por issue → SHA

### 6a — #115 (backend; PR #116 mergeado como squash `10b1ad8`)

Commits originais (branch `feat/issue-115-ensino-relacoes-m2`): `cd32168` (grafo de pré-requisitos + tipos) · `f5af3bc` (migração `0025_ensino_relacoes_reutilizaveis`) · `5796f16` (contratos, permissão `lms:manage_curriculum`, erros, i18n) · `ae0f589` (serviços `FormationsService`/`ModulesService`/`ContentLinksService`/`PrerequisitesService` + repositório PG + container) · `a4679cc` (rotas admin de formations/modules/prerequisites/content-links) · `b3a01c8` (taxonomia N-N `categoryIds`/`disciplineIds`/`tagIds` nas entidades + gate `403 PREREQUISITE_NOT_MET`) · `5cdf4e4` (aceite de integração + leituras canônicas LMS) · `6668d83` (ajuste `ModuleRecord`) · handoff 6a.

Entregas: migração `0025` (`course_modules`, `module_lessons`, `content_links`, `formations` + traduções + `formation_courses`, `prerequisites`, `modules.slug/status/deleted_at`, `quizzes.lesson_id` nullable, backfills idempotentes), serviços e 8 rotas admin (19 handlers), gate de acesso do aluno, taxonomia N-N em aulas/materiais/avaliações/perguntas. Detalhes em `go-live-ia-v2-fase-6a.md`.

### 6b — #117 (UI do Estúdio; branch `feat/issue-117-ensino-ui`)

| Etapa | Commits | Entrega |
|---|---|---|
| 6b-1 | `e7e4b64`, `60fbb38` | `/admin/ensino/formacoes` vira página real: `FormationsPanel` (CRUD com traduções PT/IT, vínculo/reordenação de cursos, publicação com aviso do `422 FORMATION_MIN_COURSES`, soft delete) |
| 6b-2 | `4a16872`, `6f91b7c` | `/admin/ensino/modulos` vira página real: `ModulesPanel` (CRUD standalone, vínculo/desvínculo de aulas em `module_lessons` e de cursos em `course_modules`) |
| 6b-3 | `29d83ef`, `a7c82b4`, `1f10c4e`, `b712d49` | `CoursesCatalogPanel` sem módulos embutidos (aponta para `/admin/ensino/modulos`); `TaxonomyMultiPicker` (disciplinas, categorias em árvore, palavras-chave) no formulário de curso gravando `categoryIds`/`disciplineIds`/`tagIds`; migração `0026` de backfill `module_items` → `module_lessons`/`content_links` |
| **6b-4** | `7dc23b1`, `cd3a81d`, este handoff | `PrerequisitesEditor` + helpers reutilizáveis; taxonomia N-N (`TaxonomyMultiPicker`) e bloco de Pré-requisitos em **Aulas, Materiais, Listas, Quizzes e Perguntas**; **Quiz sem Aula** (tipo travado em `QUIZ`/`EXERCISE_LIST` nas páginas fixas, sem campo de aula); `/admin/ensino/aulas` carrega o snapshot de taxonomia; i18n pt/it; unit + e2e do Estúdio |

### 6b-4 em detalhe

1. **`src/components/admin/teaching/prerequisites-helpers.ts`** (novo, puro):
   - `PREREQUISITE_ENTITY_TYPES` (7 tipos), `prerequisiteCatalogUrl(type)` (endpoints admin de cada tipo) e `prerequisiteKey(type, id)`;
   - `extractPrerequisiteCandidates(type, payload)`: normaliza a resposta real de cada listagem (aulas `items`, módulos, cursos via `products[courseId]` deduplicado, formações, materiais, avaliações, perguntas), ignorando excluídos e caindo no slug/id curto quando não há título;
   - `filterPrerequisiteCandidates`: filtra por tipo + busca (títulos PT/IT e id), **exclui a própria entidade** e marca `alreadyLinked`;
   - `buildAddPrerequisitePayload`: valida pré-requisito vazio/auto-referência e monta o corpo de `POST /api/admin/prerequisites`;
   - `buildPrerequisiteIndex` + `prerequisiteDisplayTitle`: resolvem o título do pré-requisito configurado pelo catálogo no locale da interface (fallback 8 chars do id).
2. **`src/components/admin/teaching/PrerequisitesEditor.tsx`** (novo): `fieldset` "Pré-requisitos" exibido nos 4 formulários de entidade (`LESSON`, `SUPPORT_MATERIAL`, `ASSESSMENT`, `QUESTION`):
   - item novo (`entityId === null`): orientação "Salve o item para configurar pré-requisitos";
   - carrega `GET /api/admin/prerequisites?entityType=&entityId=` + catálogo dos 7 endpoints em paralelo (tipos com falha são ignorados; `403` → aviso de permissão);
   - lista configurados com tipo, título, selo **Bloqueia acesso** × **Informativo** e remoção (`DELETE /api/admin/prerequisites/[id]`);
   - adicionar com checkbox "Bloquear acesso até concluir este pré-requisito", filtro de tipo e busca via `AdminSearchableEntityPicker` (reaproveitado, acessível); erros do servidor (`PREREQUISITE_CYCLE`, duplicidade, etc.) viram toast traduzindo a `messageKey`.
3. **Taxonomia N-N nos formulários** (`TaxonomyMultiPicker`, `idPrefix` distintos):
   - `CoursesLessonForm` (`lesson-taxonomy`): antes não tinha taxonomia; agora grava `categoryIds`/`disciplineIds`/`tagIds` (o contrato de aula já os aceitava desde a 6a). `CoursesLessonsPanel` recebe `taxonomy`; `/admin/ensino/aulas` carrega o snapshot de taxonomia no servidor (falha → `ErrorRetryCallout`) e `AdminCoursesClient` (orquestrador legado) passa `initialTaxonomy`;
   - `ContentMaterialForm`/`useContentMaterialForm` (`material-taxonomy`): troca o picker single por N-N (`disciplineIds`), mantendo `disciplineId` legado = primeira selecionada e `resolveMaterialDisciplineIds` para ler o legado quando `disciplineIds` está vazio;
   - `ExercisesAssessmentForm` (`assessment-taxonomy`) e `ExercisesQuestionForm` (`question-taxonomy`): trocam single por N-N (`disciplineIds`), mantendo `disciplineId` legado = primeira selecionada; `disciplineId` das regras de sorteio acompanha a primeira disciplina.
4. **Quiz sem Aula**: nas páginas fixas (`/admin/ensino/quizzes` → `defaultKind="QUIZ"`, `/admin/ensino/listas` → `EXERCISE_LIST`) o `<select id="a-kind">` fica `disabled` e o payload usa `defaultKind ?? aKind`; o formulário continua sem qualquer campo/validação de Aula (novo Quiz = `assessments.kind='QUIZ'`, Lista = `EXERCISE_LIST`).
5. **A11y**: `aria-label` no campo de quantidade das regras de sorteio (`rulesQuantityLabel`) e no slug (`slugLabel`) do formulário de avaliação; `aria-label` dos `section` de `ModuleLessonsEditor`/`ModuleCoursesEditor`/`FormationCoursesEditor` passou a incluir o título da entidade (elimina `landmark-unique` com múltiplos módulos/formações na página).
6. **i18n pt/it** (paridade exata): namespace novo `adminStudio.prerequisites.*` (25 chaves + 7 tipos) e `adminStudio.taxonomy.classificationLegend`; `adminStudio.exercises.rulesQuantityLabel`.
7. **Testes**:
   - unit `tests/unit/teaching-nn-prerequisites-ui.test.ts` (14 testes): helpers (catálogo por tipo, filtro, payload, título) + render SSR do `PrerequisitesEditor` (novo × configurado, bloqueio, remoção, busca por tipo) e dos 4 formulários (checkboxes N-N marcados, pré-requisitos, kind travado no Quiz, `resolveMaterialDisciplineIds`);
   - e2e `tests/e2e/admin-ensino-relations.spec.ts` (2 testes): (1) `/admin/ensino/formacoes` e `/admin/ensino/modulos` sem stub — criar formação, `422 FORMATION_MIN_COURSES` com 0/1 curso, publicar com 2 cursos, excluir; criar/excluir módulo; axe limpo; (2) criar aula com categoria/disciplina/palavra-chave e conferir os vínculos N-N no banco; criar pergunta, adicionar pré-requisito Aula com "bloquear acesso" (`blocks_access=true` no banco) e remover; criar Quiz sem aula (`assessments.kind='QUIZ'`), excluir; abrir Listas (`EXERCISE_LIST` travado) e Materiais (seletores N-N + bloco de pré-requisitos), axe limpo.

## 2. Decisões

- **Pré-requisitos só na edição:** o bloco não cria vínculos em item novo (`entityId === null`) — exige salvar o item primeiro, porque `POST /api/admin/prerequisites` valida a existência da entidade-alvo (`404`).
- **Catálogo por `GET` das listagens admin** (7 endpoints em paralelo, 1× ao abrir o formulário; `pageSize=100` em aulas): sem rota nova; candidatos filtrados no cliente por tipo/busca; tipos cuja listagem falhar são omitidos sem derrubar o bloco; `403` na lista de pré-requisitos → mensagem "Você não tem permissão para gerenciar pré-requisitos" (EDITOR pode abrir Perguntas/Materiais, mas `lms:manage_curriculum` é ADMIN+2FA).
- **`disciplineIds` N-N + `disciplineId` legado:** os formulários enviam os dois (legado = primeira selecionada; `disciplineIds` completo) porque o schema e as regras de sorteio ainda leem `discipline_id` (DT-10 — limpeza na Fase 9).
- **Quiz sem Aula:** `defaultKind` trava o `<select id="a-kind">` (não some do layout; leitor de tela anuncia o tipo fixo); sem `lesson_id` em nenhum ponto da UI.
- **`setTaxonomy` mantido na interface dos formulários de exercício** (compatibilidade com `ExercisesListsPanel`/`ExercisesBankPanel`/testes), mesmo sem uso interno após o `TaxonomyMultiPicker` (que não cria itens de taxonomia inline).
- **Docs de schema/contratos:** sem mudança de schema/rota na 6b-4 (a `0026` e os contratos foram documentados na 6b-3/6a), então `modelo-dados-der.md`/`contratos-schema-first.md` não mudam neste card.

## 3. Validação executada

- `npm run typecheck` → **exit 0**
- `npm run lint` → **exit 0**
- `npm run test` → **149 arquivos / 1077 testes passed**
- `export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)" && CI=true npm run test:integration` → **31 arquivos / 84 testes passed** (`[strict-skipped] testes=84 executados=84 pulados=0`)
- `npm run build` → **exit 0**
- `export DATABASE_URL=… && PLAYWRIGHT_BROWSERS_PATH="$LOCALAPPDATA/ms-playwright" && npx playwright test tests/e2e/admin-ensino-relations.spec.ts --project=chromium` → **2 passed (17.0 s)**
- `… npx playwright test tests/e2e/admin-lessons-library.spec.ts tests/e2e/admin-studio.spec.ts --project=chromium` → **2 passed (54.2 s)** (regressão do Estúdio; inclui `/admin/ensino/{aulas,materiais,listas,perguntas,cursos}` com axe)

## 4. O que deu errado e como foi corrigido

- **`react-hooks/set-state-in-effect`** no `PrerequisitesEditor`: `setLoading/setUnavailable/setLoadError` síncronos no corpo do `useEffect` → removidos (estado inicial já deriva de `entityId && !hasInitial`; os formulários remontam via `key` por entidade).
- **`@typescript-eslint/no-unused-vars`:** `setTaxonomy` não é mais usado nos formulários de avaliação/pergunta/material após o picker N-N (criação inline de categoria/tag removida) → retirado do destructuring (mantido no tipo/props).
- **Axe (violações pré-existentes encontradas pelo novo e2e):** input de quantidade das regras de sorteio sem rótulo, input de slug da avaliação sem rótulo e `landmark-unique` nos `section` de vínculo de módulo/formação → corrigidos (viram regressão coberta pelo spec).
- **E2E strict mode:** o subtítulo do painel aparece no cabeçalho do shell e no painel (2 elementos) → asserções passaram a mirar os CTAs reais ("Nova formação"/"Novo módulo"); o `<option>` do select colidia com o `getByText` do título do curso → asserção passou a contar "Cursos vinculados: N".
- **Console 422 no e2e:** o caminho negativo de publicação (esperado) gera log de recurso 422 no browser → filtrado no listener (documentado no spec, como o 401 já era).
- **Playwright local:** `PLAYWRIGHT_BROWSERS_PATH` do ambiente global apontava para um diretório sem o `chromium_headless_shell-1260`; execução com `PLAYWRIGHT_BROWSERS_PATH="$LOCALAPPDATA/ms-playwright"` (sem alteração no repo).
- **E2E CI (seed sem categorias):** o `db:seed` do CI cria disciplinas e palavras-chave mas **não** categorias; o spec `admin-ensino-relations` passou a inserir a própria disciplina/categoria/palavra-chave (ids UUID por execução, removidas no `finally`) em vez de depender do seed. O formulário de pergunta pré-seleciona a primeira disciplina do snapshot, então o teste valida a disciplina do teste por `toContain` em `entity_disciplines`.
- **Fixtures de teste:** `FormationRecord.createdAt/updatedAt` e `ModuleRecord.createdAt` são `Date` (não string) — fixtures ajustadas.

## 5. Como verificar

```bash
npm run typecheck && npm run lint
npm run test
npm run build

export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"
CI=true npm run test:integration

export PLAYWRIGHT_BROWSERS_PATH="$LOCALAPPDATA/ms-playwright"
npx playwright test tests/e2e/admin-ensino-relations.spec.ts tests/e2e/admin-lessons-library.spec.ts tests/e2e/admin-studio.spec.ts --project=chromium
```

**Roteiro manual (Estúdio, ADMIN com 2FA):**
1. `/admin/ensino/formacoes`: criar formação (PT/IT) → "Publicar" sem cursos → aviso "Uma formação precisa de pelo menos 2 cursos para ser publicada."; vincular 2 cursos → "Publicar" → badge "Publicado"; excluir.
2. `/admin/ensino/modulos`: criar módulo (título PT/IT, slug opcional), vincular aula/curso e excluir.
3. `/admin/ensino/aulas`: abrir "Nova aula" → bloco "Pré-requisitos" orienta salvar; marcar disciplinas/categorias/palavras-chave → salvar; reabrir "Editar aula" → "Adicionar pré-requisito" (tipo, busca, checkbox "Bloquear acesso…", Adicionar; Remover).
4. `/admin/ensino/quizzes`: abrir "Nova lista ou quiz" → tipo travado em Quiz (com nota mínima), sem campo de Aula → salvar → aparece "Quiz (com nota mínima)".
5. `/admin/ensino/listas`: tipo travado em Lista de Exercícios; `/admin/ensino/materiais` e `/admin/ensino/perguntas`: seletores múltiplos de taxonomia + bloco "Pré-requisitos".

## 6. Pendências e dívidas técnicas (próximas fases do plano)

- **Fase 7 (M5):** Aulas 101 + Aulas Ao Vivo (`live_classes`; `/admin/ensino/aulas-ao-vivo` segue stub).
- **Fase 8 (M6):** Notificações para Alunos.
- **Fase 9 (limpeza):** remover `modules.course_id`, espelho `module_items`, `quizzes` legado, `AdminContentClient`/`AdminCoursesClient`/`AdminExercisesClient`, colunas legadas `discipline_id`/`quizzes.lesson_id` e chaves i18n órfãs (`DT-08`/`DT-10`).
- **Dívidas abertas:** `DT-09` (pré-requisitos de `SUPPORT_MATERIAL`/`QUESTION` são advisory — sem rastreamento de conclusão por aluno) e `DT-10` (fontes duplas legadas do Ensino).
