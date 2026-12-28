import { and, asc, eq, inArray } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as schema from "@/infrastructure/db/schema";
import { moduleItems } from "@/infrastructure/db/schema";

/** Conexão Drizzle do schema da aplicação (aceita tanto o `db` raiz quanto uma transação). */
export type LmsDb = NodePgDatabase<typeof schema>;

/**
 * Devolve, para cada `moduleId`, os ids das aulas vinculadas via `module_items`
 * (`item_type = 'LESSON'`), na ordem de `module_items.position` (empate por `created_at`).
 *
 * É a leitura canônica aula↔módulo (`ADR-0013`): substitui `lessons.module_id` (legado).
 * Módulos sem aulas não aparecem no `Map` (o chamador usa `get(id) ?? []`).
 *
 * @param db Conexão Drizzle (raiz ou transação em andamento).
 * @param moduleIds Ids dos módulos a consultar (lista vazia → `Map` vazio, sem query).
 * @returns `Map<moduleId, lessonIds[]>` ordenado pela posição do item no módulo.
 * @throws Propaga erro do PostgreSQL.
 * @example
 * const byModule = await listLessonIdsByModule(db, [moduleA, moduleB]);
 * byModule.get(moduleA); // => ["0195…lesson1", "0195…lesson2"]
 */
export async function listLessonIdsByModule(
  db: LmsDb,
  moduleIds: readonly string[],
): Promise<Map<string, string[]>> {
  const byModule = new Map<string, string[]>();
  if (moduleIds.length === 0) return byModule;

  const rows = await db
    .select({ moduleId: moduleItems.moduleId, lessonId: moduleItems.lessonId })
    .from(moduleItems)
    .where(
      and(
        inArray(moduleItems.moduleId, [...moduleIds]),
        eq(moduleItems.itemType, "LESSON"),
      ),
    )
    .orderBy(asc(moduleItems.position), asc(moduleItems.createdAt));

  for (const row of rows) {
    if (!row.lessonId) continue;
    const list = byModule.get(row.moduleId) ?? [];
    list.push(row.lessonId);
    byModule.set(row.moduleId, list);
  }
  return byModule;
}
