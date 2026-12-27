-- ============================================================================
-- Migration 0012: Gate de idade/consentimento de responsável legal (LGPD art. 14)
-- e índices de apoio ao expurgo de retenção do worker — juliapontes#41
-- ============================================================================

-- 1. `users`: data de nascimento (YYYY-MM-DD) e prova de consentimento do responsável legal.
--    Colunas nullable para preservar contas legadas e contas OAuth (adultas por declaração).
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "birth_date" date;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "guardian_name" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "guardian_email" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "guardian_consent_at" timestamp with time zone;
--> statement-breakpoint

-- 2. Índices de apoio ao expurgo de retenção (sessões, tokens e rate limits)
CREATE INDEX IF NOT EXISTS "sessions_revoked_at_idx"
  ON "sessions" USING btree ("revoked_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_verification_expires_at_idx"
  ON "email_verification_tokens" USING btree ("expires_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "password_reset_expires_at_idx"
  ON "password_reset_tokens" USING btree ("expires_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_rate_limits_window_started_at_idx"
  ON "auth_rate_limits" USING btree ("window_started_at");
