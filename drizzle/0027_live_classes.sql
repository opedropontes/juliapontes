CREATE TYPE "public"."live_class_link_type" AS ENUM('COURSE', 'FORMATION');--> statement-breakpoint
CREATE TABLE "live_class_links" (
	"live_class_id" uuid NOT NULL,
	"link_type" "live_class_link_type" NOT NULL,
	"link_id" uuid NOT NULL,
	CONSTRAINT "live_class_links_live_class_id_link_type_link_id_pk" PRIMARY KEY("live_class_id","link_type","link_id")
);
--> statement-breakpoint
CREATE TABLE "live_classes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title_pt" text NOT NULL,
	"title_it" text NOT NULL,
	"description_pt" text DEFAULT '' NOT NULL,
	"description_it" text DEFAULT '' NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"meeting_provider" "meeting_provider" DEFAULT 'ZOOM' NOT NULL,
	"meeting_url" text,
	"max_seats" integer DEFAULT 0 NOT NULL,
	"enrolled_count" integer DEFAULT 0 NOT NULL,
	"product_id" uuid,
	"status" "content_status" DEFAULT 'DRAFT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "live_classes_enrolled_lte_max_seats" CHECK ("live_classes"."enrolled_count" >= 0 AND "live_classes"."max_seats" >= 0 AND ("live_classes"."max_seats" = 0 OR "live_classes"."enrolled_count" <= "live_classes"."max_seats"))
);
--> statement-breakpoint
ALTER TABLE "live_class_links" ADD CONSTRAINT "live_class_links_live_class_id_live_classes_id_fk" FOREIGN KEY ("live_class_id") REFERENCES "public"."live_classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_classes" ADD CONSTRAINT "live_classes_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "live_class_links_target_idx" ON "live_class_links" USING btree ("link_type","link_id");--> statement-breakpoint
CREATE INDEX "live_classes_starts_at_idx" ON "live_classes" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "live_classes_product_id_idx" ON "live_classes" USING btree ("product_id");--> statement-breakpoint
-- Backfill M5 (fase 7, #119): cohorts (legado) → live_classes. Mapeamento:
--   id → id (preservado); name → title_pt e title_it; schedule_description_pt/it → description_pt/it;
--   starts_at, ends_at, meeting_provider, meeting_url, max_seats, enrolled_count, product_id → idênticos;
--   status → 'PUBLISHED' (turmas legadas já estavam em uso); created_at/updated_at preservados; deleted_at NULL.
--   live_class_links não é inferido no backfill. Idempotente: ON CONFLICT ("id") DO NOTHING.
INSERT INTO "live_classes" ("id", "title_pt", "title_it", "description_pt", "description_it", "starts_at", "ends_at", "meeting_provider", "meeting_url", "max_seats", "enrolled_count", "product_id", "status", "created_at", "updated_at", "deleted_at")
SELECT "id", "name", "name", "schedule_description_pt", "schedule_description_it", "starts_at", "ends_at", "meeting_provider", "meeting_url", "max_seats", "enrolled_count", "product_id", 'PUBLISHED', "created_at", "updated_at", NULL
FROM "cohorts"
ON CONFLICT ("id") DO NOTHING;
