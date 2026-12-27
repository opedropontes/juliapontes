-- ============================================================================
-- Migration 0010: Condições Comerciais, Campanhas de Oferta, Níveis CEFR
-- Multiselect em Cursos e Soft Delete Global (`deleted_at`) — ADR-0010
-- ============================================================================

-- 1. Condições Comerciais reutilizáveis (1:N com produtos + 1 Regra Padrão global)
CREATE TABLE IF NOT EXISTS "commercial_rules" (
  "id" uuid PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "accepted_payment_methods_json" jsonb DEFAULT '["PIX","CREDIT_CARD","BOLETO"]'::jsonb NOT NULL,
  "max_installments" integer DEFAULT 1 NOT NULL,
  "min_installment_cents" integer DEFAULT 0 NOT NULL,
  "pix_discount_pct" integer DEFAULT 0 NOT NULL,
  "is_default" boolean DEFAULT false NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  CONSTRAINT "commercial_rules_max_installments_range" CHECK ("max_installments" >= 1 AND "max_installments" <= 12),
  CONSTRAINT "commercial_rules_min_installment_non_negative" CHECK ("min_installment_cents" >= 0),
  CONSTRAINT "commercial_rules_pix_discount_range" CHECK ("pix_discount_pct" >= 0 AND "pix_discount_pct" <= 50)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "commercial_rules_single_default_idx"
  ON "commercial_rules" ("is_default")
  WHERE "is_default" = true AND "deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "commercial_rules_active_idx"
  ON "commercial_rules" ("is_active", "deleted_at");
--> statement-breakpoint

-- 2. Campanhas de Oferta (vigência automática + escopo + sobreposição opcional de regra)
CREATE TABLE IF NOT EXISTS "offer_campaigns" (
  "id" uuid PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "badge_pt" text,
  "badge_it" text,
  "discount_type" "coupon_discount_type" DEFAULT 'PERCENTAGE' NOT NULL,
  "discount_value" integer DEFAULT 0 NOT NULL,
  "override_commercial_rule_id" uuid REFERENCES "commercial_rules"("id") ON DELETE SET NULL,
  "applicable_product_ids" jsonb,
  "starts_at" timestamp with time zone NOT NULL,
  "ends_at" timestamp with time zone NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  CONSTRAINT "offer_campaigns_valid_window" CHECK ("ends_at" > "starts_at"),
  CONSTRAINT "offer_campaigns_discount_non_negative" CHECK ("discount_value" >= 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "offer_campaigns_window_idx"
  ON "offer_campaigns" ("is_active", "starts_at", "ends_at")
  WHERE "deleted_at" IS NULL;
--> statement-breakpoint

-- 3. Níveis CEFR multiselect + vínculo com Condição Comercial + Soft Delete em `products`
ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "cefr_levels_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "commercial_rule_id" uuid REFERENCES "commercial_rules"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "products"
SET "cefr_levels_json" = CASE
  WHEN "level"::text IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')
    THEN jsonb_build_array("level"::text)
  ELSE '[]'::jsonb
END
WHERE "cefr_levels_json" = '[]'::jsonb AND "level"::text <> 'ALL';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "products_deleted_at_idx" ON "products" ("deleted_at");
--> statement-breakpoint

-- 4. Acumulabilidade de cupons com campanhas + Soft Delete em `coupons` + snapshot de campanha em `orders`
ALTER TABLE "coupons"
  ADD COLUMN IF NOT EXISTS "stackable_with_campaign" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "campaign_id" uuid REFERENCES "offer_campaigns"("id") ON DELETE SET NULL;
--> statement-breakpoint

-- 5. Soft Delete Global (`deleted_at`) em Conteúdo, Mídia, Taxonomia, Banco de Perguntas e Agenda
ALTER TABLE "blog_posts" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "free_resources" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "support_materials" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "question_bank_items" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "disciplines" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "tags" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "availability_rules" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "availability_blocks" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint

-- 6. Seed idempotente da Condição Comercial Padrão da Escola
INSERT INTO "commercial_rules" (
  "id",
  "name",
  "description",
  "accepted_payment_methods_json",
  "max_installments",
  "min_installment_cents",
  "pix_discount_pct",
  "is_default",
  "is_active"
)
SELECT
  '01950390-0000-7000-8000-000000000001'::uuid,
  'Condição Padrão da Escola',
  'Pix, cartão em até 6x (parcela mínima R$ 30,00) e boleto bancário.',
  '["PIX","CREDIT_CARD","BOLETO"]'::jsonb,
  6,
  3000,
  0,
  true,
  true
WHERE NOT EXISTS (
  SELECT 1 FROM "commercial_rules" WHERE "is_default" = true AND "deleted_at" IS NULL
);
