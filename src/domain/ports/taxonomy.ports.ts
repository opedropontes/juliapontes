import type { AppError, Result } from "@/domain/shared/result";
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
  TagRecord,
  TaxonomyEntityType,
  TaxonomySnapshot,
} from "@/domain/taxonomy/types";

/**
 * Porta hexagonal de persistência do módulo `taxonomy` (disciplinas, categorias, tags,
 * materiais de apoio e vínculos de taxonomia por entidade).
 *
 * @example
 * // Em produção: `new PgTaxonomyRepository(databaseUrl)`; em testes: um duplo em memória.
 * const service = new TaxonomyService(repo, clock);
 */
export interface TaxonomyRepositoryPort {
  getTaxonomySnapshot(includeDeleted?: boolean): Promise<TaxonomySnapshot>;
  upsertDiscipline(
    input: UpsertDisciplineInput,
    now: Date,
    actorUserId: string,
  ): Promise<Result<DisciplineRecord, AppError>>;
  deleteDiscipline(id: string, actorUserId: string): Promise<boolean>;
  restoreDiscipline(id: string, actorUserId: string): Promise<boolean>;
  upsertCategory(
    input: UpsertCategoryInput,
    now: Date,
    actorUserId: string,
  ): Promise<Result<CategoryRecord, AppError>>;
  deleteCategory(id: string, actorUserId: string): Promise<boolean>;
  restoreCategory(id: string, actorUserId: string): Promise<boolean>;
  findOrCreateTag(input: CreateTagInput, now: Date, actorUserId: string): Promise<TagRecord>;
  updateTag(
    id: string,
    input: CreateTagInput,
    actorUserId: string,
  ): Promise<Result<TagRecord, AppError>>;
  deleteTag(id: string, actorUserId: string): Promise<boolean>;
  restoreTag(id: string, actorUserId: string): Promise<boolean>;
  listSupportMaterials(includeDeleted?: boolean): Promise<readonly SupportMaterialRecord[]>;
  upsertSupportMaterial(
    input: UpsertSupportMaterialInput,
    now: Date,
    actorUserId: string,
  ): Promise<Result<SupportMaterialRecord, AppError>>;
  deleteSupportMaterial(id: string, actorUserId: string): Promise<boolean>;
  restoreSupportMaterial(id: string, actorUserId: string): Promise<boolean>;
  setEntityTaxonomy(
    entityType: TaxonomyEntityType,
    entityId: string,
    categoryIds: readonly string[],
    tagIds: readonly string[],
    actorUserId: string,
  ): Promise<void>;
  getEntitiesTaxonomy(
    entityType: TaxonomyEntityType,
    entityIds: readonly string[],
  ): Promise<ReadonlyMap<string, EntityTaxonomyLinks>>;
}
