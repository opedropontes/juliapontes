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
    return this.repo.upsertDiscipline(input, this.clock.now(), auth.data.user.id);
  }

  async deleteDiscipline(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteDiscipline(id, auth.data.user.id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreDiscipline(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreDiscipline(id, auth.data.user.id);
    if (!restored) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async upsertCategory(
    actor: AuthenticatedActor | null,
    input: UpsertCategoryInput,
  ): Promise<Result<CategoryRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return this.repo.upsertCategory(input, this.clock.now(), auth.data.user.id);
  }

  async deleteCategory(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteCategory(id, auth.data.user.id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreCategory(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreCategory(id, auth.data.user.id);
    if (!restored) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async createTag(
    actor: AuthenticatedActor | null,
    input: CreateTagInput,
  ): Promise<Result<TagRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return ok(await this.repo.findOrCreateTag(input, this.clock.now(), auth.data.user.id));
  }

  async updateTag(
    actor: AuthenticatedActor | null,
    id: string,
    input: CreateTagInput,
  ): Promise<Result<TagRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return this.repo.updateTag(id, input, auth.data.user.id);
  }

  async deleteTag(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteTag(id, auth.data.user.id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreTag(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreTag(id, auth.data.user.id);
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
    return this.repo.upsertSupportMaterial(input, this.clock.now(), auth.data.user.id);
  }

  async deleteSupportMaterial(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_free_area");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteSupportMaterial(id, auth.data.user.id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreSupportMaterial(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_free_area");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreSupportMaterial(id, auth.data.user.id);
    if (!restored) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async setEntityTaxonomy(
    actor: AuthenticatedActor | null,
    entityType: TaxonomyEntityType,
    entityId: string,
    categoryIds: readonly string[],
    tagIds: readonly string[],
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    await this.repo.setEntityTaxonomy(entityType, entityId, categoryIds, tagIds, auth.data.user.id);
    return ok(undefined);
  }

  async getEntitiesTaxonomy(entityType: TaxonomyEntityType, entityIds: readonly string[]) {
    return this.repo.getEntitiesTaxonomy(entityType, entityIds);
  }
}
