CREATE TYPE "public"."media_asset_kind" AS ENUM('IMAGE', 'VIDEO_CLIP', 'DOCUMENT');--> statement-breakpoint
CREATE TYPE "public"."media_source_provider" AS ENUM('UPLOAD', 'UNSPLASH', 'PEXELS', 'PIXABAY');--> statement-breakpoint
CREATE TABLE "media_assets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" "media_asset_kind" DEFAULT 'IMAGE' NOT NULL,
	"source_provider" "media_source_provider" DEFAULT 'UPLOAD' NOT NULL,
	"external_id" text,
	"r2_object_key" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"width" integer,
	"height" integer,
	"alt_pt" text NOT NULL,
	"alt_it" text,
	"author_name" text,
	"author_url" text,
	"license_label" text,
	"uploaded_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_assets_size_positive" CHECK ("media_assets"."file_size_bytes" > 0)
);
--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_assets_kind_created_idx" ON "media_assets" USING btree ("kind","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "media_assets_r2_object_key_unique_idx" ON "media_assets" USING btree ("r2_object_key");