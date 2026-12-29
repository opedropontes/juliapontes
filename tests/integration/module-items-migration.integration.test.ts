import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  assessments,
  contentLinks,
  courses,
  lessonTranslations,
  lessons,
  moduleItems,
  moduleLessons,
  modules,
  products,
  supportMaterials,
} from "@/infrastructure/db/schema";

const databaseUrl = process.env.DATABASE_URL;
const drizzleDir = resolve(import.meta.dirname, "../../drizzle");

/** Localiza o SQL da migração de dados `module_items` (0026) e devolve as instruções individuais. */
function migrationStatements(): readonly string[] {
  const file = readdirSync(drizzleDir).find((name) =>
    /^0026_migrar_module_items_para_content_links\.sql$/u.test(name),
  );
  if (!file) throw new Error("migração 0026_migrar_module_items_para_content_links.sql ausente");
  return readFileSync(join(drizzleDir, file), "utf8")
    .split("--> statement-breakpoint")
    .map((statement) =>
      statement
        .split("\n")
        .filter((line) => !line.trimStart().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter((statement) => statement.length > 0);
}

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — migração de dados module_items → module_lessons/content_links (issue #117)",
  () => {
    const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const createdProductIds: string[] = [];
    const createdModuleIds: string[] = [];
    const createdLessonIds: string[] = [];
    const createdAssessmentIds: string[] = [];
    const createdMaterialIds: string[] = [];

    async function createFixtures() {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const productId = generateUuidV7();
      const courseId = generateUuidV7();
      const moduleId = generateUuidV7();
      const lesson1 = generateUuidV7();
      const lesson2 = generateUuidV7();
      const quizId = generateUuidV7();
      const listId = generateUuidV7();
      const materialId = generateUuidV7();

      await db.insert(products).values({
        id: productId,
        productType: "RECORDED_COURSE",
        discipline: "ITALIAN",
        priceCents: 0,
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
      });
      createdProductIds.push(productId);
      await db.insert(courses).values({
        id: courseId,
        productId,
        workloadHours: 10,
        certificateEnabled: true,
        createdAt: now,
        updatedAt: now,
      });
      await db.insert(modules).values({
        id: moduleId,
        courseId,
        position: 1,
        titlePt: `Módulo migração ${runId}`,
        titleIt: `Modulo migrazione ${runId}`,
      });
      createdModuleIds.push(moduleId);

      for (const [id, label] of [
        [lesson1, "1"],
        [lesson2, "2"],
      ] as const) {
        await db.insert(lessons).values({ id, position: 1, durationSeconds: 300, createdAt: now });
        await db.insert(lessonTranslations).values({
          id: generateUuidV7(),
          lessonId: id,
          locale: "pt",
          title: `Aula migração ${label} ${runId}`,
          summary: "Resumo",
          contentNotes: "Notas",
        });
        createdLessonIds.push(id);
      }

      await db.insert(assessments).values([
        {
          id: quizId,
          kind: "QUIZ",
          slug: `quiz-migracao-${runId}`,
          titlePt: `Quiz migração ${runId}`,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: listId,
          kind: "EXERCISE_LIST",
          slug: `lista-migracao-${runId}`,
          titlePt: `Lista migração ${runId}`,
          createdAt: now,
          updatedAt: now,
        },
      ]);
      createdAssessmentIds.push(quizId, listId);

      await db.insert(supportMaterials).values({
        id: materialId,
        resourceType: "PDF_GUIDE",
        createdAt: now,
        updatedAt: now,
      });
      createdMaterialIds.push(materialId);

      // Itens legados no formato `module_items` (um de cada tipo, com posições distintas).
      await db.insert(moduleItems).values([
        {
          id: generateUuidV7(),
          moduleId,
          position: 1,
          itemType: "LESSON",
          lessonId: lesson1,
          createdAt: now,
        },
        {
          id: generateUuidV7(),
          moduleId,
          position: 2,
          itemType: "LESSON",
          lessonId: lesson2,
          createdAt: now,
        },
        {
          id: generateUuidV7(),
          moduleId,
          position: 1002,
          itemType: "QUIZ",
          assessmentId: quizId,
          createdAt: now,
        },
        {
          id: generateUuidV7(),
          moduleId,
          position: 3,
          itemType: "EXERCISE_LIST",
          assessmentId: listId,
          createdAt: now,
        },
        {
          id: generateUuidV7(),
          moduleId,
          position: 4,
          itemType: "MATERIAL",
          materialId,
          createdAt: now,
        },
      ]);

      return { moduleId, lesson1, lesson2, quizId, listId, materialId };
    }

    async function runMigrationSql(): Promise<void> {
      const { pool } = getDb(databaseUrl!);
      for (const statement of migrationStatements()) {
        await pool.query(statement);
      }
    }

    afterAll(async () => {
      if (!databaseUrl) return;
      const { db } = getDb(databaseUrl);
      if (createdModuleIds.length > 0) {
        await db.delete(contentLinks).where(inArray(contentLinks.parentId, createdModuleIds));
        await db.delete(moduleLessons).where(inArray(moduleLessons.moduleId, createdModuleIds));
        await db.delete(moduleItems).where(inArray(moduleItems.moduleId, createdModuleIds));
        await db.delete(modules).where(inArray(modules.id, createdModuleIds));
      }
      if (createdLessonIds.length > 0) {
        await db.delete(lessonTranslations).where(inArray(lessonTranslations.lessonId, createdLessonIds));
        await db.delete(lessons).where(inArray(lessons.id, createdLessonIds));
      }
      if (createdAssessmentIds.length > 0) {
        await db.delete(contentLinks).where(inArray(contentLinks.childId, createdAssessmentIds));
        await db.delete(assessments).where(inArray(assessments.id, createdAssessmentIds));
      }
      if (createdMaterialIds.length > 0) {
        await db.delete(contentLinks).where(inArray(contentLinks.childId, createdMaterialIds));
        await db.delete(supportMaterials).where(inArray(supportMaterials.id, createdMaterialIds));
      }
      if (createdProductIds.length > 0) {
        await db.delete(products).where(inArray(products.id, createdProductIds));
      }
      await closeDb();
    });

    it("backfill: aulas → module_lessons; QUIZ/EXERCISE_LIST/MATERIAL → content_links (MODULE) e reexecução é idempotente", async () => {
      const fx = await createFixtures();
      const { db } = getDb(databaseUrl!);

      await runMigrationSql();

      const lessonLinks = await db
        .select({ lessonId: moduleLessons.lessonId, position: moduleLessons.position })
        .from(moduleLessons)
        .where(eq(moduleLessons.moduleId, fx.moduleId));
      expect(lessonLinks.map((r) => [r.lessonId, r.position]).sort()).toEqual(
        [
          [fx.lesson1, 1],
          [fx.lesson2, 2],
        ].sort(),
      );

      const moduleContentLinks = await db
        .select({
          parentType: contentLinks.parentType,
          parentId: contentLinks.parentId,
          childType: contentLinks.childType,
          childId: contentLinks.childId,
          position: contentLinks.position,
        })
        .from(contentLinks)
        .where(and(eq(contentLinks.parentType, "MODULE"), eq(contentLinks.parentId, fx.moduleId)));
      expect(moduleContentLinks.map((r) => [r.childType, r.childId, r.position]).sort()).toEqual(
        [
          ["ASSESSMENT", fx.quizId, 1002],
          ["ASSESSMENT", fx.listId, 3],
          ["SUPPORT_MATERIAL", fx.materialId, 4],
        ].sort(),
      );
      expect(moduleContentLinks.every((r) => r.parentType === "MODULE")).toBe(true);

      // Todos os itens de `module_items` têm pai MODULE — nenhum vínculo LESSON é inventado.
      const lessonParentLinks = await db
        .select({ id: contentLinks.id })
        .from(contentLinks)
        .where(
          and(eq(contentLinks.parentType, "LESSON"), inArray(contentLinks.parentId, [fx.lesson1, fx.lesson2])),
        );
      expect(lessonParentLinks).toEqual([]);

      // Reexecutar o backfill não duplica nada.
      await runMigrationSql();
      const lessonsAfter = await db
        .select({ lessonId: moduleLessons.lessonId })
        .from(moduleLessons)
        .where(eq(moduleLessons.moduleId, fx.moduleId));
      expect(lessonsAfter).toHaveLength(2);
      const linksAfter = await db
        .select({ id: contentLinks.id })
        .from(contentLinks)
        .where(and(eq(contentLinks.parentType, "MODULE"), eq(contentLinks.parentId, fx.moduleId)));
      expect(linksAfter).toHaveLength(3);
    });
  },
);
