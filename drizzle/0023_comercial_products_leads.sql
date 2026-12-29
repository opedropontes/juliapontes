CREATE TYPE "public"."product_sellable_enum" AS ENUM('MATERIAL', 'LESSON', 'COURSE', 'FORMATION', 'LIVE_CLASS', 'SUBSCRIPTION_PLAN', 'LESSON_PACK_101');--> statement-breakpoint
CREATE TABLE "lead_notes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"lead_id" uuid NOT NULL,
	"author_user_id" uuid,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lead_stages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"is_won" boolean DEFAULT false NOT NULL,
	"is_lost" boolean DEFAULT false NOT NULL,
	"color" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"stage_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"phone" text,
	"locale" "locale" DEFAULT 'pt' NOT NULL,
	"source" text,
	"status_note" text,
	"converted_user_id" uuid,
	"converted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "sellable_type" "product_sellable_enum";--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "sellable_id" uuid;--> statement-breakpoint
ALTER TABLE "lead_notes" ADD CONSTRAINT "lead_notes_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_notes" ADD CONSTRAINT "lead_notes_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_stage_id_lead_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."lead_stages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_converted_user_id_users_id_fk" FOREIGN KEY ("converted_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lead_notes_lead_id_idx" ON "lead_notes" USING btree ("lead_id","created_at","id");--> statement-breakpoint
CREATE INDEX "lead_stages_position_idx" ON "lead_stages" USING btree ("position","id");--> statement-breakpoint
CREATE INDEX "leads_stage_pos_idx" ON "leads" USING btree ("stage_id","position","id");--> statement-breakpoint
CREATE INDEX "leads_deleted_at_idx" ON "leads" USING btree ("deleted_at");--> statement-breakpoint
CREATE INDEX "products_sellable_idx" ON "products" USING btree ("sellable_type","sellable_id");--> statement-breakpoint
CREATE UNIQUE INDEX "products_sellable_unique_idx" ON "products" USING btree ("sellable_type","sellable_id") WHERE "products"."deleted_at" IS NULL;
--> statement-breakpoint
-- Backfill M3 (juliapontes#111): todo produto existente com curso vinculado vira casca do COURSE.
UPDATE "products" p
SET "sellable_type" = 'COURSE', "sellable_id" = c."id"
FROM "courses" c
WHERE c."product_id" = p."id";
--> statement-breakpoint
-- Seed das 5 etapas padrão do funil de leads (configuráveis em /admin/comercial/leads).
INSERT INTO "lead_stages" ("id", "name", "position", "is_won", "is_lost", "color", "created_at") VALUES
	('01950700-0000-7000-8000-000000000001', 'Novo', 0, false, false, NULL, now()),
	('01950700-0000-7000-8000-000000000002', 'Contatado', 1, false, false, NULL, now()),
	('01950700-0000-7000-8000-000000000003', 'Proposta', 2, false, false, NULL, now()),
	('01950700-0000-7000-8000-000000000004', 'Cliente', 3, true, false, NULL, now()),
	('01950700-0000-7000-8000-000000000005', 'Perdido', 4, false, true, NULL, now());
