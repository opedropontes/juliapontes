ALTER TYPE "public"."taxonomy_entity_type" ADD VALUE 'LESSON';--> statement-breakpoint
ALTER TYPE "public"."taxonomy_entity_type" ADD VALUE 'MODULE';--> statement-breakpoint
ALTER TYPE "public"."taxonomy_entity_type" ADD VALUE 'COURSE';--> statement-breakpoint
ALTER TYPE "public"."taxonomy_entity_type" ADD VALUE 'FORMATION';--> statement-breakpoint
CREATE TABLE "entity_disciplines" (
	"entity_type" "taxonomy_entity_type" NOT NULL,
	"entity_id" uuid NOT NULL,
	"discipline_id" uuid NOT NULL,
	CONSTRAINT "entity_disciplines_entity_type_entity_id_discipline_id_pk" PRIMARY KEY("entity_type","entity_id","discipline_id")
);
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "entity_disciplines" ADD CONSTRAINT "entity_disciplines_discipline_id_disciplines_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "entity_disciplines_discipline_idx" ON "entity_disciplines" USING btree ("discipline_id","entity_type");--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "categories_parent_pos_idx" ON "categories" USING btree ("parent_id","position");--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_not_self" CHECK ("categories"."parent_id" IS NULL OR "categories"."parent_id" <> "categories"."id");