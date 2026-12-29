import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { TaxonomyRepositoryPort } from "@/domain/ports/taxonomy.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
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
  SupportMaterialRecord,
  TagRecord,
  TaxonomyEntityType,
  TaxonomySnapshot,
} from "@/domain/taxonomy/types";

export class TaxonomyService {
  constructor(
    private readonly repo: TaxonomyRepositoryPort,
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
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    return this.repo.upsertDiscipline(input, this.clock.now(), auth.data.user.id);
  }

  async deleteDiscipline(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteDiscipline(id, auth.data.user.id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreDiscipline(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreDiscipline(id, auth.data.user.id);
    if (!restored) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  /**
   * Cria ou atualiza uma categoria, validando ciclo na árvore quando há `id` + `parentId`.
   *
   * @param actor Ator autenticado (`content:manage_taxonomy`, ADMIN + 2FA).
   * @param input Payload validado por `upsertCategorySchema` (inclui `parentId` opcional).
   * @returns Categoria salva; `422 VALIDATION_ERROR` (`adminStudio.errors.categoryCycle`) se o movimento criaria ciclo.
   * @throws Propaga falhas inesperadas do repositório.
   * @example
   * await service.upsertCategory(admin, { id, namePt: "Gramática", nameIt: "Grammatica", parentId: raizId, position: 1 });
   */
  async upsertCategory(
    actor: AuthenticatedActor | null,
    input: UpsertCategoryInput,
  ): Promise<Result<CategoryRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    if (input.id && input.parentId) {
      const cycle = await this.detectCategoryCycle(input.id, input.parentId);
      if (cycle) return cycle;
    }
    return this.repo.upsertCategory(input, this.clock.now(), auth.data.user.id);
  }

  /**
   * Move uma categoria na árvore (nova mãe ou raiz), rejeitando ciclos com `422`.
   *
   * @param actor Ator autenticado (`content:manage_taxonomy`, ADMIN + 2FA).
   * @param categoryId Categoria que será movida.
   * @param parentId Nova mãe (`null` = mover para a raiz).
   * @returns Categoria atualizada; `422 VALIDATION_ERROR` (`adminStudio.errors.categoryCycle`) se `parentId` for a própria categoria ou descendente.
   * @throws Propaga falhas inesperadas do repositório.
   * @example
   * await service.setCategoryParent(admin, categoriaId, null); // move para a raiz
   * await service.setCategoryParent(admin, categoriaId, outraRaizId); // move para irmã/outra árvore
   */
  async setCategoryParent(
    actor: AuthenticatedActor | null,
    categoryId: string,
    parentId: string | null,
  ): Promise<Result<CategoryRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    if (parentId !== null) {
      const cycle = await this.detectCategoryCycle(categoryId, parentId);
      if (cycle) return cycle;
    }
    return this.repo.setCategoryParent(categoryId, parentId, this.clock.now(), auth.data.user.id);
  }

  /** Valida (fora e dentro da transação do repositório) se mover `categoryId` sob `parentId` forma ciclo. */
  private async detectCategoryCycle(
    categoryId: string,
    parentId: string,
  ): Promise<Result<never, AppError> | null> {
    const links = await this.repo.getCategoryParentLinks();
    const cyclic = wouldCreateCategoryCycle(categoryId, parentId, (id) => links.get(id) ?? null);
    return cyclic ? err(createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.categoryCycle")) : null;
  }

  async deleteCategory(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteCategory(id, auth.data.user.id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreCategory(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    const restored = await this.repo.restoreCategory(id, auth.data.user.id);
    if (!restored) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async createTag(
    actor: AuthenticatedActor | null,
    input: CreateTagInput,
  ): Promise<Result<TagRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    return ok(await this.repo.findOrCreateTag(input, this.clock.now(), auth.data.user.id));
  }

  async updateTag(
    actor: AuthenticatedActor | null,
    id: string,
    input: CreateTagInput,
  ): Promise<Result<TagRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    return this.repo.updateTag(id, input, auth.data.user.id);
  }

  async deleteTag(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    const deleted = await this.repo.deleteTag(id, auth.data.user.id);
    if (!deleted) return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    return ok(undefined);
  }

  async restoreTag(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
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
    // Vínculo de categorias/tags de uma entidade de conteúdo acompanha a edição do conteúdo
    // (EDITOR mantém `content:manage_blog`); o catálogo em si exige `content:manage_taxonomy`.
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    await this.repo.setEntityTaxonomy(entityType, entityId, categoryIds, tagIds, auth.data.user.id);
    return ok(undefined);
  }

  async getEntitiesTaxonomy(entityType: TaxonomyEntityType, entityIds: readonly string[]) {
    return this.repo.getEntitiesTaxonomy(entityType, entityIds);
  }

  /**
   * Substitui as disciplinas N-N de uma entidade (Aula, Módulo, Curso, Formação etc.).
   *
   * @param actor Ator autenticado (`content:manage_taxonomy`, ADMIN + 2FA).
   * @param entityType Tipo da entidade (enum `taxonomy_entity_type`).
   * @param entityId Identificador da entidade alvo.
   * @param disciplineIds Lista completa de disciplinas (deduplicada; vazio limpa os vínculos).
   * @returns `ok(undefined)` quando gravado; `422 VALIDATION_ERROR` (`adminStudio.errors.disciplineNotFound`) se alguma disciplina não existir/estiver excluída.
   * @throws Propaga falhas inesperadas do repositório.
   * @example
   * await service.setEntityDisciplines(admin, "LESSON", lessonId, [discA.id, discB.id]);
   */
  async setEntityDisciplines(
    actor: AuthenticatedActor | null,
    entityType: TaxonomyEntityType,
    entityId: string,
    disciplineIds: readonly string[],
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    return this.repo.setEntityDisciplines(
      entityType,
      entityId,
      [...new Set(disciplineIds)],
      auth.data.user.id,
    );
  }

  /**
   * Lista as disciplinas N-N vinculadas a uma entidade.
   *
   * @param actor Ator autenticado (`content:manage_taxonomy`, ADMIN + 2FA).
   * @param entityType Tipo da entidade.
   * @param entityId Identificador da entidade.
   * @returns Ids das disciplinas vinculadas (ordem estável por criação do vínculo).
   * @throws Propaga falhas inesperadas do repositório.
   * @example
   * const res = await service.getEntityDisciplines(admin, "COURSE", courseId);
   */
  async getEntityDisciplines(
    actor: AuthenticatedActor | null,
    entityType: TaxonomyEntityType,
    entityId: string,
  ): Promise<Result<readonly string[], AppError>> {
    const auth = assertPermission(actor, "content:manage_taxonomy");
    if (!auth.ok) return auth;
    return ok(await this.repo.getEntityDisciplines(entityType, entityId));
  }
}
