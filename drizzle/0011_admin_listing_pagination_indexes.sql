-- ============================================================================
-- Migration 0011: Índices de ordenação para as listagens administrativas
-- paginadas no servidor (`created_at DESC, id DESC`) — juliapontes#38
-- ============================================================================

-- 1. `users(created_at, id)`: listagem de alunos e busca ILIKE por nome/e-mail
CREATE INDEX IF NOT EXISTS "users_created_at_idx"
  ON "users" USING btree ("created_at", "id");
--> statement-breakpoint

-- 2. `audit_logs(created_at, id)`: trilha de auditoria paginada (mais recentes primeiro)
CREATE INDEX IF NOT EXISTS "audit_logs_created_at_idx"
  ON "audit_logs" USING btree ("created_at", "id");
--> statement-breakpoint

-- 3. `orders(created_at, id)`: listagem de pedidos sem filtro de status (o índice
-- existente `orders_status_created_idx` começa por `status` e não cobre esse ORDER BY)
CREATE INDEX IF NOT EXISTS "orders_created_at_idx"
  ON "orders" USING btree ("created_at", "id");
