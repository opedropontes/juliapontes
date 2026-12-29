import type { CreateLiveClassInput, LiveClassUpdateInput } from "@/application/contracts/teaching.contracts";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type {
  LiveClassCreateRepoInput,
  LiveClassesRepositoryPort,
  LiveClassUpdateRepoInput,
} from "@/domain/ports/live-classes.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import type { LiveClassLinkType, LiveClassRecord } from "@/domain/teaching/types";

const NOT_FOUND_KEY = "adminStudio.errors.notFound";

/**
 * Casos de uso das Aulas Ao Vivo (Estúdio IA v2, M5 — `juliapontes#119`): CRUD bilíngue,
 * vínculos N-N com Curso/Formação (`linkCourse`/`linkFormation`/`unlink`), produto avulso
 * (`setProduct`, apenas `products.sellable_type = 'LIVE_CLASS'` coerente) e regra de
 * capacidade (`maxSeats = 0` ilimitado; `maxSeats < enrolledCount` → `422 VALIDATION_ERROR`).
 *
 * **RBAC:** todas as operações reutilizam `booking:manage_schedule` (`ADMIN` + 2FA) — mesma
 * permissão que governa a agenda/Aulas 101, pois a aula ao vivo é um evento agendado com
 * provedor de reunião e vagas. A matriz RBAC permanece inalterada (sem nova permissão).
 *
 * @example
 * const service = new LiveClassesService({ repo, clock });
 * const created = await service.create(admin, input);
 * if (created.ok) await service.linkCourse(admin, created.data.id, courseId);
 */
export class LiveClassesService {
  constructor(
    private readonly deps: {
      readonly repo: LiveClassesRepositoryPort;
      readonly clock: ClockPort;
    },
  ) {}

  /**
   * Lista as Aulas Ao Vivo não excluídas, ordenadas por data de início.
   *
   * @param actor Ator autenticado (`booking:manage_schedule`, ADMIN + 2FA).
   * @returns Aulas com vínculos (Curso/Formação) e títulos resolvidos.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const res = await service.list(admin);
   */
  async list(actor: AuthenticatedActor | null): Promise<Result<readonly LiveClassRecord[], AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listLiveClasses());
  }

  /**
   * Busca uma Aula Ao Vivo pelo id (`404` se não existir ou estiver excluída).
   *
   * @param actor Ator autenticado (`booking:manage_schedule`).
   * @param id Id da Aula Ao Vivo.
   * @returns Aula hidratada ou `404 NOT_FOUND`.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const res = await service.getById(admin, liveClassId);
   */
  async getById(
    actor: AuthenticatedActor | null,
    id: string,
  ): Promise<Result<LiveClassRecord, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;
    const record = await this.deps.repo.findLiveClassById(id);
    if (!record || record.deletedAt !== null) {
      return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    }
    return ok(record);
  }

  /**
   * Cria uma Aula Ao Vivo (`DRAFT` por padrão) com id UUIDv7 gerado no servidor.
   *
   * @param actor Ator autenticado (`booking:manage_schedule`).
   * @param input Payload validado por `createLiveClassSchema`.
   * @returns Aula criada; `422` (`teaching.errors.liveClassProductInvalid`) se `productId` não for um `LIVE_CLASS` coerente.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.create(admin, { titlePt: "Aula aberta", titleIt: "Lezione aperta", startsAt, endsAt });
   */
  async create(
    actor: AuthenticatedActor | null,
    input: CreateLiveClassInput,
  ): Promise<Result<LiveClassRecord, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const repoInput: LiveClassCreateRepoInput = {
      id: generateUuidV7(now.getTime()),
      titlePt: input.titlePt,
      titleIt: input.titleIt,
      descriptionPt: input.descriptionPt,
      descriptionIt: input.descriptionIt,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      meetingProvider: input.meetingProvider,
      meetingUrl: input.meetingUrl ?? null,
      maxSeats: input.maxSeats,
      status: input.status,
      productId: input.productId ?? null,
      now,
    };
    return this.deps.repo.createLiveClass(repoInput, auth.data.user.id);
  }

  /**
   * Atualiza campos parciais da Aula Ao Vivo (janela, capacidade e status revalidados na transação).
   *
   * @param actor Ator autenticado (`booking:manage_schedule`).
   * @param id Id da Aula Ao Vivo.
   * @param input Campos parciais validados por `liveClassActionSchema` (`action: "update"`).
   * @returns Aula atualizada; `404` se não existir; `422` janela inválida ou capacidade abaixo dos inscritos.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.update(admin, liveClassId, { maxSeats: 40, status: "PUBLISHED" });
   */
  async update(
    actor: AuthenticatedActor | null,
    id: string,
    input: LiveClassUpdateInput,
  ): Promise<Result<LiveClassRecord, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const { startsAt, endsAt, ...rest } = input;
    const repoInput: LiveClassUpdateRepoInput = {
      ...rest,
      ...(startsAt !== undefined ? { startsAt: new Date(startsAt) } : {}),
      ...(endsAt !== undefined ? { endsAt: new Date(endsAt) } : {}),
      now,
    };
    return this.deps.repo.updateLiveClass(id, repoInput, auth.data.user.id);
  }

  /**
   * Vincula (`productId`) ou desvincula (`null`) o produto avulso da Aula Ao Vivo.
   * Só aceita produto com `products.sellable_type = 'LIVE_CLASS'` coerente com esta aula
   * (`sellable_id` nulo ou igual ao id da aula, e não usado por outra aula ativa).
   *
   * @param actor Ator autenticado (`booking:manage_schedule`).
   * @param id Id da Aula Ao Vivo.
   * @param productId Id do produto `LIVE_CLASS` ou `null` para desvincular.
   * @returns Aula atualizada; `422 teaching.errors.liveClassProductInvalid` se o produto não for elegível.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.setProduct(admin, liveClassId, productId);
   */
  async setProduct(
    actor: AuthenticatedActor | null,
    id: string,
    productId: string | null,
  ): Promise<Result<LiveClassRecord, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;
    return this.deps.repo.setLiveClassProduct(
      id,
      productId,
      this.deps.clock.now(),
      auth.data.user.id,
    );
  }

  /**
   * Soft delete de uma Aula Ao Vivo.
   *
   * @param actor Ator autenticado (`booking:manage_schedule`).
   * @param id Id da Aula Ao Vivo.
   * @returns `ok(undefined)` ou `404 NOT_FOUND`.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.remove(admin, liveClassId);
   */
  async remove(actor: AuthenticatedActor | null, id: string): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;
    const deleted = await this.deps.repo.deleteLiveClass(
      id,
      this.deps.clock.now(),
      auth.data.user.id,
    );
    if (!deleted) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    return ok(undefined);
  }

  /**
   * Vincula a Aula Ao Vivo a um Curso existente (`live_class_links`, idempotente).
   *
   * @param actor Ator autenticado (`booking:manage_schedule`).
   * @param id Id da Aula Ao Vivo.
   * @param courseId Id do curso (`courses.id`).
   * @returns Aula atualizada; `404` se a aula ou o curso não existirem.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.linkCourse(admin, liveClassId, courseId);
   */
  async linkCourse(
    actor: AuthenticatedActor | null,
    id: string,
    courseId: string,
  ): Promise<Result<LiveClassRecord, AppError>> {
    return this.link(actor, id, "COURSE", courseId);
  }

  /**
   * Vincula a Aula Ao Vivo a uma Formação existente (`live_class_links`, idempotente).
   *
   * @param actor Ator autenticado (`booking:manage_schedule`).
   * @param id Id da Aula Ao Vivo.
   * @param formationId Id da Formação (`formations.id`).
   * @returns Aula atualizada; `404` se a aula ou a formação não existirem.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.linkFormation(admin, liveClassId, formationId);
   */
  async linkFormation(
    actor: AuthenticatedActor | null,
    id: string,
    formationId: string,
  ): Promise<Result<LiveClassRecord, AppError>> {
    return this.link(actor, id, "FORMATION", formationId);
  }

  /**
   * Remove o vínculo da Aula Ao Vivo com um Curso/Formação (`404` se o vínculo não existir).
   *
   * @param actor Ator autenticado (`booking:manage_schedule`).
   * @param id Id da Aula Ao Vivo.
   * @param linkType Tipo do vínculo (`COURSE` ou `FORMATION`).
   * @param linkId Id da entidade vinculada.
   * @returns Aula atualizada; `404` se a aula ou o vínculo não existirem.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await service.unlink(admin, liveClassId, "COURSE", courseId);
   */
  async unlink(
    actor: AuthenticatedActor | null,
    id: string,
    linkType: LiveClassLinkType,
    linkId: string,
  ): Promise<Result<LiveClassRecord, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;
    return this.deps.repo.unlinkLiveClass(
      id,
      linkType,
      linkId,
      this.deps.clock.now(),
      auth.data.user.id,
    );
  }

  private async link(
    actor: AuthenticatedActor | null,
    id: string,
    linkType: LiveClassLinkType,
    linkId: string,
  ): Promise<Result<LiveClassRecord, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;
    return this.deps.repo.linkLiveClass(
      id,
      linkType,
      linkId,
      this.deps.clock.now(),
      auth.data.user.id,
    );
  }
}
