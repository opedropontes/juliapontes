import type { AdminPagedResult, AdminPaginationQuery } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type {
  NewsletterAdminFilters,
  NewsletterStatusCounts,
  NewsletterSubscriberRecord,
} from "@/domain/newsletter/types";
import type { AppError, Result } from "@/domain/shared/result";

/** Entrada do repositório para inserir/atualizar um inscrito como `PENDING` (consentimento renovado). */
export interface NewsletterUpsertPendingInput {
  readonly id: string;
  readonly email: string;
  readonly locale: SupportedLocale;
  readonly source: string | null;
  readonly now: Date;
}

/**
 * Resultado do upsert de inscrição: o registro atual e se o inscrito precisa receber o e-mail
 * de confirmação (`false` quando já está `CONFIRMED` — nunca rebaixado por um POST anônimo).
 */
export interface NewsletterUpsertPendingResult {
  readonly record: NewsletterSubscriberRecord;
  readonly needsConfirmation: boolean;
}

/** Query combinada da listagem administrativa (paginação + busca + filtro de status). */
export interface NewsletterListQuery extends AdminPaginationQuery, NewsletterAdminFilters {}

/**
 * Porta de persistência da newsletter (`newsletter_subscribers`).
 * As transições de status são CAS no banco (`WHERE status = …`) para fechar corridas.
 */
export interface NewsletterRepositoryPort {
  /** Busca pelo e-mail normalizado (índice funcional `lower(email)`). */
  findByEmail(email: string): Promise<NewsletterSubscriberRecord | null>;
  /**
   * Insere `PENDING` se o e-mail não existe; se existe `PENDING`/`UNSUBSCRIBED`, renova
   * `consent_at` (e locale/source) mantendo `PENDING`; se já `CONFIRMED`, não altera nada.
   */
  upsertPending(input: NewsletterUpsertPendingInput): Promise<NewsletterUpsertPendingResult>;
  /** CAS `PENDING → CONFIRMED` (grava `confirmed_at`); `null` quando o status não era mais `PENDING`. */
  markConfirmed(email: string, now: Date): Promise<NewsletterSubscriberRecord | null>;
  /** CAS `≠ UNSUBSCRIBED → UNSUBSCRIBED` (grava `unsubscribed_at`); `null` quando já estava descadastrado. */
  markUnsubscribed(email: string, now: Date): Promise<NewsletterSubscriberRecord | null>;
  /**
   * CAS por id `≠ UNSUBSCRIBED → UNSUBSCRIBED` (grava `unsubscribed_at`; preserva o valor
   * quando já estava descadastrado); `null` quando o id não existe.
   */
  markUnsubscribedById(id: string, now: Date): Promise<NewsletterSubscriberRecord | null>;
  /** Remove definitivamente o inscrito (a Newsletter não tem Lixeira); `false` quando o id não existe. */
  deleteById(id: string): Promise<boolean>;
  list(query: NewsletterListQuery): Promise<AdminPagedResult<NewsletterSubscriberRecord>>;
  countByStatus(): Promise<NewsletterStatusCounts>;
  listAll(filters: NewsletterAdminFilters): Promise<readonly NewsletterSubscriberRecord[]>;
}

/**
 * Entrada append-only do registro de auditoria (subconjunto estrutural de `AdminRepositoryPort`).
 */
export interface NewsletterAuditEntry {
  readonly id: string;
  readonly actorUserId: string;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string | null;
  readonly metadataSafe: Readonly<Record<string, unknown>>;
  readonly ipHash: string | null;
}

/** Porta de auditoria usada pelas ações administrativas da Newsletter. */
export interface NewsletterAuditPort {
  appendAuditLog(entry: NewsletterAuditEntry): Promise<void>;
}

/**
 * Porta de envio do e-mail transacional de confirmação da newsletter (double opt-in).
 * Implementada pelo `ResendEmailAdapter` (em dev local sem chave, o link vai para o log).
 */
export interface NewsletterEmailPort {
  sendNewsletterConfirmationEmail(input: {
    readonly toEmail: string;
    readonly locale: SupportedLocale;
    readonly confirmUrl: string;
  }): Promise<Result<void, AppError>>;
}
