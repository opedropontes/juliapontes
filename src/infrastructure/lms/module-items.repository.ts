import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { AccessGate } from "@/domain/content/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { getDb } from "@/infrastructure/db/client";
import {
  assessments,
  entityCategories,
  entityTags,
  lessons,
  lessonTranslations,
  moduleItems,
  modules,
  products,
  supportMaterials,
  supportMaterialTranslations,
} from "@/infrastructure/db/schema";

export type ModuleItemType = "LESSON" | "QUIZ" | "EXERCISE_LIST" | "MATERIAL";

export interface HydratedModuleItem {
  readonly id: string;
  readonly moduleId: string;
  readonly position: number;
  readonly itemType: ModuleItemType;
  readonly lessonId: string | null;
  readonly assessmentId: string | null;
  readonly materialId: string | null;
  readonly titlePt: string;
  readonly titleIt: string;
  readonly subtitle: string;
  readonly isFreeArea: boolean;
}

export async function listCourseModuleItems(
  databaseUrl: string,
  courseId: string,
): Promise<Readonly<Record<string, readonly HydratedModuleItem[]>>> {
  const db = getDb(databaseUrl).db;

  const modRows = await db
    .select({ id: modules.id })
    .from(modules)
    .where(eq(modules.courseId, courseId));

  if (modRows.length === 0) return {};
  const modIds = modRows.map((m) => m.id);

  const items = await db
    .select()
    .from(moduleItems)
    .where(inArray(moduleItems.moduleId, modIds))
    .orderBy(asc(moduleItems.position), asc(moduleItems.createdAt));

  if (items.length === 0) {
    return Object.fromEntries(modIds.map((id) => [id, []]));
  }

  const lessonIds = items.map((i) => i.lessonId).filter((id): id is string => Boolean(id));
  const assessmentIds = items.map((i) => i.assessmentId).filter((id): id is string => Boolean(id));
  const materialIds = items.map((i) => i.materialId).filter((id): id is string => Boolean(id));

  const [lessonRows, lessonTrRows, assRows, matRows, matTrRows] = await Promise.all([
    lessonIds.length > 0
      ? db.select().from(lessons).where(inArray(lessons.id, lessonIds))
      : Promise.resolve([]),
    lessonIds.length > 0
      ? db.select().from(lessonTranslations).where(inArray(lessonTranslations.lessonId, lessonIds))
      : Promise.resolve([]),
    assessmentIds.length > 0
      ? db.select().from(assessments).where(inArray(assessments.id, assessmentIds))
      : Promise.resolve([]),
    materialIds.length > 0
      ? db.select().from(supportMaterials).where(inArray(supportMaterials.id, materialIds))
      : Promise.resolve([]),
    materialIds.length > 0
      ? db
          .select()
          .from(supportMaterialTranslations)
          .where(inArray(supportMaterialTranslations.materialId, materialIds))
      : Promise.resolve([]),
  ]);

  const lessonMap = new Map(lessonRows.map((l) => [l.id, l]));
  const lessonTrMap = new Map<string, { pt?: string; it?: string }>();
  for (const tr of lessonTrRows) {
    const cur = lessonTrMap.get(tr.lessonId) ?? {};
    if (tr.locale === "pt") cur.pt = tr.title;
    else cur.it = tr.title;
    lessonTrMap.set(tr.lessonId, cur);
  }

  const assMap = new Map(assRows.map((a) => [a.id, a]));
  const matMap = new Map(matRows.map((m) => [m.id, m]));
  const matTrMap = new Map<string, { pt?: string; it?: string }>();
  for (const tr of matTrRows) {
    const cur = matTrMap.get(tr.materialId) ?? {};
    if (tr.locale === "pt") cur.pt = tr.title;
    else cur.it = tr.title;
    matTrMap.set(tr.materialId, cur);
  }

  const grouped: Record<string, HydratedModuleItem[]> = {};
  for (const modId of modIds) grouped[modId] = [];

  for (const item of items) {
    let titlePt = "Item";
    let titleIt = "Elemento";
    let subtitle = "";
    let isFreeArea = false;

    if (item.itemType === "LESSON" && item.lessonId) {
      const l = lessonMap.get(item.lessonId);
      const tr = lessonTrMap.get(item.lessonId);
      titlePt = tr?.pt ?? tr?.it ?? "Aula";
      titleIt = tr?.it ?? tr?.pt ?? "Lezione";
      subtitle = l ? `${Math.max(1, Math.round(l.durationSeconds / 60))} min` : "";
      isFreeArea = Boolean(l?.isFreePreview);
    } else if (
      (item.itemType === "QUIZ" || item.itemType === "EXERCISE_LIST") &&
      item.assessmentId
    ) {
      const a = assMap.get(item.assessmentId);
      titlePt = a?.titlePt ?? a?.titleIt ?? (item.itemType === "QUIZ" ? "Quiz" : "Lista");
      titleIt = a?.titleIt ?? a?.titlePt ?? (item.itemType === "QUIZ" ? "Quiz" : "Lista");
      subtitle = a?.cefrLevel ?? "";
      isFreeArea = Boolean(a?.isFreeArea);
    } else if (item.itemType === "MATERIAL" && item.materialId) {
      const m = matMap.get(item.materialId);
      const tr = matTrMap.get(item.materialId);
      titlePt = tr?.pt ?? tr?.it ?? "Material";
      titleIt = tr?.it ?? tr?.pt ?? "Materiale";
      subtitle = m?.levelLabel ?? "";
      isFreeArea = Boolean(m?.isFreeArea);
    }

    (grouped[item.moduleId] ??= []).push({
      id: item.id,
      moduleId: item.moduleId,
      position: item.position,
      itemType: item.itemType,
      lessonId: item.lessonId,
      assessmentId: item.assessmentId,
      materialId: item.materialId,
      titlePt,
      titleIt,
      subtitle,
      isFreeArea,
    });
  }

  return grouped;
}

export async function attachModuleItem(
  databaseUrl: string,
  input: {
    readonly moduleId: string;
    readonly itemType: ModuleItemType;
    readonly lessonId?: string | null;
    readonly assessmentId?: string | null;
    readonly materialId?: string | null;
  },
): Promise<{ readonly id: string; readonly position: number }> {
  const db = getDb(databaseUrl).db;

  // Evita duplicatas para o mesmo recurso no módulo
  if (input.lessonId) {
    const [existing] = await db
      .select({ id: moduleItems.id, position: moduleItems.position })
      .from(moduleItems)
      .where(
        and(eq(moduleItems.moduleId, input.moduleId), eq(moduleItems.lessonId, input.lessonId)),
      )
      .limit(1);
    if (existing) return existing;
  }
  if (input.assessmentId) {
    const [existing] = await db
      .select({ id: moduleItems.id, position: moduleItems.position })
      .from(moduleItems)
      .where(
        and(
          eq(moduleItems.moduleId, input.moduleId),
          eq(moduleItems.assessmentId, input.assessmentId),
        ),
      )
      .limit(1);
    if (existing) return existing;
  }
  if (input.materialId) {
    const [existing] = await db
      .select({ id: moduleItems.id, position: moduleItems.position })
      .from(moduleItems)
      .where(
        and(eq(moduleItems.moduleId, input.moduleId), eq(moduleItems.materialId, input.materialId)),
      )
      .limit(1);
    if (existing) return existing;
  }

  const [maxRow] = await db
    .select({ maxPos: sql<number>`COALESCE(MAX(${moduleItems.position}), 0)::int` })
    .from(moduleItems)
    .where(eq(moduleItems.moduleId, input.moduleId));

  const nextPos = Number(maxRow?.maxPos ?? 0) + 1;
  const id = generateUuidV7(Date.now());

  await db.insert(moduleItems).values({
    id,
    moduleId: input.moduleId,
    position: nextPos,
    itemType: input.itemType,
    lessonId: input.lessonId ?? null,
    assessmentId: input.assessmentId ?? null,
    materialId: input.materialId ?? null,
  });

  return { id, position: nextPos };
}

export async function reorderModuleItem(
  databaseUrl: string,
  input: {
    readonly moduleId: string;
    readonly itemId: string;
    readonly direction: "UP" | "DOWN";
  },
): Promise<boolean> {
  const db = getDb(databaseUrl).db;

  return db.transaction(async (tx) => {
    const ordered = await tx
      .select({ id: moduleItems.id })
      .from(moduleItems)
      .where(eq(moduleItems.moduleId, input.moduleId))
      .orderBy(asc(moduleItems.position), asc(moduleItems.createdAt));

    const idx = ordered.findIndex((item) => item.id === input.itemId);
    if (idx === -1) return false;

    const targetIdx = input.direction === "UP" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= ordered.length) return true;

    const ids = ordered.map((o) => o.id);
    const tmp = ids[idx]!;
    ids[idx] = ids[targetIdx]!;
    ids[targetIdx] = tmp;

    for (let i = 0; i < ids.length; i += 1) {
      await tx
        .update(moduleItems)
        .set({ position: i + 1 })
        .where(eq(moduleItems.id, ids[i]!));
    }

    return true;
  });
}

export async function removeModuleItem(databaseUrl: string, itemId: string): Promise<boolean> {
  const db = getDb(databaseUrl).db;
  const [deleted] = await db
    .delete(moduleItems)
    .where(eq(moduleItems.id, itemId))
    .returning({ id: moduleItems.id });
  return Boolean(deleted);
}

export async function updateCourseProductTaxonomyAndFree(
  databaseUrl: string,
  input: {
    readonly productId: string;
    readonly disciplineId: string | null;
    readonly isFreeArea: boolean;
    readonly freeAccessGate: AccessGate;
    readonly categoryIds: readonly string[];
    readonly tagIds: readonly string[];
  },
): Promise<void> {
  const db = getDb(databaseUrl).db;
  await db.transaction(async (tx) => {
    await tx
      .update(products)
      .set({
        disciplineId: input.disciplineId,
        isFreeArea: input.isFreeArea,
        freeAccessGate: input.freeAccessGate,
        updatedAt: new Date(),
      })
      .where(eq(products.id, input.productId));

    await tx
      .delete(entityCategories)
      .where(
        and(
          eq(entityCategories.entityType, "PRODUCT"),
          eq(entityCategories.entityId, input.productId),
        ),
      );
    const uniqueCats = [...new Set(input.categoryIds)];
    if (uniqueCats.length > 0) {
      await tx
        .insert(entityCategories)
        .values(
          uniqueCats.map((categoryId) => ({
            entityType: "PRODUCT" as const,
            entityId: input.productId,
            categoryId,
          })),
        )
        .onConflictDoNothing();
    }

    await tx
      .delete(entityTags)
      .where(
        and(eq(entityTags.entityType, "PRODUCT"), eq(entityTags.entityId, input.productId)),
      );
    const uniqueTags = [...new Set(input.tagIds)];
    if (uniqueTags.length > 0) {
      await tx
        .insert(entityTags)
        .values(
          uniqueTags.map((tagId) => ({
            entityType: "PRODUCT" as const,
            entityId: input.productId,
            tagId,
          })),
        )
        .onConflictDoNothing();
    }
  });
}
