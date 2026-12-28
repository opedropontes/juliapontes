ALTER TABLE "lessons" DROP CONSTRAINT "lessons_module_id_modules_id_fk";
--> statement-breakpoint
ALTER TABLE "lessons" ALTER COLUMN "module_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Backfill idempotente (ADR-0013): toda aula existente ganha o vínculo canônico em `module_items`
-- (`item_type = 'LESSON'`, mesma posição da coluna legada) para nenhuma aula perder acesso.
INSERT INTO "module_items" ("id", "module_id", "position", "item_type", "lesson_id")
SELECT gen_random_uuid(), l."module_id", l."position", 'LESSON'::"public"."module_item_type", l."id"
FROM "lessons" l
WHERE l."module_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "module_items" mi WHERE mi."module_id" = l."module_id" AND mi."lesson_id" = l."id"
  );
