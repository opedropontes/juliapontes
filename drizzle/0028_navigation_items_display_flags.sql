ALTER TABLE "public"."navigation_items" ADD COLUMN "show_in_header" boolean;--> statement-breakpoint
ALTER TABLE "public"."navigation_items" ADD COLUMN "show_in_footer" boolean;--> statement-breakpoint
UPDATE "public"."navigation_items" SET "show_in_header" = ("area" = 'HEADER'), "show_in_footer" = ("area" = 'FOOTER');--> statement-breakpoint
ALTER TABLE "public"."navigation_items" ALTER COLUMN "show_in_header" SET DEFAULT true;--> statement-breakpoint
ALTER TABLE "public"."navigation_items" ALTER COLUMN "show_in_header" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "public"."navigation_items" ALTER COLUMN "show_in_footer" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "public"."navigation_items" ALTER COLUMN "show_in_footer" SET NOT NULL;--> statement-breakpoint
DROP INDEX "navigation_items_area_pos_idx";--> statement-breakpoint
ALTER TABLE "public"."navigation_items" DROP COLUMN "area";--> statement-breakpoint
CREATE INDEX "navigation_items_pos_idx" ON "public"."navigation_items" USING btree ("position");--> statement-breakpoint
DROP TYPE "public"."navigation_item_area";