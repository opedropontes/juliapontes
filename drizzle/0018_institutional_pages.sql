CREATE TABLE "institutional_page_translations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"page_id" uuid NOT NULL,
	"locale" "locale" NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"rich_content_json" jsonb,
	"seo_title" text,
	"seo_description" text
);
--> statement-breakpoint
CREATE TABLE "institutional_pages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"status" "content_status" DEFAULT 'DRAFT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "institutional_page_translations" ADD CONSTRAINT "institutional_page_translations_page_id_institutional_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."institutional_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "institutional_page_translations_page_locale_unique_idx" ON "institutional_page_translations" USING btree ("page_id","locale");--> statement-breakpoint
CREATE UNIQUE INDEX "institutional_pages_slug_unique_idx" ON "institutional_pages" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "institutional_pages_status_idx" ON "institutional_pages" USING btree ("status");