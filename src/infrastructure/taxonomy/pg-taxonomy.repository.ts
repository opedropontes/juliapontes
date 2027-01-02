import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { resolveFreeAreaUntil } from "@/domain/content/free-area";
import type { RichTextDoc } from "@/domain/content/rich-doc";
import { getDb } from "@/infrastructure/db/client";
import { writeAuditLog } from "@/infrastructure/db/audit-log";
import type * as schemaTables from "@/infrastructure/db/schema";
import { slugifyEditorialText } from "@/domain/media/media-security";
import type { TaxonomyRepositoryPort } from "@/domain/ports/taxonomy.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { restoreSlugCandidate, tombstoneSlug } from "@/domain/shared/soft-delete";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { wouldCreateCategoryCycle } from "@/domain/taxonomy/category-tree";
import type {
  CreateTagInput,
  UpsertCategoryInput,
  UpsertDisciplineInput,
  UpsertSupportMaterialInput,
} from "@/domain/taxonomy/contracts";
import type {
  CategoryRecord,
  DisciplineRecord,
  EntityTaxonomyLinks,
  SupportMaterialRecord,
  SupportMaterialReference,
  TagRecord,
  TaxonomyEntityType,
  TaxonomySnapshot,
} from "@/domain/taxonomy/types";
import {
  categories,
  courses,
  disciplines,
  entityCategories,
  entityDisciplines,
  entityTags,
  moduleItems,
  modules,
  productTranslations,
  supportMaterials,
  supportMaterialTranslations,
  tags,
} from "@/infrastructure/db/schema";

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: string; cause?: { code?: string } }).code ??
    (error as { cause?: { code?: string } }).cause?.code;
  return code === "23505";
}

/** Transação Drizzle usada para gravar mutação + `audit_logs` atomicamente. */
type TaxonomyTx = Parameters<
  Parameters<NodePgDatabase<typeof schemaTables>["transaction"]>[0]
>[0];

/** Converte a linha de `categories` no registro de domínio `CategoryRecord`. */
function toCategoryRecord(row: typeof categories.$inferSelect): CategoryRecord {
  return {
    id: row.id,
    parentId: row.parentId,
    disciplineId: row.disciplineId,
    slug: row.slug,
    namePt: row.namePt,
    nameIt: row.nameIt,
    descriptionPt: row.descriptionPt,
    descriptionIt: row.descriptionIt,
    position: row.position,
  };
}

/**
 * Adaptador Drizzle/PostgreSQL da porta `TaxonomyRepositoryPort`.
 */
export class PgTaxonomyRepository implements TaxonomyRepositoryPort {
  private readonly db;

  constructor(databaseUrl: string) {
    this.db = getDb(databaseUrl).db;
  }

  async getTaxonomySnapshot(includeDeleted = false): Promise<TaxonomySnapshot> {
    const [discRows, catRows, tagRows] = await Promise.all([
      includeDeleted
        ? this.db.select().from(disciplines).orderBy(asc(disciplines.position), asc(disciplines.namePt))
        : this.db
            .select()
            .from(disciplines)
            .where(isNull(disciplines.deletedAt))
            .orderBy(asc(disciplines.position), asc(disciplines.namePt)),
      includeDeleted
        ? this.db.select().from(categories).orderBy(asc(categories.position), asc(categories.namePt))
        : this.db
            .select()
            .from(categories)
            .where(isNull(categories.deletedAt))
            .orderBy(asc(categories.position), asc(categories.namePt)),
      includeDeleted
        ? this.db.select().from(tags).orderBy(asc(tags.namePt))
        : this.db.select().from(tags).where(isNull(tags.deletedAt)).orderBy(asc(tags.namePt)),
    ]);

    return {
      disciplines: discRows.map((d) => ({
        id: d.id,
        slug: d.slug,
        legacyCode: d.legacyCode,
        namePt: d.namePt,
        nameIt: d.nameIt,
        descriptionPt: d.descriptionPt,
        descriptionIt: d.descriptionIt,
        position: d.position,
        isActive: d.isActive,
        deletedAt: d.deletedAt ? d.deletedAt.toISOString() : null,
      })),
      categories: catRows.map((c) => ({
        ...toCategoryRecord(c),
        deletedAt: c.deletedAt ? c.deletedAt.toISOString() : null,
      })),
      tags: tagRows.map((t) => ({
        id: t.id,
        slug: t.slug,
        namePt: t.namePt,
        nameIt: t.nameIt,
        deletedAt: t.deletedAt ? t.deletedAt.toISOString() : null,
      })),
    };
  }

  async upsertDiscipline(
    input: UpsertDisciplineInput,
    now: Date,
    actorUserId: string,
  ): Promise<Result<DisciplineRecord, AppError>> {
    const id = input.id ?? generateUuidV7(now.getTime());
    const slug = input.slug || slugifyEditorialText(input.namePt) || `disc-${id.slice(-6)}`;

    try {
      return await this.db.transaction(async (tx) => {
        if (input.id) {
          const [updated] = await tx
            .update(disciplines)
            .set({
              slug,
              namePt: input.namePt,
              nameIt: input.nameIt,
              descriptionPt: input.descriptionPt ?? null,
              descriptionIt: input.descriptionIt ?? null,
              position: input.position,
              isActive: input.isActive,
              updatedAt: now,
            })
            .where(eq(disciplines.id, id))
            .returning();
          if (!updated) {
            return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
          }
          await writeAuditLog(tx, {
            actorUserId,
            action: "TAXONOMY_DISCIPLINE_UPDATED",
            resourceType: "discipline",
            resourceId: updated.id,
            metadataSafe: { slug: updated.slug, isActive: updated.isActive },
            now,
          });
          return ok({
            id: updated.id,
            slug: updated.slug,
            legacyCode: updated.legacyCode,
            namePt: updated.namePt,
            nameIt: updated.nameIt,
            descriptionPt: updated.descriptionPt,
            descriptionIt: updated.descriptionIt,
            position: updated.position,
            isActive: updated.isActive,
          });
        }

        const [inserted] = await tx
          .insert(disciplines)
          .values({
            id,
            slug,
            namePt: input.namePt,
            nameIt: input.nameIt,
            descriptionPt: input.descriptionPt ?? null,
            descriptionIt: input.descriptionIt ?? null,
            position: input.position,
            isActive: input.isActive,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        await writeAuditLog(tx, {
          actorUserId,
          action: "TAXONOMY_DISCIPLINE_CREATED",
          resourceType: "discipline",
          resourceId: inserted!.id,
          metadataSafe: { slug: inserted!.slug, isActive: inserted!.isActive },
          now,
        });
        return ok({
          id: inserted!.id,
          slug: inserted!.slug,
          legacyCode: inserted!.legacyCode,
          namePt: inserted!.namePt,
          nameIt: inserted!.nameIt,
          descriptionPt: inserted!.descriptionPt,
          descriptionIt: inserted!.descriptionIt,
          position: inserted!.position,
          isActive: inserted!.isActive,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists"));
      }
      throw error;
    }
  }

  async deleteDiscipline(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: disciplines.id, slug: disciplines.slug })
        .from(disciplines)
        .where(and(eq(disciplines.id, id), isNull(disciplines.deletedAt)))
        .limit(1);
      if (!row) return false;
      const now = new Date();
      await tx
        .update(disciplines)
        .set({
          slug: tombstoneSlug(row.slug, row.id),
          isActive: false,
          deletedAt: now,
          updatedAt: now,
        })
        .where(eq(disciplines.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "TAXONOMY_DISCIPLINE_DELETED",
        resourceType: "discipline",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  async restoreDiscipline(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: disciplines.id, slug: disciplines.slug })
        .from(disciplines)
        .where(eq(disciplines.id, id))
        .limit(1);
      if (!row) return false;
      const baseSlug = restoreSlugCandidate(row.slug, row.id, false);
      const [conflict] = await tx
        .select({ id: disciplines.id })
        .from(disciplines)
        .where(and(eq(disciplines.slug, baseSlug), ne(disciplines.id, id)))
        .limit(1);
      const finalSlug = restoreSlugCandidate(row.slug, row.id, Boolean(conflict));
      const now = new Date();
      await tx
        .update(disciplines)
        .set({ slug: finalSlug, isActive: true, deletedAt: null, updatedAt: now })
        .where(eq(disciplines.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "TAXONOMY_DISCIPLINE_RESTORED",
        resourceType: "discipline",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  async upsertCategory(
    input: UpsertCategoryInput,
    now: Date,
    actorUserId: string,
  ): Promise<Result<CategoryRecord, AppError>> {
    const id = input.id ?? generateUuidV7(now.getTime());
    const slug = input.slug || slugifyEditorialText(input.namePt) || `cat-${id.slice(-6)}`;
    const parentId = input.parentId ?? null;

    try {
      return await this.db.transaction(async (tx) => {
        if (input.id) {
          const parentError = await this.validateCategoryParentTx(tx, id, parentId);
          if (parentError) return parentError;
          const [updated] = await tx
            .update(categories)
            .set({
              parentId,
              disciplineId: input.disciplineId ?? null,
              slug,
              namePt: input.namePt,
              nameIt: input.nameIt,
              descriptionPt: input.descriptionPt ?? null,
              descriptionIt: input.descriptionIt ?? null,
              position: input.position,
              updatedAt: now,
            })
            .where(eq(categories.id, id))
            .returning();
          if (!updated) {
            return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
          }
          await writeAuditLog(tx, {
            actorUserId,
            action: "TAXONOMY_CATEGORY_UPDATED",
            resourceType: "category",
            resourceId: updated.id,
            metadataSafe: { slug: updated.slug, disciplineId: updated.disciplineId, parentId: updated.parentId },
            now,
          });
          return ok(toCategoryRecord(updated));
        }

        const parentError = await this.validateCategoryParentTx(tx, id, parentId);
        if (parentError) return parentError;
        const [inserted] = await tx
          .insert(categories)
          .values({
            id,
            parentId,
            disciplineId: input.disciplineId ?? null,
            slug,
            namePt: input.namePt,
            nameIt: input.nameIt,
            descriptionPt: input.descriptionPt ?? null,
            descriptionIt: input.descriptionIt ?? null,
            position: input.position,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        await writeAuditLog(tx, {
          actorUserId,
          action: "TAXONOMY_CATEGORY_CREATED",
          resourceType: "category",
          resourceId: inserted!.id,
          metadataSafe: { slug: inserted!.slug, disciplineId: inserted!.disciplineId, parentId: inserted!.parentId },
          now,
        });
        return ok(toCategoryRecord(inserted!));
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists"));
      }
      throw error;
    }
  }

  /**
   * Valida, dentro da transação que escreve, se a categoria mãe existe (não excluída)
   * e se o movimento de `categoryId` para `parentId` não forma ciclo.
   * Usa `SELECT ... FOR UPDATE` em `categories` para serializar movimentos concorrentes.
   *
   * @param tx Transação Drizzle em andamento.
   * @param categoryId Categoria que está sendo criada/movida.
   * @param parentId Categoria mãe desejada (`null` = raiz, nada a validar).
   * @returns `Result` de erro (`422`) ou `null` quando o movimento é seguro.
   */
  private async validateCategoryParentTx(
    tx: TaxonomyTx,
    categoryId: string,
    parentId: string | null,
  ): Promise<Result<never, AppError> | null> {
    if (parentId === null) return null;
    const rows = await tx
      .select({ id: categories.id, parentId: categories.parentId, deletedAt: categories.deletedAt })
      .from(categories)
      .for("update");
    const byId = new Map(rows.map((row) => [row.id, row]));
    const parent = byId.get(parentId);
    if (!parent || parent.deletedAt) {
      return err(createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.parentCategoryNotFound"));
    }
    if (wouldCreateCategoryCycle(categoryId, parentId, (id) => byId.get(id)?.parentId ?? null)) {
      return err(createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.categoryCycle"));
    }
    return null;
  }

  async getCategoryParentLinks(): Promise<ReadonlyMap<string, string | null>> {
    const rows = await this.db
      .select({ id: categories.id, parentId: categories.parentId })
      .from(categories);
    return new Map(rows.map((row) => [row.id, row.parentId]));
  }

  async setCategoryParent(
    categoryId: string,
    parentId: string | null,
    now: Date,
    actorUserId: string,
  ): Promise<Result<CategoryRecord, AppError>> {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select({ id: categories.id, parentId: categories.parentId, deletedAt: categories.deletedAt })
        .from(categories)
        .for("update");
      const byId = new Map(rows.map((row) => [row.id, row]));
      const current = byId.get(categoryId);
      if (!current || current.deletedAt) {
        return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
      }
      if (parentId !== null) {
        const parent = byId.get(parentId);
        if (!parent || parent.deletedAt) {
          return err(createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.parentCategoryNotFound"));
        }
        if (wouldCreateCategoryCycle(categoryId, parentId, (id) => byId.get(id)?.parentId ?? null)) {
          return err(createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.categoryCycle"));
        }
      }
      const [updated] = await tx
        .update(categories)
        .set({ parentId, updatedAt: now })
        .where(eq(categories.id, categoryId))
        .returning();
      await writeAuditLog(tx, {
        actorUserId,
        action: "TAXONOMY_CATEGORY_MOVED",
        resourceType: "category",
        resourceId: categoryId,
        metadataSafe: { parentId },
        now,
      });
      return ok(toCategoryRecord(updated!));
    });
  }

  async deleteCategory(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: categories.id, slug: categories.slug })
        .from(categories)
        .where(and(eq(categories.id, id), isNull(categories.deletedAt)))
        .limit(1);
      if (!row) return false;
      const now = new Date();
      await tx
        .update(categories)
        .set({ slug: tombstoneSlug(row.slug, row.id), deletedAt: now, updatedAt: now })
        .where(eq(categories.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "TAXONOMY_CATEGORY_DELETED",
        resourceType: "category",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  async restoreCategory(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: categories.id, slug: categories.slug })
        .from(categories)
        .where(eq(categories.id, id))
        .limit(1);
      if (!row) return false;
      const baseSlug = restoreSlugCandidate(row.slug, row.id, false);
      const [conflict] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.slug, baseSlug), ne(categories.id, id)))
        .limit(1);
      const finalSlug = restoreSlugCandidate(row.slug, row.id, Boolean(conflict));
      const now = new Date();
      await tx
        .update(categories)
        .set({ slug: finalSlug, deletedAt: null, updatedAt: now })
        .where(eq(categories.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "TAXONOMY_CATEGORY_RESTORED",
        resourceType: "category",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  async findOrCreateTag(input: CreateTagInput, now: Date, actorUserId: string): Promise<TagRecord> {
    const slug = input.slug || slugifyEditorialText(input.namePt) || `tag-${now.getTime()}`;
    return this.db.transaction(async (tx) => {
      const [existing] = await tx.select().from(tags).where(eq(tags.slug, slug)).limit(1);
      if (existing) {
        return {
          id: existing.id,
          slug: existing.slug,
          namePt: existing.namePt,
          nameIt: existing.nameIt,
        };
      }

      const id = generateUuidV7(now.getTime());
      const nameIt = input.nameIt?.trim() || input.namePt.trim();
      const [inserted] = await tx
        .insert(tags)
        .values({
          id,
          slug,
          namePt: input.namePt.trim(),
          nameIt,
          createdAt: now,
        })
        .onConflictDoNothing()
        .returning();

      if (inserted) {
        await writeAuditLog(tx, {
          actorUserId,
          action: "TAXONOMY_TAG_CREATED",
          resourceType: "tag",
          resourceId: inserted.id,
          metadataSafe: { slug: inserted.slug },
          now,
        });
        return {
          id: inserted.id,
          slug: inserted.slug,
          namePt: inserted.namePt,
          nameIt: inserted.nameIt,
        };
      }

      const [fallback] = await tx.select().from(tags).where(eq(tags.slug, slug)).limit(1);
      return {
        id: fallback!.id,
        slug: fallback!.slug,
        namePt: fallback!.namePt,
        nameIt: fallback!.nameIt,
      };
    });
  }

  async updateTag(
    id: string,
    input: CreateTagInput,
    actorUserId: string,
  ): Promise<Result<TagRecord, AppError>> {
    const slug = input.slug || slugifyEditorialText(input.namePt) || `tag-${id.slice(-6)}`;
    const nameIt = input.nameIt?.trim() || input.namePt.trim();
    try {
      return await this.db.transaction(async (tx) => {
        const [updated] = await tx
          .update(tags)
          .set({
            slug,
            namePt: input.namePt.trim(),
            nameIt,
          })
          .where(and(eq(tags.id, id), isNull(tags.deletedAt)))
          .returning();
        if (!updated) {
          return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
        }
        await writeAuditLog(tx, {
          actorUserId,
          action: "TAXONOMY_TAG_UPDATED",
          resourceType: "tag",
          resourceId: updated.id,
          metadataSafe: { slug: updated.slug },
        });
        return ok({
          id: updated.id,
          slug: updated.slug,
          namePt: updated.namePt,
          nameIt: updated.nameIt,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists"));
      }
      throw error;
    }
  }

  async deleteTag(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: tags.id, slug: tags.slug })
        .from(tags)
        .where(and(eq(tags.id, id), isNull(tags.deletedAt)))
        .limit(1);
      if (!row) return false;
      const now = new Date();
      await tx
        .update(tags)
        .set({ slug: tombstoneSlug(row.slug, row.id), deletedAt: now })
        .where(eq(tags.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "TAXONOMY_TAG_DELETED",
        resourceType: "tag",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  async restoreTag(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: tags.id, slug: tags.slug })
        .from(tags)
        .where(eq(tags.id, id))
        .limit(1);
      if (!row) return false;
      const baseSlug = restoreSlugCandidate(row.slug, row.id, false);
      const [conflict] = await tx
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.slug, baseSlug), ne(tags.id, id)))
        .limit(1);
      const finalSlug = restoreSlugCandidate(row.slug, row.id, Boolean(conflict));
      await tx
        .update(tags)
        .set({ slug: finalSlug, deletedAt: null })
        .where(eq(tags.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "TAXONOMY_TAG_RESTORED",
        resourceType: "tag",
        resourceId: id,
        metadataSafe: {},
      });
      return true;
    });
  }

  /**
   * Substitui os vínculos de categoria/tag de uma entidade usando a transação recebida
   * (permite compor com a mutação principal e `audit_logs` na mesma transação).
   */
  private async replaceEntityTaxonomy(
    tx: TaxonomyTx,
    entityType: TaxonomyEntityType,
    entityId: string,
    categoryIds: readonly string[],
    tagIds: readonly string[],
  ): Promise<void> {
    const uniqueCats = [...new Set(categoryIds)];
    const uniqueTags = [...new Set(tagIds)];

    await tx
      .delete(entityCategories)
      .where(and(eq(entityCategories.entityType, entityType), eq(entityCategories.entityId, entityId)));
    if (uniqueCats.length > 0) {
      await tx
        .insert(entityCategories)
        .values(uniqueCats.map((categoryId) => ({ entityType, entityId, categoryId })))
        .onConflictDoNothing();
    }

    await tx
      .delete(entityTags)
      .where(and(eq(entityTags.entityType, entityType), eq(entityTags.entityId, entityId)));
    if (uniqueTags.length > 0) {
      await tx
        .insert(entityTags)
        .values(uniqueTags.map((tagId) => ({ entityType, entityId, tagId })))
        .onConflictDoNothing();
    }
  }

  async setEntityTaxonomy(
    entityType: TaxonomyEntityType,
    entityId: string,
    categoryIds: readonly string[],
    tagIds: readonly string[],
    actorUserId: string,
  ): Promise<void> {
    const uniqueCats = [...new Set(categoryIds)];
    const uniqueTags = [...new Set(tagIds)];

    await this.db.transaction(async (tx) => {
      await this.replaceEntityTaxonomy(tx, entityType, entityId, uniqueCats, uniqueTags);
      await writeAuditLog(tx, {
        actorUserId,
        action: "TAXONOMY_LINKS_UPDATED",
        resourceType: "entity_taxonomy",
        resourceId: entityId,
        metadataSafe: {
          entityType,
          categoryCount: uniqueCats.length,
          tagCount: uniqueTags.length,
        },
      });
    });
  }

  async getEntitiesTaxonomy(
    entityType: TaxonomyEntityType,
    entityIds: readonly string[],
  ): Promise<ReadonlyMap<string, EntityTaxonomyLinks>> {
    const map = new Map<string, { categoryIds: string[]; tagIds: string[] }>();
    if (entityIds.length === 0) return map;

    const [catRows, tagRows] = await Promise.all([
      this.db
        .select()
        .from(entityCategories)
        .where(
          and(
            eq(entityCategories.entityType, entityType),
            inArray(entityCategories.entityId, [...entityIds]),
          ),
        ),
      this.db
        .select()
        .from(entityTags)
        .where(
          and(
            eq(entityTags.entityType, entityType),
            inArray(entityTags.entityId, [...entityIds]),
          ),
        ),
    ]);

    for (const id of entityIds) {
      map.set(id, { categoryIds: [], tagIds: [] });
    }
    for (const row of catRows) {
      map.get(row.entityId)?.categoryIds.push(row.categoryId);
    }
    for (const row of tagRows) {
      map.get(row.entityId)?.tagIds.push(row.tagId);
    }
    return map;
  }

  /**
   * Substitui as disciplinas N-N de uma entidade usando a transação recebida (valida
   * existência de disciplinas não excluídas; composição com a mutação principal na mesma
   * transação). Devolve `err` quando alguma disciplina não existe.
   */
  private async replaceDisciplinesInTx(
    tx: TaxonomyTx,
    entityType: TaxonomyEntityType,
    entityId: string,
    disciplineIds: readonly string[],
  ): Promise<Result<void, AppError>> {
    const unique = [...new Set(disciplineIds)];
    if (unique.length > 0) {
      const found = await tx
        .select({ id: disciplines.id })
        .from(disciplines)
        .where(and(inArray(disciplines.id, unique), isNull(disciplines.deletedAt)));
      if (found.length !== unique.length) {
        return err(createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.disciplineNotFound"));
      }
    }
    await tx
      .delete(entityDisciplines)
      .where(and(eq(entityDisciplines.entityType, entityType), eq(entityDisciplines.entityId, entityId)));
    if (unique.length > 0) {
      await tx
        .insert(entityDisciplines)
        .values(unique.map((disciplineId) => ({ entityType, entityId, disciplineId })))
        .onConflictDoNothing();
    }
    return ok(undefined);
  }

  async setEntityDisciplines(
    entityType: TaxonomyEntityType,
    entityId: string,
    disciplineIds: readonly string[],
    actorUserId: string,
  ): Promise<Result<void, AppError>> {
    const unique = [...new Set(disciplineIds)];
    return this.db.transaction(async (tx) => {
      const replaced = await this.replaceDisciplinesInTx(tx, entityType, entityId, unique);
      if (!replaced.ok) return replaced;
      await writeAuditLog(tx, {
        actorUserId,
        action: "TAXONOMY_ENTITY_DISCIPLINES_UPDATED",
        resourceType: "entity_disciplines",
        resourceId: entityId,
        metadataSafe: { entityType, disciplineCount: unique.length },
      });
      return ok(undefined);
    });
  }

  async getEntityDisciplines(
    entityType: TaxonomyEntityType,
    entityId: string,
  ): Promise<readonly string[]> {
    const rows = await this.db
      .select({ disciplineId: entityDisciplines.disciplineId })
      .from(entityDisciplines)
      .where(and(eq(entityDisciplines.entityType, entityType), eq(entityDisciplines.entityId, entityId)));
    return rows.map((row) => row.disciplineId);
  }

  // ==========================================================================
  // Materiais de Apoio Unificados
  // ==========================================================================

  async listSupportMaterials(includeDeleted = false): Promise<readonly SupportMaterialRecord[]> {
    const rows = includeDeleted
      ? await this.db.select().from(supportMaterials).orderBy(desc(supportMaterials.updatedAt))
      : await this.db
          .select()
          .from(supportMaterials)
          .where(isNull(supportMaterials.deletedAt))
          .orderBy(desc(supportMaterials.updatedAt));
    if (rows.length === 0) return [];

    const ids = rows.map((r) => r.id);
    const [trRows, taxMap, linkedRows, discRows] = await Promise.all([
      this.db
        .select()
        .from(supportMaterialTranslations)
        .where(inArray(supportMaterialTranslations.materialId, ids)),
      this.getEntitiesTaxonomy("SUPPORT_MATERIAL", ids),
      this.db
        .select({
          materialId: moduleItems.materialId,
          productId: courses.productId,
          moduleTitle: modules.titlePt,
          courseTitle: productTranslations.title,
          locale: productTranslations.locale,
        })
        .from(moduleItems)
        .innerJoin(modules, eq(moduleItems.moduleId, modules.id))
        .innerJoin(courses, eq(modules.courseId, courses.id))
        .leftJoin(productTranslations, eq(productTranslations.productId, courses.productId))
        .where(
          and(
            eq(moduleItems.itemType, "MATERIAL"),
            inArray(moduleItems.materialId, ids),
          ),
        ),
      this.db
        .select()
        .from(entityDisciplines)
        .where(
          and(
            eq(entityDisciplines.entityType, "SUPPORT_MATERIAL"),
            inArray(entityDisciplines.entityId, ids),
          ),
        ),
    ]);

    const discByMat = new Map<string, string[]>();
    for (const d of discRows) {
      const list = discByMat.get(d.entityId) ?? [];
      list.push(d.disciplineId);
      discByMat.set(d.entityId, list);
    }

    const refsByMat = new Map<string, Map<string, SupportMaterialReference>>();
    for (const row of linkedRows) {
      if (!row.materialId) continue;
      let byProduct = refsByMat.get(row.materialId);
      if (!byProduct) {
        byProduct = new Map();
        refsByMat.set(row.materialId, byProduct);
      }
      const existing = byProduct.get(row.productId);
      if (!existing || row.locale === "pt") {
        byProduct.set(row.productId, {
          id: row.productId,
          kind: "COURSE",
          title: row.courseTitle ?? row.productId,
          moduleTitle: row.moduleTitle,
        });
      }
    }

    const trByMat = new Map<
      string,
      {
        pt?: { slug: string; title: string; summary: string; richContent: RichTextDoc | null };
        it?: { slug: string; title: string; summary: string; richContent: RichTextDoc | null };
      }
    >();

    for (const tr of trRows) {
      const current = trByMat.get(tr.materialId) ?? {};
      const entry = {
        slug: tr.slug,
        title: tr.title,
        summary: tr.summary,
        richContent: (tr.richContentJson as RichTextDoc | null) ?? null,
      };
      if (tr.locale === "pt") current.pt = entry;
      else current.it = entry;
      trByMat.set(tr.materialId, current);
    }

    return rows.map((row) => {
      const links = taxMap.get(row.id) ?? { categoryIds: [], tagIds: [] };
      return {
        id: row.id,
        disciplineId: row.disciplineId,
        legacyDiscipline: row.legacyDiscipline,
        cefrLevel: row.cefrLevel,
        levelLabel: row.levelLabel,
        resourceType: row.resourceType,
        isFreeArea: row.isFreeArea,
        freeAreaUntil: row.freeAreaUntil,
        freeAccessGate: row.freeAccessGate,
        status: row.status,
        coverImagePath: row.coverImagePath,
        mediaAssetId: row.mediaAssetId,
        videoProvider: row.videoProvider,
        videoExternalId: row.videoExternalId,
        externalUrl: row.externalUrl,
        durationLabel: row.durationLabel,
        r2ObjectKey: row.r2ObjectKey,
        downloadFileName: row.downloadFileName,
        downloadCount: row.downloadCount,
        publishedAt: row.publishedAt?.toISOString() ?? null,
        updatedAt: row.updatedAt.toISOString(),
        deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
        categoryIds: links.categoryIds,
        tagIds: links.tagIds,
        disciplineIds: discByMat.get(row.id) ?? [],
        linkedReferences: [...(refsByMat.get(row.id)?.values() ?? [])],
        translations: trByMat.get(row.id) ?? {},
      };
    });
  }

  async upsertSupportMaterial(
    input: UpsertSupportMaterialInput,
    now: Date,
    actorUserId: string,
  ): Promise<Result<SupportMaterialRecord, AppError>> {
    const id = input.id ?? generateUuidV7(now.getTime());
    const publishedAt = input.status === "PUBLISHED" ? now : null;
    const freeAreaUntil = resolveFreeAreaUntil(input);

    try {
      const failure = await this.db.transaction(async (tx): Promise<AppError | null> => {
        const [existing] = await tx
          .select({ id: supportMaterials.id, publishedAt: supportMaterials.publishedAt })
          .from(supportMaterials)
          .where(eq(supportMaterials.id, id))
          .limit(1);
        const isUpdate = Boolean(existing);

        if (existing) {
          await tx
            .update(supportMaterials)
            .set({
              disciplineId: input.disciplineId ?? null,
              legacyDiscipline: input.legacyDiscipline,
              cefrLevel: input.cefrLevel ?? null,
              levelLabel: input.levelLabel,
              resourceType: input.resourceType,
              isFreeArea: input.isFreeArea,
              freeAreaUntil,
              freeAccessGate: input.freeAccessGate,
              status: input.status,
              coverImagePath: input.coverImagePath || null,
              mediaAssetId: input.mediaAssetId ?? null,
              videoProvider: input.videoProvider ?? null,
              videoExternalId: input.videoExternalId || null,
              externalUrl: input.externalUrl || null,
              durationLabel: input.durationLabel || null,
              publishedAt: existing.publishedAt ?? publishedAt,
              updatedAt: now,
            })
            .where(eq(supportMaterials.id, id));
        } else {
          await tx.insert(supportMaterials).values({
            id,
            disciplineId: input.disciplineId ?? null,
            legacyDiscipline: input.legacyDiscipline,
            cefrLevel: input.cefrLevel ?? null,
            levelLabel: input.levelLabel,
            resourceType: input.resourceType,
            isFreeArea: input.isFreeArea,
            freeAreaUntil,
            freeAccessGate: input.freeAccessGate,
            status: input.status,
            coverImagePath: input.coverImagePath || null,
            mediaAssetId: input.mediaAssetId ?? null,
            videoProvider: input.videoProvider ?? null,
            videoExternalId: input.videoExternalId || null,
            externalUrl: input.externalUrl || null,
            durationLabel: input.durationLabel || null,
            publishedAt,
            createdAt: now,
            updatedAt: now,
          });
        }

        for (const [locale, tr] of [
          ["pt", input.pt],
          ["it", input.it],
        ] as const) {
          if (!tr) continue;
          const slug = tr.slug || slugifyEditorialText(tr.title) || `material-${locale}-${id.slice(-6)}`;
          const [existingTr] = await tx
            .select({ id: supportMaterialTranslations.id })
            .from(supportMaterialTranslations)
            .where(
              and(
                eq(supportMaterialTranslations.materialId, id),
                eq(supportMaterialTranslations.locale, locale),
              ),
            )
            .limit(1);

          if (existingTr) {
            await tx
              .update(supportMaterialTranslations)
              .set({
                slug,
                title: tr.title,
                summary: tr.summary,
                richContentJson: (tr.richContent as Record<string, unknown> | null) ?? null,
                updatedAt: now,
              })
              .where(eq(supportMaterialTranslations.id, existingTr.id));
          } else {
            await tx.insert(supportMaterialTranslations).values({
              id: generateUuidV7(now.getTime()),
              materialId: id,
              locale,
              slug,
              title: tr.title,
              summary: tr.summary,
              richContentJson: (tr.richContent as Record<string, unknown> | null) ?? null,
              createdAt: now,
              updatedAt: now,
            });
          }
        }

        await this.replaceEntityTaxonomy(tx, "SUPPORT_MATERIAL", id, input.categoryIds, input.tagIds);
        const disciplines = await this.replaceDisciplinesInTx(
          tx,
          "SUPPORT_MATERIAL",
          id,
          input.disciplineIds,
        );
        if (!disciplines.ok) return disciplines.error;
        await writeAuditLog(tx, {
          actorUserId,
          action: isUpdate ? "SUPPORT_MATERIAL_UPDATED" : "SUPPORT_MATERIAL_CREATED",
          resourceType: "support_material",
          resourceId: id,
          metadataSafe: {
            status: input.status,
            isFreeArea: input.isFreeArea,
            resourceType: input.resourceType,
          },
          now,
        });
        return null;
      });
      if (failure) return err(failure);

      const all = await this.listSupportMaterials();
      const saved = all.find((m) => m.id === id);
      if (!saved) {
        return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
      }
      return ok(saved);
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists"));
      }
      throw error;
    }
  }

  async deleteSupportMaterial(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: supportMaterials.id })
        .from(supportMaterials)
        .where(and(eq(supportMaterials.id, id), isNull(supportMaterials.deletedAt)))
        .limit(1);
      if (!row) return false;
      const now = new Date();
      const trs = await tx
        .select({ id: supportMaterialTranslations.id, slug: supportMaterialTranslations.slug })
        .from(supportMaterialTranslations)
        .where(eq(supportMaterialTranslations.materialId, id));
      for (const tr of trs) {
        await tx
          .update(supportMaterialTranslations)
          .set({ slug: tombstoneSlug(tr.slug, id), updatedAt: now })
          .where(eq(supportMaterialTranslations.id, tr.id));
      }
      await tx
        .update(supportMaterials)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(supportMaterials.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "SUPPORT_MATERIAL_DELETED",
        resourceType: "support_material",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  async restoreSupportMaterial(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: supportMaterials.id })
        .from(supportMaterials)
        .where(eq(supportMaterials.id, id))
        .limit(1);
      if (!row) return false;
      const now = new Date();
      const trs = await tx
        .select({
          id: supportMaterialTranslations.id,
          locale: supportMaterialTranslations.locale,
          slug: supportMaterialTranslations.slug,
        })
        .from(supportMaterialTranslations)
        .where(eq(supportMaterialTranslations.materialId, id));
      for (const tr of trs) {
        const baseSlug = restoreSlugCandidate(tr.slug, id, false);
        const [conflict] = await tx
          .select({ id: supportMaterialTranslations.id })
          .from(supportMaterialTranslations)
          .where(
            and(
              eq(supportMaterialTranslations.locale, tr.locale),
              eq(supportMaterialTranslations.slug, baseSlug),
              ne(supportMaterialTranslations.materialId, id),
            ),
          )
          .limit(1);
        const finalSlug = restoreSlugCandidate(tr.slug, id, Boolean(conflict));
        await tx
          .update(supportMaterialTranslations)
          .set({ slug: finalSlug, updatedAt: now })
          .where(eq(supportMaterialTranslations.id, tr.id));
      }
      await tx
        .update(supportMaterials)
        .set({ deletedAt: null, updatedAt: now })
        .where(eq(supportMaterials.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "SUPPORT_MATERIAL_RESTORED",
        resourceType: "support_material",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }
}
