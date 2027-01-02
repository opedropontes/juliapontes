import type { UpsertFormationInput } from "@/application/contracts/teaching.contracts";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { FormationTranslationRepoInput, TeachingRepositoryPort } from "@/domain/ports/teaching.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { MIN_FORMATION_COURSES, type FormationRecord } from "@/domain/teaching/types";

const NOT_FOUND_KEY = "adminStudio.errors.notFound";
const MIN_COURSES_ERROR = (): AppError =>
  createAppError("FORMATION_MIN_COURSES", 422, "teaching.errors.formationMinCourses");

/**
 * Casos de uso das Formações (Estúdio IA v2, M2 — `juliapontes#115`): CRUD com traduções
 * PT/IT, vínculo N-N com cursos (`addCourse`/`removeCourse`/`reorderCourses`) e publicação
 * condicionada a **pelo menos 2 cursos** (`422 FORMATION_MIN_COURSES`).
 *
 * Todas as operações exigem `lms:manage_curriculum` (`ADMIN` + 2FA).
 *
 * @example
 * const service = new FormationsService({ repo, clock });
 * const res = await service.publish(adminActor, formationId);
 * if (!res.ok && res.error.code === "FORMATION_MIN_COURSES") {
 *   // adicionar cursos antes de publicar
 * }
 */
export class FormationsService {
  constructor(
    private readonly deps: {
      readonly repo: TeachingRepositoryPort;
      readonly clock: ClockPort;
    },
  ) {}

  /**
   * Lista as Formações não excluídas.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`, ADMIN + 2FA).
   * @returns Formações com traduções e cursos ordenados.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const res = await service.list(admin);
   */
  async list(actor: AuthenticatedActor | null): Promise<Result<readonly FormationRecord[], AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listFormations());
  }

  /**
   * Busca uma Formação pelo id (`404` se não existir ou estiver excluída).
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param formationId Id da Formação.
   * @returns Formação hidratada ou `404 NOT_FOUND`.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const res = await service.getById(admin, formationId);
   */
  async getById(
    actor: AuthenticatedActor | null,
    formationId: string,
  ): Promise<Result<FormationRecord, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    const formation = await this.deps.repo.findFormationById(formationId);
    if (!formation || formation.deletedAt !== null) {
      return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    }
    return ok(formation);
  }

  /**
   * Cria (sem `id`) ou atualiza uma Formação com traduções PT/IT. O status inicial é `DRAFT`.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param input Payload validado por `upsertFormationSchema` (inclui `isFreeArea`/`freeAreaUntil`).
   * @returns Formação salva; `409 VALIDATION_ERROR` (`adminStudio.errors.slugAlreadyExists`) se o slug já existe.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.upsert(admin, { slug: "formacao-a1", pt: { title: "Formação A1", summary: "Do zero ao A1." } });
   */
  async upsert(
    actor: AuthenticatedActor | null,
    input: UpsertFormationInput,
  ): Promise<Result<FormationRecord, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const id = input.id ?? generateUuidV7(now.getTime());
    const translations: FormationTranslationRepoInput[] = [];
    if (input.pt) {
      translations.push({
        locale: "pt",
        title: input.pt.title,
        summary: input.pt.summary,
        description: input.pt.description,
      });
    }
    if (input.it) {
      translations.push({
        locale: "it",
        title: input.it.title,
        summary: input.it.summary,
        description: input.it.description,
      });
    }

    return this.deps.repo.upsertFormation(
      {
        id,
        slug: input.slug,
        position: input.position,
        translations,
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
   * Soft delete de uma Formação.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param formationId Id da Formação.
   * @returns `ok(undefined)` ou `404 NOT_FOUND`.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.remove(admin, formationId);
   */
  async remove(
    actor: AuthenticatedActor | null,
    formationId: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    const deleted = await this.deps.repo.deleteFormation(
      formationId,
      this.deps.clock.now(),
      auth.data.user.id,
    );
    if (!deleted) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    return ok(undefined);
  }

  /**
   * Vincula um curso à Formação (idempotente; sem `position` anexa ao fim).
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param formationId Id da Formação.
   * @param courseId Id do curso (`courses.id`).
   * @param position Posição na ordem (opcional).
   * @returns Formação atualizada; `404` se a Formação ou o curso não existirem.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.addCourse(admin, formationId, courseId, 1);
   */
  async addCourse(
    actor: AuthenticatedActor | null,
    formationId: string,
    courseId: string,
    position?: number,
  ): Promise<Result<FormationRecord, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    return this.deps.repo.addFormationCourse(
      formationId,
      courseId,
      position ?? null,
      this.deps.clock.now(),
      auth.data.user.id,
    );
  }

  /**
   * Desvincula um curso da Formação. Formação publicada não pode ficar com menos de 2 cursos.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param formationId Id da Formação.
   * @param courseId Id do curso vinculado.
   * @returns Formação atualizada; `404` se o vínculo não existir; `422 FORMATION_MIN_COURSES` se publicada e cair abaixo de 2.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.removeCourse(admin, formationId, courseId);
   */
  async removeCourse(
    actor: AuthenticatedActor | null,
    formationId: string,
    courseId: string,
  ): Promise<Result<FormationRecord, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    return this.deps.repo.removeFormationCourse(
      formationId,
      courseId,
      this.deps.clock.now(),
      auth.data.user.id,
    );
  }

  /**
   * Reordena os cursos da Formação; `courseIds` deve conter exatamente os cursos vinculados.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param formationId Id da Formação.
   * @param courseIds Ordem completa dos cursos vinculados.
   * @returns Formação atualizada; `422 VALIDATION_ERROR` se o conjunto divergir; `404` se a Formação não existir.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.reorderCourses(admin, formationId, [courseB, courseA]);
   */
  async reorderCourses(
    actor: AuthenticatedActor | null,
    formationId: string,
    courseIds: readonly string[],
  ): Promise<Result<FormationRecord, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;
    return this.deps.repo.reorderFormationCourses(
      formationId,
      courseIds,
      this.deps.clock.now(),
      auth.data.user.id,
    );
  }

  /**
   * Publica a Formação (`DRAFT → PUBLISHED`) revalidando a regra de ≥ 2 cursos.
   *
   * @param actor Ator autenticado (`lms:manage_curriculum`).
   * @param formationId Id da Formação.
   * @returns Formação publicada; `422 FORMATION_MIN_COURSES` com menos de 2 cursos; `404` se não existir.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const res = await service.publish(admin, formationId);
   */
  async publish(
    actor: AuthenticatedActor | null,
    formationId: string,
  ): Promise<Result<FormationRecord, AppError>> {
    const auth = assertPermission(actor, "lms:manage_curriculum");
    if (!auth.ok) return auth;

    const formation = await this.deps.repo.findFormationById(formationId);
    if (!formation || formation.deletedAt !== null) {
      return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    }
    if (formation.courses.length < MIN_FORMATION_COURSES) {
      return err(MIN_COURSES_ERROR());
    }
    return this.deps.repo.publishFormation(formationId, this.deps.clock.now(), auth.data.user.id);
  }
}
