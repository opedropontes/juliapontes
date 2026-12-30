import type { AppError, Result } from "@/domain/shared/result";
import type {
  LiveClassLinkType,
  LiveClassMeetingProvider,
  LiveClassRecord,
  TeachingContentStatus,
} from "@/domain/teaching/types";

/** Entrada do repositório para criar uma Aula Ao Vivo (`live_classes`). */
export interface LiveClassCreateRepoInput {
  readonly id: string;
  readonly titlePt: string;
  readonly titleIt: string;
  readonly descriptionPt: string;
  readonly descriptionIt: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly meetingProvider: LiveClassMeetingProvider;
  readonly meetingUrl: string | null;
  readonly maxSeats: number;
  readonly status: TeachingContentStatus;
  /** Produto avulso (`products.sellable_type = 'LIVE_CLASS'`), validado na transação. */
  readonly productId: string | null;
  readonly now: Date;
}

/** Entrada do repositório para atualizar parcialmente uma Aula Ao Vivo (ausentes = mantém). */
export interface LiveClassUpdateRepoInput {
  readonly titlePt?: string;
  readonly titleIt?: string;
  readonly descriptionPt?: string;
  readonly descriptionIt?: string;
  readonly startsAt?: Date;
  readonly endsAt?: Date;
  readonly meetingProvider?: LiveClassMeetingProvider;
  readonly meetingUrl?: string | null;
  readonly maxSeats?: number;
  readonly status?: TeachingContentStatus;
  readonly now: Date;
}

/**
 * Porta hexagonal de persistência das Aulas Ao Vivo (Estúdio IA v2, M5 — `juliapontes#119`):
 * CRUD de `live_classes` + vínculos N-N polimórficos `live_class_links` (Curso/Formação) +
 * produto avulso (`product_id`).
 *
 * As validações que dependem de outras tabelas (curso/formação existem, produto é
 * `LIVE_CLASS` e coerente com a aula, capacidade `enrolled_count <= max_seats`) acontecem
 * DENTRO da transação que escreve (defesa em profundidade contra corrida).
 */
export interface LiveClassesRepositoryPort {
  /** Lista as Aulas Ao Vivo não excluídas, ordenadas por `starts_at` (com vínculos e títulos). */
  listLiveClasses(): Promise<readonly LiveClassRecord[]>;
  /**
   * Lista as Aulas Ao Vivo não excluídas com `starts_at` no intervalo `[fromUtc, toUtc]`
   * (inclusivo), ordenadas por `starts_at` — usada pela Agenda do Estúdio (`juliapontes#124`).
   */
  listLiveClassesInRange(fromUtc: Date, toUtc: Date): Promise<readonly LiveClassRecord[]>;
  /** Busca uma Aula Ao Vivo por id (inclusive soft-deleted, para o service decidir 404). */
  findLiveClassById(id: string): Promise<LiveClassRecord | null>;
  /** Cria a Aula Ao Vivo (valida janela, produto e insere na mesma transação). */
  createLiveClass(
    input: LiveClassCreateRepoInput,
    actorUserId: string,
  ): Promise<Result<LiveClassRecord, AppError>>;
  /** Atualiza campos parciais (revalida janela e capacidade `max_seats` na transação). */
  updateLiveClass(
    id: string,
    input: LiveClassUpdateRepoInput,
    actorUserId: string,
  ): Promise<Result<LiveClassRecord, AppError>>;
  /** Soft delete (`deleted_at`). `false` quando não existe ou já está excluída. */
  deleteLiveClass(id: string, now: Date, actorUserId: string): Promise<boolean>;
  /** Vincula (`productId`) ou desvincula (`null`) o produto avulso, validando `LIVE_CLASS`. */
  setLiveClassProduct(
    id: string,
    productId: string | null,
    now: Date,
    actorUserId: string,
  ): Promise<Result<LiveClassRecord, AppError>>;
  /** Vincula a Aula Ao Vivo a um Curso (`COURSE`) ou Formação (`FORMATION`); idempotente. */
  linkLiveClass(
    id: string,
    linkType: LiveClassLinkType,
    linkId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<LiveClassRecord, AppError>>;
  /** Remove o vínculo (`404` quando a aula ou o vínculo não existem). */
  unlinkLiveClass(
    id: string,
    linkType: LiveClassLinkType,
    linkId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<LiveClassRecord, AppError>>;
}
