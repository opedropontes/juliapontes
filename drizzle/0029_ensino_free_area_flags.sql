ALTER TABLE "assessments" ADD COLUMN "free_area_until" date;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "is_free_area" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "free_area_until" date;--> statement-breakpoint
ALTER TABLE "formations" ADD COLUMN "is_free_area" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "formations" ADD COLUMN "free_area_until" date;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "is_free_area" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "free_area_until" date;--> statement-breakpoint
ALTER TABLE "modules" ADD COLUMN "is_free_area" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "modules" ADD COLUMN "free_area_until" date;--> statement-breakpoint
ALTER TABLE "support_materials" ADD COLUMN "free_area_until" date;