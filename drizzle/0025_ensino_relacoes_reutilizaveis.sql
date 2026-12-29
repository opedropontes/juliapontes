CREATE TYPE "public"."content_link_child" AS ENUM('SUPPORT_MATERIAL', 'ASSESSMENT');--> statement-breakpoint
CREATE TYPE "public"."content_link_parent" AS ENUM('LESSON', 'MODULE', 'COURSE', 'FORMATION');--> statement-breakpoint
CREATE TYPE "public"."teaching_entity_type" AS ENUM('SUPPORT_MATERIAL', 'LESSON', 'QUESTION', 'ASSESSMENT', 'MODULE', 'COURSE', 'FORMATION');--> statement-breakpoint
CREATE TABLE "content_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"parent_type" "content_link_parent" NOT NULL,
	"parent_id" uuid NOT NULL,
	"child_type" "content_link_child" NOT NULL,
	"child_id" uuid NOT NULL,
	"position" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "course_modules" (
	"course_id" uuid NOT NULL,
	"module_id" uuid NOT NULL,
	"position" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "course_modules_course_id_module_id_pk" PRIMARY KEY("course_id","module_id")
);
--> statement-breakpoint
CREATE TABLE "formation_courses" (
	"formation_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"position" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "formation_courses_formation_id_course_id_pk" PRIMARY KEY("formation_id","course_id")
);
--> statement-breakpoint
CREATE TABLE "formation_translations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"formation_id" uuid NOT NULL,
	"locale" "locale" NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"description" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "formations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"status" "content_status" DEFAULT 'DRAFT' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "module_lessons" (
	"module_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"position" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "module_lessons_module_id_lesson_id_pk" PRIMARY KEY("module_id","lesson_id")
);
--> statement-breakpoint
CREATE TABLE "prerequisites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_type" "teaching_entity_type" NOT NULL,
	"entity_id" uuid NOT NULL,
	"prerequisite_type" "teaching_entity_type" NOT NULL,
	"prerequisite_id" uuid NOT NULL,
	"blocks_access" boolean DEFAULT false NOT NULL,
	CONSTRAINT "prerequisites_not_self" CHECK (NOT ("prerequisites"."entity_type" = "prerequisites"."prerequisite_type" AND "prerequisites"."entity_id" = "prerequisites"."prerequisite_id"))
);
--> statement-breakpoint
ALTER TABLE "modules" ALTER COLUMN "course_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "quizzes" ALTER COLUMN "lesson_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "modules" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "modules" ADD COLUMN "status" "content_status" DEFAULT 'DRAFT' NOT NULL;--> statement-breakpoint
ALTER TABLE "modules" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "course_modules" ADD CONSTRAINT "course_modules_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_modules" ADD CONSTRAINT "course_modules_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formation_courses" ADD CONSTRAINT "formation_courses_formation_id_formations_id_fk" FOREIGN KEY ("formation_id") REFERENCES "public"."formations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formation_courses" ADD CONSTRAINT "formation_courses_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formation_translations" ADD CONSTRAINT "formation_translations_formation_id_formations_id_fk" FOREIGN KEY ("formation_id") REFERENCES "public"."formations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_lessons" ADD CONSTRAINT "module_lessons_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_lessons" ADD CONSTRAINT "module_lessons_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "content_links_unique_idx" ON "content_links" USING btree ("parent_type","parent_id","child_type","child_id");--> statement-breakpoint
CREATE INDEX "content_links_parent_pos_idx" ON "content_links" USING btree ("parent_type","parent_id","position");--> statement-breakpoint
CREATE INDEX "content_links_child_idx" ON "content_links" USING btree ("child_type","child_id");--> statement-breakpoint
CREATE INDEX "course_modules_course_pos_idx" ON "course_modules" USING btree ("course_id","position");--> statement-breakpoint
CREATE INDEX "formation_courses_formation_pos_idx" ON "formation_courses" USING btree ("formation_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "formation_tr_formation_locale_unique_idx" ON "formation_translations" USING btree ("formation_id","locale");--> statement-breakpoint
CREATE UNIQUE INDEX "formations_slug_unique_idx" ON "formations" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "module_lessons_module_pos_idx" ON "module_lessons" USING btree ("module_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "prerequisites_unique_idx" ON "prerequisites" USING btree ("entity_type","entity_id","prerequisite_type","prerequisite_id");--> statement-breakpoint
CREATE INDEX "prerequisites_entity_idx" ON "prerequisites" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "prerequisites_prereq_idx" ON "prerequisites" USING btree ("prerequisite_type","prerequisite_id");--> statement-breakpoint
CREATE UNIQUE INDEX "modules_slug_unique_idx" ON "modules" USING btree ("slug");--> statement-breakpoint
-- Backfill M2 (juliapontes#115): todo módulo legado com course_id vira vínculo canônico em course_modules.
INSERT INTO "course_modules" ("course_id", "module_id", "position")
SELECT "course_id", "id", "position" FROM "modules" WHERE "course_id" IS NOT NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Backfill M2: aulas já vinculadas a módulos (module_items LESSON) espelhadas em module_lessons.
INSERT INTO "module_lessons" ("module_id", "lesson_id", "position")
SELECT "module_id", "lesson_id", "position" FROM "module_items" WHERE "item_type" = 'LESSON' AND "lesson_id" IS NOT NULL
ON CONFLICT DO NOTHING;
