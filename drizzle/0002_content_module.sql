CREATE TYPE "public"."access_gate" AS ENUM('PUBLIC', 'FREE_ACCOUNT');--> statement-breakpoint
CREATE TYPE "public"."content_discipline" AS ENUM('ITALIAN', 'PORTUGUESE', 'CULTURE');--> statement-breakpoint
CREATE TYPE "public"."content_status" AS ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."free_resource_type" AS ENUM('VIDEO_LESSON', 'PDF_GUIDE', 'AUDIO', 'EXERCISE_SHEET');--> statement-breakpoint
CREATE TYPE "public"."video_provider" AS ENUM('YOUTUBE', 'BUNNY_STREAM', 'CLOUDFLARE_STREAM');--> statement-breakpoint
CREATE TABLE "blog_post_translations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"post_id" uuid NOT NULL,
	"locale" "locale" NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"excerpt" text NOT NULL,
	"content_json" jsonb NOT NULL,
	"seo_title" text,
	"seo_description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "blog_posts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"discipline" "content_discipline" DEFAULT 'ITALIAN' NOT NULL,
	"status" "content_status" DEFAULT 'DRAFT' NOT NULL,
	"cover_image_path" text,
	"reading_minutes" integer DEFAULT 5 NOT NULL,
	"author_user_id" uuid,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"locale" "locale" DEFAULT 'pt' NOT NULL,
	"subject" text NOT NULL,
	"message" text NOT NULL,
	"ip_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "free_resource_translations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"resource_id" uuid NOT NULL,
	"locale" "locale" NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "free_resources" (
	"id" uuid PRIMARY KEY NOT NULL,
	"discipline" "content_discipline" DEFAULT 'ITALIAN' NOT NULL,
	"level_label" text DEFAULT 'A1–A2' NOT NULL,
	"resource_type" "free_resource_type" NOT NULL,
	"access_gate" "access_gate" DEFAULT 'PUBLIC' NOT NULL,
	"status" "content_status" DEFAULT 'PUBLISHED' NOT NULL,
	"cover_image_path" text,
	"video_provider" "video_provider",
	"video_external_id" text,
	"duration_label" text,
	"r2_object_key" text,
	"download_file_name" text,
	"download_count" integer DEFAULT 0 NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value_json" jsonb NOT NULL,
	"updated_by_user_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "blog_post_translations" ADD CONSTRAINT "blog_post_translations_post_id_blog_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."blog_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "free_resource_translations" ADD CONSTRAINT "free_resource_translations_resource_id_free_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."free_resources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "blog_post_translations_post_locale_unique" ON "blog_post_translations" USING btree ("post_id","locale");--> statement-breakpoint
CREATE UNIQUE INDEX "blog_post_translations_locale_slug_unique" ON "blog_post_translations" USING btree ("locale","slug");--> statement-breakpoint
CREATE INDEX "blog_posts_status_published_idx" ON "blog_posts" USING btree ("status","published_at");--> statement-breakpoint
CREATE INDEX "contact_messages_created_idx" ON "contact_messages" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "free_resource_translations_res_locale_unique" ON "free_resource_translations" USING btree ("resource_id","locale");--> statement-breakpoint
CREATE UNIQUE INDEX "free_resource_translations_locale_slug_unique" ON "free_resource_translations" USING btree ("locale","slug");--> statement-breakpoint
CREATE INDEX "free_resources_status_published_idx" ON "free_resources" USING btree ("status","published_at");