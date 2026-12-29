CREATE TYPE "public"."newsletter_status" AS ENUM('PENDING', 'CONFIRMED', 'UNSUBSCRIBED');--> statement-breakpoint
CREATE TABLE "newsletter_subscribers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"locale" "locale" DEFAULT 'pt' NOT NULL,
	"status" "newsletter_status" DEFAULT 'PENDING' NOT NULL,
	"consent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"unsubscribed_at" timestamp with time zone,
	"source" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX "newsletter_subscribers_email_unique_idx" ON "newsletter_subscribers" USING btree (lower("email"));