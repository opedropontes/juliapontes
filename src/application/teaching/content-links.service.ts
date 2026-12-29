import type { LinkContentInput } from "@/application/contracts/teaching.contracts";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { TeachingRepositoryPort } from "@/domain/ports/teaching.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import type {
  ContentLinkParentType,
  ContentLinkRecord,
} from "@/domain/teaching/types";

const NOT_FOUND_KEY = "adminStudio.errors.notFound";

/**
 * Casos de uso de `content_links` (Estúdio IA v2, M2 — `juliapontes#115`): anexa
 * Material de Apoio (`SUPPORT_MATERIAL`) e Avaliações (`ASSESSMENT` — Quiz ou Lista) a
 * Aula, Módulo, Curso ou Formação. Sem FK polimórfica no banco: a existência do pai e do
 * filho é validada no service antes do INSERT; o índice único
 * `content_links_unique_idx` barra duplicados (`409`).
 *
 * Todas as operações exigem `lms:manage_curriculum` (`ADMIN` + 2FA).
 *
 * @example
 * const service = new ContentLinksService({ repo, clock });
 * await service.link(admin, { parentType: "COURSE", parentId: courseId, childType: "SUPPORT_MATERIAL", childId: materialId, position: 1 });
 */
export class ContentLinksService {
  constructor(
    private readonly deps: {
      readonly repo: TeachingRepositoryPort;
      readonly clock: ClockPort;
    },
  ) {}

  /**
   * Anexa um conteúdo-filho a uma entidade-pai, validando que ambos existem.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param input Payload validado por `linkContentSchema`.
   * @returns Vínculo criado; `404 NOT_FOUND` se o pai ou o filho não existir; `409 VALIDATION_ERROR` (`teaching.errors.contentLinkExists`) se já vinculado.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.link(admin, { parentType: "LESSON", parentId: lessonId, childType: "ASSESSMENT", childId: assessmentId, position: 1 });
   */
  async link(
    actor: AuthenticatedActor | null,
    input: LinkContentInput,
  ): Promise<Result<ContentLinkRecord, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;

    const [parentExists, childExists] = await Promise.all([
      this.deps.repo.entityExists(input.parentType, input.parentId),
      this.deps.repo.entityExists(input.childType, input.childId),
    ]);
    if (!parentExists || !childExists) {
      return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    }

    const now = this.deps.clock.now();
    return this.deps.repo.linkContent(
      {
        id: generateUuidV7(now.getTime()),
        parentType: input.parentType,
        parentId: input.parentId,
        childType: input.childType,
        childId: input.childId,
        position: input.position,
        now,
      },
      auth.data.user.id,
    );
  }

  /**
   * Remove um vínculo pelo id.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param linkId Id do vínculo (`content_links.id`).
   * @returns `ok(undefined)` ou `404 NOT_FOUND`.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.unlink(admin, linkId);
   */
  async unlink(
    actor: AuthenticatedActor | null,
    linkId: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    const removed = await this.deps.repo.unlinkContent(linkId, auth.data.user.id);
    if (!removed) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    return ok(undefined);
  }

  /**
   * Lista os vínculos de uma entidade-pai ordenados por `position`.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param parentType Tipo do pai (`LESSON|MODULE|COURSE|FORMATION`).
   * @param parentId Id do pai.
   * @returns Vínculos do pai.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const res = await service.list(admin, "COURSE", courseId);
   */
  async list(
    actor: AuthenticatedActor | null,
    parentType: ContentLinkParentType,
    parentId: string,
  ): Promise<Result<readonly ContentLinkRecord[], AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listContentLinks(parentType, parentId));
  }
}
