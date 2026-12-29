import type { AddPrerequisiteInput } from "@/application/contracts/teaching.contracts";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { TeachingRepositoryPort } from "@/domain/ports/teaching.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { wouldCreatePrerequisiteCycle } from "@/domain/teaching/prerequisite-graph";
import type { PrerequisiteRecord, TeachingEntityType } from "@/domain/teaching/types";

const NOT_FOUND_KEY = "adminStudio.errors.notFound";

/**
 * Casos de uso dos Pré-requisitos do Ensino (Estúdio IA v2, M2 — `juliapontes#115`):
 * `add` valida existência da entidade e do pré-requisito, rejeita auto-referência
 * (`422 VALIDATION_ERROR`) e ciclo no grafo via DFS/Kahn (`422 PREREQUISITE_CYCLE`);
 * `remove`; `list`; e `checkAccess` — o gate do aluno (`403 PREREQUISITE_NOT_MET` quando
 * existe pré-requisito `blocksAccess = true` não concluído).
 *
 * Operações de escrita exigem `lms:manage_curriculum` (`ADMIN` + 2FA). `checkAccess` é
 * chamado pelos serviços de aluno (`LmsService`, `AssessmentsService`, `ContentService`)
 * com o ator autenticado (anônimo não tem conclusão a avaliar).
 *
 * @example
 * const service = new PrerequisitesService({ repo, clock });
 * const add = await service.add(admin, { entityType: "LESSON", entityId: lessonB, prerequisiteType: "LESSON", prerequisiteId: lessonA, blocksAccess: true });
 * const gate = await service.checkAccess(student, "LESSON", lessonB); // 403 até concluir lessonA
 */
export class PrerequisitesService {
  constructor(
    private readonly deps: {
      readonly repo: TeachingRepositoryPort;
      readonly clock: ClockPort;
    },
  ) {}

  /**
   * Lista os pré-requisitos de uma entidade de Ensino.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param entityType Tipo da entidade.
   * @param entityId Id da entidade.
   * @returns Pré-requisitos configurados.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const res = await service.list(admin, "LESSON", lessonId);
   */
  async list(
    actor: AuthenticatedActor | null,
    entityType: TeachingEntityType,
    entityId: string,
  ): Promise<Result<readonly PrerequisiteRecord[], AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listPrerequisites(entityType, entityId));
  }

  /**
   * Adiciona um pré-requisito a uma entidade de Ensino.
   *
   * Validações (nesta ordem): auto-referência (`422 VALIDATION_ERROR`), existência da
   * entidade e do pré-requisito (`404 NOT_FOUND`), ciclo no grafo (`422 PREREQUISITE_CYCLE`)
   * e duplicidade (`409 VALIDATION_ERROR` no repositório).
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param input Payload validado por `addPrerequisiteSchema`.
   * @returns Pré-requisito criado ou erro canônico.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.add(admin, { entityType: "COURSE", entityId: courseId, prerequisiteType: "LESSON", prerequisiteId: lessonId, blocksAccess: false });
   */
  async add(
    actor: AuthenticatedActor | null,
    input: AddPrerequisiteInput,
  ): Promise<Result<PrerequisiteRecord, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;

    if (input.entityType === input.prerequisiteType && input.entityId === input.prerequisiteId) {
      return err(createAppError("VALIDATION_ERROR", 422, "teaching.errors.prerequisiteSelf"));
    }

    const [entityExists, prerequisiteExists] = await Promise.all([
      this.deps.repo.entityExists(input.entityType, input.entityId),
      this.deps.repo.entityExists(input.prerequisiteType, input.prerequisiteId),
    ]);
    if (!entityExists || !prerequisiteExists) {
      return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    }

    const existingEdges = await this.deps.repo.listAllPrerequisiteEdges();
    const cycle = wouldCreatePrerequisiteCycle(existingEdges, {
      entityType: input.entityType,
      entityId: input.entityId,
      prerequisiteType: input.prerequisiteType,
      prerequisiteId: input.prerequisiteId,
    });
    if (cycle) {
      return err(createAppError("PREREQUISITE_CYCLE", 422, "teaching.errors.prerequisiteCycle"));
    }

    const now = this.deps.clock.now();
    return this.deps.repo.addPrerequisite(
      {
        id: generateUuidV7(now.getTime()),
        entityType: input.entityType,
        entityId: input.entityId,
        prerequisiteType: input.prerequisiteType,
        prerequisiteId: input.prerequisiteId,
        blocksAccess: input.blocksAccess,
      },
      auth.data.user.id,
    );
  }

  /**
   * Remove um pré-requisito pelo id.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param prerequisiteId Id do pré-requisito.
   * @returns `ok(undefined)` ou `404 NOT_FOUND`.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.remove(admin, prerequisiteId);
   */
  async remove(
    actor: AuthenticatedActor | null,
    prerequisiteId: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    const removed = await this.deps.repo.removePrerequisite(prerequisiteId, auth.data.user.id);
    if (!removed) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    return ok(undefined);
  }

  /**
   * Gate de acesso do aluno: bloqueia (`403 PREREQUISITE_NOT_MET`) quando há pré-requisito
   * `blocks_access = true` ainda não concluído pelo usuário. Pré-requisitos advisory
   * (`blocks_access = false`) nunca bloqueiam; ator anônimo não é avaliado.
   *
   * @param actor Ator autenticado (ou `null` na Área Gratuita pública — libera).
   * @param entityType Tipo da entidade acessada (`LESSON|ASSESSMENT|SUPPORT_MATERIAL|…`).
   * @param entityId Id da entidade acessada.
   * @returns `ok(undefined)` quando liberado; `403 PREREQUISITE_NOT_MET` com `details.prerequisites` quando bloqueado.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const gate = await service.checkAccess(student, "LESSON", lessonId);
   * if (!gate.ok) return gate; // 403
   */
  async checkAccess(
    actor: AuthenticatedActor | null,
    entityType: TeachingEntityType,
    entityId: string,
  ): Promise<Result<void, AppError>> {
    if (!actor) return ok(undefined);
    const unmet = await this.deps.repo.findUnmetBlockingPrerequisites({
      userId: actor.user.id,
      entityType,
      entityId,
    });
    if (unmet.length > 0) {
      return err(
        createAppError("PREREQUISITE_NOT_MET", 403, "teaching.errors.prerequisiteNotMet", {
          prerequisites: unmet.map((p) => ({
            type: p.prerequisiteType,
            id: p.prerequisiteId,
          })),
        }),
      );
    }
    return ok(undefined);
  }
}
