CREATE TYPE "public"."navigation_item_area" AS ENUM('HEADER', 'FOOTER');--> statement-breakpoint
CREATE TABLE "navigation_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"area" "navigation_item_area" NOT NULL,
	"href" text NOT NULL,
	"label_pt" text NOT NULL,
	"label_it" text NOT NULL,
	"position" integer DEFAULT 1 NOT NULL,
	"is_visible" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_texts" (
	"key" text NOT NULL,
	"locale" "locale" NOT NULL,
	"value" text NOT NULL,
	"updated_by_user_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_texts_key_locale_pk" PRIMARY KEY("key","locale")
);
--> statement-breakpoint
ALTER TABLE "site_texts" ADD CONSTRAINT "site_texts_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "navigation_items_area_pos_idx" ON "navigation_items" USING btree ("area","position");