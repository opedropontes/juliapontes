# ADR-0013 — Biblioteca de Aulas Reutilizáveis entre Cursos

- **Status:** Aceita (pré-go-live — item 9 do PO)
- **Data:** 2026-12-28

## Contexto

`lessons.module_id` é `NOT NULL` e a aula pertence a exatamente um módulo de um curso. O PO pediu CRUD completo de Aulas no admin porque **uma mesma aula pode fazer parte de mais de um curso**. O modelo `module_items` (já existente: `module_id`, `position`, `item_type` `LESSON|QUIZ|EXERCISE_LIST|MATERIAL`, `lesson_id`) já representa vínculo de conteúdo a módulo com unique parcial `(module_id, lesson_id)` e API de attach em `/api/admin/courses/[courseId]/items`.

## Decisão

1. **`lessons` vira biblioteca**: `lessons.module_id` passa a **nullable** (coluna legada, `@deprecated`), mantendo `lesson_translations`, vídeo, duração, `is_free_preview`, `free_access_gate`. O vínculo canônico aula↔curso passa a ser `module_items` (`item_type = 'LESSON'`).
2. **Migração com backfill idempotente**: ao remover o `NOT NULL`, a mesma migração insere `module_items (LESSON)` para toda aula que ainda não tenha vínculo com o seu módulo atual (`WHERE NOT EXISTS`). Nenhuma aula existente perde acesso.
3. **Leituras migradas para `module_items`**: todas as consultas que faziam `lessons.module_id = modules.id` (LMS em `pg-lms.repository.ts`, admin em `pg-admin.repository.ts`) passam a fazer o join via `module_items`, ordenando por `module_items.position`.
   - **Regra de acesso à aula:** a aula está liberada se o usuário tem entitlement `ACTIVE` em **qualquer** curso que a contenha (não mais "o" curso da aula).
   - **Visões administrativas** (fila de submissões, moderação de comentários) escolhem um curso por aula (`DISTINCT ON`/subquery) apenas para exibição.
4. **CRUD de Aulas independente** (`/api/admin/lessons`, permissão `lms:manage_lessons` — ADMIN e EDITOR): listar biblioteca com título PT/IT, duração, contagem de uso; criar/editar aula sem `moduleId`; excluir (cascade) **bloqueado com `409 LESSON_IN_USE`** quando há `lesson_progress` — o fluxo recomendado é desvincular dos módulos (remover `module_items`).
5. **Anexar aula a um curso**: reutiliza `POST /api/admin/courses/[courseId]/items` (`action: "attach"`, `itemType: "LESSON"`, `moduleId`, `lessonId`). `upsertLesson` aceita `moduleId` opcional (legado) e, quando presente, garante o `module_item` correspondente.
6. **Progresso e certificado:** `lesson_progress` e `certificates` continuam referenciando `lesson_id` (progresso é único por aluno+aula, compartilhado entre cursos que usam a aula).

## Consequências

- Uma aula pode aparecer em N módulos de N cursos sem duplicar conteúdo, vídeo, anexos ou traduções.
- Admin ganha uma aba "Aulas" (biblioteca) no `/admin/cursos`; o builder por módulo deixa de criar aula com `moduleId` obrigatório.
- A coluna `lessons.module_id` fica deprecada por uma fase e pode ser removida numa migração futura após auditoria.
- O unique parcial `(module_id, lesson_id)` garante que a mesma aula não é anexada duas vezes ao mesmo módulo.

## Alternativas Consideradas

- **Duplicar a aula por curso (`clone`)** — N cópias para manter (traduções, vídeo, anexos, progresso fragmentado); rejeitado.
- **Tabela nova `course_lessons` (N:N direto curso↔aula)** — ignoraria módulos/free preview/ordenação que `module_items` já resolve; rejeitado.
