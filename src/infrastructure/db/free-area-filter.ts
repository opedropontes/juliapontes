import { and, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/** Colunas de gratuidade compartilhadas pelas 6 tabelas de Ensino (Fase G, `juliapontes#127`). */
export interface FreeAreaColumns {
  readonly isFreeArea: AnyPgColumn;
  readonly freeAreaUntil: AnyPgColumn;
}

/**
 * Predicado SQL espelho de `isFreeToday` (`@/domain/content/free-area`):
 * `is_free_area = true AND (free_area_until IS NULL OR free_area_until >= hoje)`.
 * "Hoje" é o dia civil em `America/Sao_Paulo` (mesma referência de `freeAreaTodayIso`), não o
 * `current_date` do servidor em UTC — evita divergência de 3 h na virada do dia.
 *
 * @param columns Colunas `isFreeArea`/`freeAreaUntil` da tabela de Ensino.
 * @returns Condição Drizzle para `where(...)`.
 * @throws Nunca lança — apenas monta o fragmento SQL.
 * @example
 * db.select().from(formations).where(and(eq(formations.status, "PUBLISHED"), freeAreaActiveSql(formations)));
 */
export function freeAreaActiveSql(columns: FreeAreaColumns): SQL | undefined {
  return and(
    eq(columns.isFreeArea, true),
    or(
      isNull(columns.freeAreaUntil),
      sql`${columns.freeAreaUntil} >= (now() AT TIME ZONE 'America/Sao_Paulo')::date`,
    ),
  );
}
