import type { UpsertModuleInput } from "@/application/contracts/teaching.contracts";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { TeachingRepositoryPort } from "@/domain/ports/teaching.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import type { ModuleRecord } from "@/domain/teaching/types";

const NOT_FOUND_KEY = "adminStudio.errors.notFound";

/**
 * Casos de uso dos Módulos reutilizáveis (Estúdio IA v2, M2 — `juliapontes#115`): CRUD
 * standalone (`modules.course_id` legado fica `null`), vínculo de aulas (`linkLesson`/
 * `unlinkLesson` em `module_lessons` com espelho em `module_items`) e vínculo a cursos
 * (`linkToCourse`/`unlinkFromCourse` em `course_modules` — o mesmo módulo em N cursos).
 *
 * Todas as operações exigem `lms:manage_curriculum` (`ADMIN` + 2FA).
 *
 * @example
 * const service = new ModulesService({ repo, clock });
 * await service.linkToCourse(admin, moduleId, courseA);
 * await service.linkToCourse(admin, moduleId, courseB); // módulo reutilizado em 2 cursos
 */
export class ModulesService {
  constructor(
    private readonly deps: {
      readonly repo: TeachingRepositoryPort;
      readonly clock: ClockPort;
    },
  ) {}

  /**
   * Lista os Módulos não excluídos com aulas e cursos vinculados.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`, ADMIN + 2FA).
   * @returns Módulos ordenados por `position`/criação.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const res = await service.list(admin);
   */
  async list(actor: AuthenticatedActor | null): Promise<Result<readonly ModuleRecord[], AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listModules());
  }

  /**
   * Busca um Módulo pelo id (`404` se não existir ou estiver excluído).
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param moduleId Id do Módulo.
   * @returns Módulo hidratado ou `404 NOT_FOUND`.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const res = await service.getById(admin, moduleId);
   */
  async getById(
    actor: AuthenticatedActor | null,
    moduleId: string,
  ): Promise<Result<ModuleRecord, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    const record = await this.deps.repo.findModuleById(moduleId);
    if (!record || record.deletedAt !== null) {
      return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    }
    return ok(record);
  }

  /**
   * Cria (sem `id`) ou atualiza um Módulo standalone.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param input Payload validado por `upsertModuleSchema` (inclui `isFreeArea`/`freeAreaUntil`).
   * @returns Módulo salvo; `409 VALIDATION_ERROR` (`adminStudio.errors.slugAlreadyExists`) se o slug já existe.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.upsert(admin, { titlePt: "Módulo 1", titleIt: "Modulo 1", slug: "modulo-1" });
   */
  async upsert(
    actor: AuthenticatedActor | null,
    input: UpsertModuleInput,
  ): Promise<Result<ModuleRecord, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    const now = this.deps.clock.now();
    const id = input.id ?? generateUuidV7(now.getTime());
    return this.deps.repo.upsertModule(
      {
        id,
        titlePt: input.titlePt,
        titleIt: input.titleIt,
        slug: input.slug ?? null,
        status: input.status,
        position: input.position,
        // Flags da Área Gratuita (Fase G, `#127`): ausência = não alterar no update.
        ...(input.isFreeArea !== undefined
          ? { isFreeArea: input.isFreeArea, freeAreaUntil: input.freeAreaUntil }
          : {}),
        now,
      },
      auth.data.user.id,
    );
  }

  /**
   * Soft delete de um Módulo.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param moduleId Id do Módulo.
   * @returns `ok(undefined)` ou `404 NOT_FOUND`.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.remove(admin, moduleId);
   */
  async remove(actor: AuthenticatedActor | null, moduleId: string): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    const deleted = await this.deps.repo.deleteModule(
      moduleId,
      this.deps.clock.now(),
      auth.data.user.id,
    );
    if (!deleted) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    return ok(undefined);
  }

  /**
   * Vincula uma aula ao Módulo (idempotente; sem `position` anexa ao fim).
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param moduleId Id do Módulo.
   * @param lessonId Id da aula.
   * @param position Posição na ordem (opcional).
   * @returns `ok(undefined)`; `404` se Módulo ou aula não existirem.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.linkLesson(admin, moduleId, lessonId, 1);
   */
  async linkLesson(
    actor: AuthenticatedActor | null,
    moduleId: string,
    lessonId: string,
    position?: number,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    return this.deps.repo.linkLessonToModule(
      moduleId,
      lessonId,
      position ?? null,
      this.deps.clock.now(),
      auth.data.user.id,
    );
  }

  /**
   * Desvincula uma aula do Módulo (remove de `module_lessons` e do espelho `module_items`).
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param moduleId Id do Módulo.
   * @param lessonId Id da aula.
   * @returns `ok(undefined)`; `404` se o Módulo não existir.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.unlinkLesson(admin, moduleId, lessonId);
   */
  async unlinkLesson(
    actor: AuthenticatedActor | null,
    moduleId: string,
    lessonId: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    return this.deps.repo.unlinkLessonFromModule(
      moduleId,
      lessonId,
      this.deps.clock.now(),
      auth.data.user.id,
    );
  }

  /**
   * Vincula o Módulo a um curso (reutilizável em N cursos; idempotente).
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param moduleId Id do Módulo.
   * @param courseId Id do curso.
   * @param position Posição do módulo no curso (opcional; ausente = fim).
   * @returns `ok(undefined)`; `404` se Módulo ou curso não existirem.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.linkToCourse(admin, moduleId, courseId, 1);
   */
  async linkToCourse(
    actor: AuthenticatedActor | null,
    moduleId: string,
    courseId: string,
    position?: number,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    return this.deps.repo.linkModuleToCourse(
      moduleId,
      courseId,
      position ?? null,
      this.deps.clock.now(),
      auth.data.user.id,
    );
  }

  /**
   * Desvincula o Módulo de um curso.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param moduleId Id do Módulo.
   * @param courseId Id do curso.
   * @returns `ok(undefined)`; `404` se o Módulo não existir.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.unlinkFromCourse(admin, moduleId, courseId);
   */
  async unlinkFromCourse(
    actor: AuthenticatedActor | null,
    moduleId: string,
    courseId: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    return this.deps.repo.unlinkModuleFromCourse(
      moduleId,
      courseId,
      this.deps.clock.now(),
      auth.data.user.id,
    );
  }
}
