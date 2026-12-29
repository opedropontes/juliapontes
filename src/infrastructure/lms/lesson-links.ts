import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as schema from "@/infrastructure/db/schema";
import { courseModules, moduleItems, moduleLessons, modules } from "@/infrastructure/db/schema";

/** Conexão Drizzle do schema da aplicação (aceita tanto o `db` raiz quanto uma transação). */
export type LmsDb = NodePgDatabase<typeof schema>;

/**
 * Devolve, para cada `moduleId`, os ids das aulas vinculadas ao módulo na ordem de posição.
 *
 * Lê o vínculo canônico `module_lessons` (M2, `juliapontes#115`) em união com o espelho
 * legado `module_items` (`item_type = 'LESSON'`, ADR-0013); a menor `position` vence e o
 * empate é resolvido por `lessonId` (ordem estável). Módulos sem aulas não aparecem no `Map`
 * (o chamador usa `get(id) ?? []`).
 *
 * @param db Conexão Drizzle (raiz ou transação em andamento).
 * @param moduleIds Ids dos módulos a consultar (lista vazia → `Map` vazio, sem query).
 * @returns `Map<moduleId, lessonIds[]>` ordenado pela posição da aula no módulo.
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

  const [canonicalRows, legacyRows] = await Promise.all([
    db
      .select({
        moduleId: moduleLessons.moduleId,
        lessonId: moduleLessons.lessonId,
        position: moduleLessons.position,
      })
      .from(moduleLessons)
      .where(inArray(moduleLessons.moduleId, [...moduleIds])),
    db
      .select({
        moduleId: moduleItems.moduleId,
        lessonId: moduleItems.lessonId,
        position: moduleItems.position,
      })
      .from(moduleItems)
      .where(
        and(
          inArray(moduleItems.moduleId, [...moduleIds]),
          eq(moduleItems.itemType, "LESSON"),
        ),
      )
      .orderBy(asc(moduleItems.position), asc(moduleItems.createdAt)),
  ]);

  const positionByModule = new Map<string, Map<string, number>>();
  const addLink = (moduleId: string, lessonId: string | null, position: number): void => {
    if (!lessonId) return;
    const byLesson = positionByModule.get(moduleId) ?? new Map<string, number>();
    const current = byLesson.get(lessonId);
    if (current === undefined || position < current) byLesson.set(lessonId, position);
    positionByModule.set(moduleId, byLesson);
  };
  for (const row of canonicalRows) addLink(row.moduleId, row.lessonId, row.position);
  for (const row of legacyRows) addLink(row.moduleId, row.lessonId, row.position);

  for (const [moduleId, byLesson] of positionByModule) {
    byModule.set(
      moduleId,
      [...byLesson.entries()]
        .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
        .map(([lessonId]) => lessonId),
    );
  }
  return byModule;
}

/**
 * Módulos de cada curso (M2, `juliapontes#115`): vínculo canônico `course_modules` (ordenado por
 * `course_modules.position`) em união com o legado `modules.course_id` (módulos ainda sem linha em
 * `course_modules`), sem duplicar e ignorando soft-deleted (`modules.deleted_at`).
 *
 * @param db Conexão Drizzle (raiz ou transação em andamento).
 * @param courseIds Ids dos cursos a consultar (lista vazia → `Map` vazio, sem query).
 * @returns `Map<courseId, modules[]>` na ordem canônica (`course_modules.position`, depois `modules.position`).
 * @throws Propaga erro do PostgreSQL.
 * @example
 * const byCourse = await listModulesByCourse(db, [courseA]);
 * byCourse.get(courseA)?.map((m) => m.titlePt); // => ["Módulo 1", "Módulo 2"]
 */
export async function listModulesByCourse(
  db: LmsDb,
  courseIds: readonly string[],
): Promise<Map<string, (typeof modules.$inferSelect)[]>> {
  const byCourse = new Map<string, (typeof modules.$inferSelect)[]>();
  if (courseIds.length === 0) return byCourse;

  const [linkedRows, legacyRows] = await Promise.all([
    db
      .select({ courseId: courseModules.courseId, module: modules })
      .from(courseModules)
      .innerJoin(modules, eq(courseModules.moduleId, modules.id))
      .where(and(inArray(courseModules.courseId, [...courseIds]), isNull(modules.deletedAt)))
      .orderBy(asc(courseModules.position), asc(modules.position), asc(modules.id)),
    db
      .select()
      .from(modules)
      .where(and(inArray(modules.courseId, [...courseIds]), isNull(modules.deletedAt)))
      .orderBy(asc(modules.position), asc(modules.id)),
  ]);

  const seen = new Set<string>();
  for (const row of linkedRows) {
    seen.add(`${row.courseId}:${row.module.id}`);
    const list = byCourse.get(row.courseId) ?? [];
    list.push(row.module);
    byCourse.set(row.courseId, list);
  }
  for (const m of legacyRows) {
    if (!m.courseId) continue;
    const key = `${m.courseId}:${m.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = byCourse.get(m.courseId) ?? [];
    list.push(m);
    byCourse.set(m.courseId, list);
  }
  return byCourse;
}
