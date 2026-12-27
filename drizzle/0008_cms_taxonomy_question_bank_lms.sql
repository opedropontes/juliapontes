-- ============================================================================
-- Migration 0008: Taxonomia Compartilhada, Rich-Text AST, Materiais de Apoio
-- Unificados, Banco de Perguntas Multimídia, Listas/Quizzes e Trilha Mista LMS
-- Fase 9 (Issue #10) — 100% idempotente e retrocompatível
-- ============================================================================

-- 1. Suporte a áudio nativo na biblioteca de mídia (nunca usado em INSERT na mesma transação)
ALTER TYPE "public"."media_asset_kind" ADD VALUE IF NOT EXISTS 'AUDIO_CLIP';--> statement-breakpoint

-- 2. Novos enums
DO $$ BEGIN
  CREATE TYPE "public"."taxonomy_entity_type" AS ENUM ('BLOG_POST', 'SUPPORT_MATERIAL', 'PRODUCT', 'QUESTION', 'ASSESSMENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."cefr_level" AS ENUM ('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."question_difficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."bank_question_type" AS ENUM ('MULTIPLE_CHOICE', 'TRUE_FALSE', 'ESSAY', 'FILL_BLANK');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."assessment_kind" AS ENUM ('QUIZ', 'EXERCISE_LIST');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."assessment_selection_mode" AS ENUM ('MANUAL', 'RANDOM_FIXED', 'RANDOM_PER_ATTEMPT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."module_item_type" AS ENUM ('LESSON', 'QUIZ', 'EXERCISE_LIST', 'MATERIAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."essay_review_status" AS ENUM ('PENDING_REVIEW', 'GRADED', 'SELF_ASSESSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint

-- 3. Taxonomia Compartilhada (Disciplinas, Categorias e Palavras-chave)
CREATE TABLE IF NOT EXISTS "disciplines" (
  "id" uuid PRIMARY KEY NOT NULL,
  "slug" text NOT NULL,
  "legacy_code" text,
  "name_pt" text NOT NULL,
  "name_it" text NOT NULL,
  "description_pt" text,
  "description_it" text,
  "position" integer DEFAULT 0 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "disciplines_slug_unique_idx" ON "disciplines" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "disciplines_legacy_code_unique_idx" ON "disciplines" USING btree ("legacy_code");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "categories" (
  "id" uuid PRIMARY KEY NOT NULL,
  "discipline_id" uuid REFERENCES "public"."disciplines"("id") ON DELETE SET NULL,
  "slug" text NOT NULL,
  "name_pt" text NOT NULL,
  "name_it" text NOT NULL,
  "description_pt" text,
  "description_it" text,
  "position" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "categories_slug_unique_idx" ON "categories" USING btree ("slug");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "categories_discipline_pos_idx" ON "categories" USING btree ("discipline_id", "position");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tags" (
  "id" uuid PRIMARY KEY NOT NULL,
  "slug" text NOT NULL,
  "name_pt" text NOT NULL,
  "name_it" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tags_slug_unique_idx" ON "tags" USING btree ("slug");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "entity_categories" (
  "entity_type" "public"."taxonomy_entity_type" NOT NULL,
  "entity_id" uuid NOT NULL,
  "category_id" uuid NOT NULL REFERENCES "public"."categories"("id") ON DELETE CASCADE,
  CONSTRAINT "entity_categories_pk" PRIMARY KEY ("entity_type", "entity_id", "category_id")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "entity_categories_category_idx" ON "entity_categories" USING btree ("category_id", "entity_type");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "entity_tags" (
  "entity_type" "public"."taxonomy_entity_type" NOT NULL,
  "entity_id" uuid NOT NULL,
  "tag_id" uuid NOT NULL REFERENCES "public"."tags"("id") ON DELETE CASCADE,
  CONSTRAINT "entity_tags_pk" PRIMARY KEY ("entity_type", "entity_id", "tag_id")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "entity_tags_tag_idx" ON "entity_tags" USING btree ("tag_id", "entity_type");--> statement-breakpoint

-- 4. Evolução não-destrutiva de tabelas existentes (Blog, Produtos, Aulas)
ALTER TABLE "blog_posts" ADD COLUMN IF NOT EXISTS "discipline_id" uuid REFERENCES "public"."disciplines"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN IF NOT EXISTS "is_free_area" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN IF NOT EXISTS "free_access_gate" "public"."access_gate" DEFAULT 'PUBLIC' NOT NULL;--> statement-breakpoint
ALTER TABLE "blog_post_translations" ADD COLUMN IF NOT EXISTS "rich_content_json" jsonb;--> statement-breakpoint

ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "discipline_id" uuid REFERENCES "public"."disciplines"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "is_free_area" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "free_access_gate" "public"."access_gate" DEFAULT 'PUBLIC' NOT NULL;--> statement-breakpoint

ALTER TABLE "lessons" ADD COLUMN IF NOT EXISTS "free_access_gate" "public"."access_gate" DEFAULT 'PUBLIC' NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_translations" ADD COLUMN IF NOT EXISTS "rich_content_json" jsonb;--> statement-breakpoint

-- 5. Catálogo Unificado de Materiais de Apoio (substitui o cadastro separado de Área Gratuita)
CREATE TABLE IF NOT EXISTS "support_materials" (
  "id" uuid PRIMARY KEY NOT NULL,
  "discipline_id" uuid REFERENCES "public"."disciplines"("id") ON DELETE SET NULL,
  "legacy_discipline" "public"."content_discipline" DEFAULT 'ITALIAN' NOT NULL,
  "cefr_level" "public"."cefr_level",
  "level_label" text DEFAULT 'A1–A2' NOT NULL,
  "resource_type" "public"."free_resource_type" NOT NULL,
  "is_free_area" boolean DEFAULT false NOT NULL,
  "free_access_gate" "public"."access_gate" DEFAULT 'PUBLIC' NOT NULL,
  "status" "public"."content_status" DEFAULT 'PUBLISHED' NOT NULL,
  "cover_image_path" text,
  "media_asset_id" uuid REFERENCES "public"."media_assets"("id") ON DELETE SET NULL,
  "video_provider" "public"."video_provider",
  "video_external_id" text,
  "duration_label" text,
  "r2_object_key" text,
  "download_file_name" text,
  "download_count" integer DEFAULT 0 NOT NULL,
  "published_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_materials_status_free_idx" ON "support_materials" USING btree ("status", "is_free_area", "published_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_materials_discipline_idx" ON "support_materials" USING btree ("discipline_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "support_material_translations" (
  "id" uuid PRIMARY KEY NOT NULL,
  "material_id" uuid NOT NULL REFERENCES "public"."support_materials"("id") ON DELETE CASCADE,
  "locale" "public"."locale" NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "summary" text NOT NULL,
  "rich_content_json" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "support_material_tr_mat_locale_unique_idx" ON "support_material_translations" USING btree ("material_id", "locale");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "support_material_tr_locale_slug_unique_idx" ON "support_material_translations" USING btree ("locale", "slug");--> statement-breakpoint

-- 6. Banco de Perguntas Multimídia (4 tipos + CEFR + Dificuldade)
CREATE TABLE IF NOT EXISTS "question_bank_items" (
  "id" uuid PRIMARY KEY NOT NULL,
  "discipline_id" uuid REFERENCES "public"."disciplines"("id") ON DELETE SET NULL,
  "question_type" "public"."bank_question_type" NOT NULL,
  "cefr_level" "public"."cefr_level" DEFAULT 'A1' NOT NULL,
  "difficulty" "public"."question_difficulty" DEFAULT 'MEDIUM' NOT NULL,
  "prompt_pt" text,
  "prompt_it" text,
  "options_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "correct_answer" text,
  "explanation_pt" text,
  "explanation_it" text,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_by_user_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "question_bank_items_prompt_required" CHECK (
    COALESCE(btrim("prompt_pt"), '') <> '' OR COALESCE(btrim("prompt_it"), '') <> ''
  )
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "question_bank_filter_idx" ON "question_bank_items" USING btree ("is_active", "discipline_id", "cefr_level", "difficulty", "question_type");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "question_bank_media" (
  "id" uuid PRIMARY KEY NOT NULL,
  "question_id" uuid NOT NULL REFERENCES "public"."question_bank_items"("id") ON DELETE CASCADE,
  "media_kind" text NOT NULL,
  "media_asset_id" uuid REFERENCES "public"."media_assets"("id") ON DELETE CASCADE,
  "video_provider" "public"."video_provider",
  "video_external_id" text,
  "caption_pt" text,
  "caption_it" text,
  "position" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "question_bank_media_kind_check" CHECK ("media_kind" IN ('AUDIO', 'IMAGE', 'VIDEO'))
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "question_bank_media_question_idx" ON "question_bank_media" USING btree ("question_id", "position");--> statement-breakpoint

-- 7. Avaliações Unificadas (Quizzes e Listas de Exercícios)
CREATE TABLE IF NOT EXISTS "assessments" (
  "id" uuid PRIMARY KEY NOT NULL,
  "kind" "public"."assessment_kind" NOT NULL,
  "selection_mode" "public"."assessment_selection_mode" DEFAULT 'MANUAL' NOT NULL,
  "discipline_id" uuid REFERENCES "public"."disciplines"("id") ON DELETE SET NULL,
  "cefr_level" "public"."cefr_level",
  "difficulty" "public"."question_difficulty",
  "slug" text NOT NULL,
  "title_pt" text,
  "title_it" text,
  "description_pt" text,
  "description_it" text,
  "passing_score_pct" integer DEFAULT 70 NOT NULL,
  "show_model_answer_immediately" boolean DEFAULT true NOT NULL,
  "is_free_area" boolean DEFAULT false NOT NULL,
  "free_access_gate" "public"."access_gate" DEFAULT 'PUBLIC' NOT NULL,
  "status" "public"."content_status" DEFAULT 'PUBLISHED' NOT NULL,
  "legacy_quiz_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "assessments_passing_score_range" CHECK ("passing_score_pct" >= 0 AND "passing_score_pct" <= 100),
  CONSTRAINT "assessments_title_required" CHECK (
    COALESCE(btrim("title_pt"), '') <> '' OR COALESCE(btrim("title_it"), '') <> ''
  )
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "assessments_slug_unique_idx" ON "assessments" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "assessments_legacy_quiz_unique_idx" ON "assessments" USING btree ("legacy_quiz_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assessments_status_free_idx" ON "assessments" USING btree ("status", "is_free_area", "kind");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "assessment_items" (
  "id" uuid PRIMARY KEY NOT NULL,
  "assessment_id" uuid NOT NULL REFERENCES "public"."assessments"("id") ON DELETE CASCADE,
  "question_id" uuid NOT NULL REFERENCES "public"."question_bank_items"("id") ON DELETE CASCADE,
  "position" integer DEFAULT 1 NOT NULL,
  "points" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "assessment_items_points_positive" CHECK ("points" > 0)
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "assessment_items_unique_pair_idx" ON "assessment_items" USING btree ("assessment_id", "question_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assessment_items_pos_idx" ON "assessment_items" USING btree ("assessment_id", "position");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "assessment_random_rules" (
  "id" uuid PRIMARY KEY NOT NULL,
  "assessment_id" uuid NOT NULL REFERENCES "public"."assessments"("id") ON DELETE CASCADE,
  "position" integer DEFAULT 1 NOT NULL,
  "discipline_id" uuid REFERENCES "public"."disciplines"("id") ON DELETE SET NULL,
  "cefr_levels_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "difficulties_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "question_types_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "category_ids_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "tag_ids_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "question_count" integer DEFAULT 5 NOT NULL,
  CONSTRAINT "assessment_random_rules_count_range" CHECK ("question_count" >= 1 AND "question_count" <= 100)
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assessment_random_rules_assessment_idx" ON "assessment_random_rules" USING btree ("assessment_id", "position");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "assessment_attempts" (
  "id" uuid PRIMARY KEY NOT NULL,
  "assessment_id" uuid NOT NULL REFERENCES "public"."assessments"("id") ON DELETE CASCADE,
  "course_id" uuid REFERENCES "public"."courses"("id") ON DELETE SET NULL,
  "user_id" uuid REFERENCES "public"."users"("id") ON DELETE CASCADE,
  "context_mode" text DEFAULT 'ENROLLED' NOT NULL,
  "question_snapshot_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "answers_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "objective_score_pct" integer,
  "passed" boolean,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "submitted_at" timestamp with time zone,
  CONSTRAINT "assessment_attempts_context_check" CHECK ("context_mode" IN ('ENROLLED', 'FREE_AREA'))
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assessment_attempts_user_idx" ON "assessment_attempts" USING btree ("user_id", "assessment_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "assessment_essay_answers" (
  "id" uuid PRIMARY KEY NOT NULL,
  "attempt_id" uuid NOT NULL REFERENCES "public"."assessment_attempts"("id") ON DELETE CASCADE,
  "question_id" uuid NOT NULL REFERENCES "public"."question_bank_items"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
  "answer_text" text NOT NULL,
  "status" "public"."essay_review_status" DEFAULT 'PENDING_REVIEW' NOT NULL,
  "teacher_feedback_text" text,
  "grade" text,
  "graded_by_user_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
  "graded_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "assessment_essay_answers_unique_idx" ON "assessment_essay_answers" USING btree ("attempt_id", "question_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assessment_essay_answers_status_idx" ON "assessment_essay_answers" USING btree ("status", "created_at");--> statement-breakpoint

-- 8. Trilha Mista Ordenada de Módulos (Aulas, Quizzes, Listas, Materiais)
CREATE TABLE IF NOT EXISTS "module_items" (
  "id" uuid PRIMARY KEY NOT NULL,
  "module_id" uuid NOT NULL REFERENCES "public"."modules"("id") ON DELETE CASCADE,
  "position" integer DEFAULT 1 NOT NULL,
  "item_type" "public"."module_item_type" NOT NULL,
  "lesson_id" uuid REFERENCES "public"."lessons"("id") ON DELETE CASCADE,
  "assessment_id" uuid REFERENCES "public"."assessments"("id") ON DELETE CASCADE,
  "material_id" uuid REFERENCES "public"."support_materials"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "module_items_module_pos_idx" ON "module_items" USING btree ("module_id", "position");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "module_items_lesson_unique_idx" ON "module_items" USING btree ("module_id", "lesson_id") WHERE "lesson_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "module_items_assessment_unique_idx" ON "module_items" USING btree ("module_id", "assessment_id") WHERE "assessment_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "module_items_material_unique_idx" ON "module_items" USING btree ("module_id", "material_id") WHERE "material_id" IS NOT NULL;--> statement-breakpoint

-- 9. Backfill idempotente de dados existentes (zero perda)
INSERT INTO "disciplines" ("id", "slug", "legacy_code", "name_pt", "name_it", "description_pt", "description_it", "position", "is_active")
VALUES
  ('01950900-0000-7000-8000-000000000001', 'italiano', 'ITALIAN', 'Italiano', 'Italiano', 'Língua, gramática e cultura italiana para todos os níveis.', 'Lingua, grammatica e cultura italiana per tutti i livelli.', 1, true),
  ('01950900-0000-7000-8000-000000000002', 'portugues', 'PORTUGUESE', 'Português', 'Portoghese', 'Língua portuguesa, redação e português para estrangeiros.', 'Lingua portoghese, scrittura e portoghese per stranieri.', 2, true)
ON CONFLICT DO NOTHING;--> statement-breakpoint

UPDATE "blog_posts"
SET "discipline_id" = CASE
  WHEN "discipline" = 'PORTUGUESE' THEN '01950900-0000-7000-8000-000000000002'::uuid
  ELSE '01950900-0000-7000-8000-000000000001'::uuid
END
WHERE "discipline_id" IS NULL;--> statement-breakpoint

UPDATE "products"
SET "discipline_id" = CASE
  WHEN "discipline" = 'PORTUGUESE' THEN '01950900-0000-7000-8000-000000000002'::uuid
  WHEN "discipline" = 'ITALIAN' THEN '01950900-0000-7000-8000-000000000001'::uuid
  ELSE NULL
END
WHERE "discipline_id" IS NULL;--> statement-breakpoint

-- Migra free_resources existentes -> support_materials (preservando UUIDs, slugs e downloads)
INSERT INTO "support_materials" (
  "id", "discipline_id", "legacy_discipline", "cefr_level", "level_label",
  "resource_type", "is_free_area", "free_access_gate", "status",
  "cover_image_path", "video_provider", "video_external_id", "duration_label",
  "r2_object_key", "download_file_name", "download_count", "published_at",
  "created_at", "updated_at"
)
SELECT
  fr."id",
  CASE
    WHEN fr."discipline" = 'PORTUGUESE' THEN '01950900-0000-7000-8000-000000000002'::uuid
    ELSE '01950900-0000-7000-8000-000000000001'::uuid
  END,
  fr."discipline",
  CASE
    WHEN fr."level_label" ILIKE '%C2%' THEN 'C2'::"public"."cefr_level"
    WHEN fr."level_label" ILIKE '%C1%' THEN 'C1'::"public"."cefr_level"
    WHEN fr."level_label" ILIKE '%B2%' THEN 'B2'::"public"."cefr_level"
    WHEN fr."level_label" ILIKE '%B1%' THEN 'B1'::"public"."cefr_level"
    WHEN fr."level_label" ILIKE '%A2%' THEN 'A2'::"public"."cefr_level"
    ELSE 'A1'::"public"."cefr_level"
  END,
  fr."level_label",
  fr."resource_type",
  true,
  fr."access_gate",
  fr."status",
  fr."cover_image_path",
  fr."video_provider",
  fr."video_external_id",
  fr."duration_label",
  fr."r2_object_key",
  fr."download_file_name",
  fr."download_count",
  fr."published_at",
  fr."created_at",
  fr."updated_at"
FROM "free_resources" fr
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint

INSERT INTO "support_material_translations" (
  "id", "material_id", "locale", "slug", "title", "summary", "created_at", "updated_at"
)
SELECT
  frt."id", frt."resource_id", frt."locale", frt."slug", frt."title", frt."summary",
  frt."created_at", frt."updated_at"
FROM "free_resource_translations" frt
WHERE EXISTS (SELECT 1 FROM "support_materials" sm WHERE sm."id" = frt."resource_id")
ON CONFLICT DO NOTHING;--> statement-breakpoint

-- Migra lessons existentes -> module_items
INSERT INTO "module_items" ("id", "module_id", "position", "item_type", "lesson_id")
SELECT
  gen_random_uuid(), l."module_id", l."position", 'LESSON'::"public"."module_item_type", l."id"
FROM "lessons" l
WHERE NOT EXISTS (
  SELECT 1 FROM "module_items" mi WHERE mi."module_id" = l."module_id" AND mi."lesson_id" = l."id"
);--> statement-breakpoint

-- Migra quizzes existentes -> assessments + question_bank_items + assessment_items + module_items
INSERT INTO "assessments" (
  "id", "kind", "selection_mode", "discipline_id", "slug",
  "title_pt", "title_it", "passing_score_pct", "is_free_area",
  "free_access_gate", "status", "legacy_quiz_id"
)
SELECT
  q."id",
  'QUIZ'::"public"."assessment_kind",
  'MANUAL'::"public"."assessment_selection_mode",
  p."discipline_id",
  'quiz-' || q."id"::text,
  q."title_pt",
  q."title_it",
  q."passing_score_pct",
  false,
  'PUBLIC'::"public"."access_gate",
  'PUBLISHED'::"public"."content_status",
  q."id"
FROM "quizzes" q
INNER JOIN "lessons" l ON l."id" = q."lesson_id"
INNER JOIN "modules" m ON m."id" = l."module_id"
INNER JOIN "courses" c ON c."id" = m."course_id"
INNER JOIN "products" p ON p."id" = c."product_id"
ON CONFLICT ("legacy_quiz_id") DO NOTHING;--> statement-breakpoint

INSERT INTO "question_bank_items" (
  "id", "discipline_id", "question_type", "cefr_level", "difficulty",
  "prompt_pt", "prompt_it", "options_json", "correct_answer",
  "explanation_pt", "explanation_it", "is_active"
)
SELECT
  qq."id",
  a."discipline_id",
  CASE
    WHEN qq."question_type" = 'FILL_BLANK' THEN 'FILL_BLANK'::"public"."bank_question_type"
    ELSE 'MULTIPLE_CHOICE'::"public"."bank_question_type"
  END,
  'A1'::"public"."cefr_level",
  'MEDIUM'::"public"."question_difficulty",
  qq."prompt_pt",
  qq."prompt_it",
  qq."options_json",
  qq."correct_answer",
  qq."explanation_pt",
  qq."explanation_it",
  true
FROM "quiz_questions" qq
INNER JOIN "assessments" a ON a."legacy_quiz_id" = qq."quiz_id"
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint

INSERT INTO "assessment_items" ("id", "assessment_id", "question_id", "position", "points")
SELECT
  gen_random_uuid(), a."id", qq."id", qq."position", 1
FROM "quiz_questions" qq
INNER JOIN "assessments" a ON a."legacy_quiz_id" = qq."quiz_id"
ON CONFLICT ("assessment_id", "question_id") DO NOTHING;--> statement-breakpoint

INSERT INTO "module_items" ("id", "module_id", "position", "item_type", "assessment_id")
SELECT
  gen_random_uuid(), l."module_id", l."position" + 1000, 'QUIZ'::"public"."module_item_type", a."id"
FROM "quizzes" q
INNER JOIN "lessons" l ON l."id" = q."lesson_id"
INNER JOIN "assessments" a ON a."legacy_quiz_id" = q."id"
WHERE NOT EXISTS (
  SELECT 1 FROM "module_items" mi WHERE mi."module_id" = l."module_id" AND mi."assessment_id" = a."id"
);
