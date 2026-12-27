import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import type {
  CreateTagInput,
  UpsertCategoryInput,
  UpsertDisciplineInput,
  UpsertSupportMaterialInput,
} from "@/domain/taxonomy/contracts";
import type {
  CategoryRecord,
  DisciplineRecord,
  SupportMaterialRecord,
  TagRecord,
  TaxonomyEntityType,
  TaxonomySnapshot,
} from "@/domain/taxonomy/types";
import type { PgTaxonomyRepository } from "@/infrastructure/taxonomy/pg-taxonomy.repository";

export class TaxonomyService {
  constructor(
    private readonly repo: PgTaxonomyRepository,
    private readonly clock: ClockPort,
  ) {}

  async getSnapshot(
    actor: AuthenticatedActor | null,
    includeDeleted = false,
  ): Promise<Result<TaxonomySnapshot, AppError>> {
    const auth = assertPermission(actor, "admin:access_studio");
    if (!auth.ok) return auth;
    return ok(await this.repo.getTaxonomySnapshot(includeDeleted));
  }

  async upsertDiscipline(
    actor: AuthenticatedActor | null,
    input: UpsertDisciplineInput,
  ): Promise<Result<DisciplineRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return this.repo.upsertDiscipline(input, this.clock.now());
  }

  async deleteDiscipline(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteDiscipline(id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreDiscipline(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreDiscipline(id);
    if (!restored) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async upsertCategory(
    actor: AuthenticatedActor | null,
    input: UpsertCategoryInput,
  ): Promise<Result<CategoryRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return this.repo.upsertCategory(input, this.clock.now());
  }

  async deleteCategory(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteCategory(id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreCategory(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreCategory(id);
    if (!restored) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async createTag(
    actor: AuthenticatedActor | null,
    input: CreateTagInput,
  ): Promise<Result<TagRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return ok(await this.repo.findOrCreateTag(input, this.clock.now()));
  }

  async updateTag(
    actor: AuthenticatedActor | null,
    id: string,
    input: CreateTagInput,
  ): Promise<Result<TagRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return this.repo.updateTag(id, input);
  }

  async deleteTag(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteTag(id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreTag(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreTag(id);
    if (!restored) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async listSupportMaterials(
    actor: AuthenticatedActor | null,
    includeDeleted = false,
  ): Promise<Result<readonly SupportMaterialRecord[], AppError>> {
    const auth = assertPermission(actor, "content:manage_free_area");
    if (!auth.ok) return auth;
    return ok(await this.repo.listSupportMaterials(includeDeleted));
  }

  async upsertSupportMaterial(
    actor: AuthenticatedActor | null,
    input: UpsertSupportMaterialInput,
  ): Promise<Result<SupportMaterialRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_free_area");
    if (!auth.ok) return auth;
    return this.repo.upsertSupportMaterial(input, this.clock.now());
  }

  async deleteSupportMaterial(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_free_area");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteSupportMaterial(id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreSupportMaterial(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_free_area");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreSupportMaterial(id);
    if (!restored) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async setEntityTaxonomy(
    entityType: TaxonomyEntityType,
    entityId: string,
    categoryIds: readonly string[],
    tagIds: readonly string[],
  ): Promise<void> {
    await this.repo.setEntityTaxonomy(entityType, entityId, categoryIds, tagIds);
  }

  async getEntitiesTaxonomy(entityType: TaxonomyEntityType, entityIds: readonly string[]) {
    return this.repo.getEntitiesTaxonomy(entityType, entityIds);
  }
}
