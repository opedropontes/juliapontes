-- Migração de dados (Estúdio IA v2, fase 6b — juliapontes#117):
-- backfill idempotente de `module_items` para as tabelas canônicas do Ensino:
--   * aulas de módulo (`item_type = 'LESSON'`) → `module_lessons`;
--   * materiais (`item_type = 'MATERIAL'`) → `content_links(MODULE → SUPPORT_MATERIAL)`;
--   * quizzes e listas (`item_type IN ('QUIZ', 'EXERCISE_LIST')`) → `content_links(MODULE → ASSESSMENT)`.
-- Todo `module_items` tem pai MODULE (a tabela referencia apenas `module_id`); não há item com pai
-- LESSON a migrar — `parent_type = 'LESSON'` fica reservado aos vínculos de material/avaliação
-- anexados a uma aula via `ContentLinksService`. `id`/`created_at` do item são preservados em
-- `content_links` para rastreabilidade. `ON CONFLICT DO NOTHING` torna a reexecução inócua.
INSERT INTO "module_lessons" ("module_id", "lesson_id", "position")
SELECT "module_id", "lesson_id", "position"
FROM "module_items"
WHERE "item_type" = 'LESSON' AND "lesson_id" IS NOT NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "content_links" ("id", "parent_type", "parent_id", "child_type", "child_id", "position", "created_at")
SELECT "id", 'MODULE', "module_id", 'SUPPORT_MATERIAL', "material_id", "position", "created_at"
FROM "module_items"
WHERE "item_type" = 'MATERIAL' AND "material_id" IS NOT NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "content_links" ("id", "parent_type", "parent_id", "child_type", "child_id", "position", "created_at")
SELECT "id", 'MODULE', "module_id", 'ASSESSMENT', "assessment_id", "position", "created_at"
FROM "module_items"
WHERE "item_type" IN ('QUIZ', 'EXERCISE_LIST') AND "assessment_id" IS NOT NULL
ON CONFLICT DO NOTHING;
