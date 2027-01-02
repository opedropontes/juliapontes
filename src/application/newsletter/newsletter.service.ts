import type {
  NewsletterExportQueryInput,
  NewsletterListQueryInput,
  NewsletterSubscribeInput,
} from "@/application/contracts/newsletter.contracts";
import { toCsv, type ReportCsvColumn } from "@/domain/admin/report-csv";
import { normalizeEmail } from "@/domain/identity/password-policy";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor, SupportedLocale } from "@/domain/identity/types";
import {
  createNewsletterToken,
  NEWSLETTER_CONFIRM_TOKEN_TTL_MS,
  NEWSLETTER_UNSUBSCRIBE_TOKEN_TTL_MS,
  verifyNewsletterToken,
} from "@/domain/newsletter/token";
import type {
  NewsletterAdminListResult,
  NewsletterStatus,
  NewsletterSubscriberRecord,
} from "@/domain/newsletter/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type {
  NewsletterAuditEntry,
  NewsletterAuditPort,
  NewsletterEmailPort,
  NewsletterRepositoryPort,
} from "@/domain/ports/newsletter.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7, isValidUuid } from "@/domain/shared/uuid";

/** Dependências do `NewsletterService` (repositório, relógio, provedor de e-mail, segredo e URL pública). */
export interface NewsletterServiceDeps {
  readonly repo: NewsletterRepositoryPort;
  readonly clock: ClockPort;
  readonly emailProvider: NewsletterEmailPort;
  /** Segredo HMAC dos tokens (derivado de `SESSION_SECRET` no container). */
  readonly tokenSecret: string;
  /** URL pública canônica (`APP_URL`) para montar o link de confirmação do e-mail. */
  readonly appUrl: string;
  /** Porta de auditoria das ações administrativas (opcional em testes; sempre ligada no container). */
  readonly audit?: NewsletterAuditPort;
}

/** Resultado da inscrição: status atual e se um e-mail de confirmação foi disparado. */
export interface NewsletterSubscribeOutcome {
  readonly status: NewsletterStatus;
  readonly confirmationSent: boolean;
}

/** Resultado da confirmação: status `CONFIRMED` + token de descadastro (link pós-confirmação). */
export interface NewsletterConfirmOutcome {
  readonly status: "CONFIRMED";
  readonly unsubscribeToken: string;
}

/** Resultado do descadastro. */
export interface NewsletterUnsubscribeOutcome {
  readonly status: "UNSUBSCRIBED";
}

/** CSV pronto para `Content-Disposition`, no mesmo formato do export de relatórios. */
export interface NewsletterCsvExport {
  readonly filename: string;
  readonly contentType: "text/csv; charset=utf-8";
  readonly csv: string;
}

const INVALID_TOKEN_MESSAGE_KEY = "newsletter.errors.invalidToken";
const UNSUBSCRIBED_MESSAGE_KEY = "newsletter.errors.unsubscribed";

/** Colunas estáveis (snake_case) do CSV de inscritos — RFC 4180 + proteção anti-fórmula (`toCsv`). */
const NEWSLETTER_CSV_COLUMNS: readonly ReportCsvColumn<NewsletterSubscriberRecord>[] = Object.freeze([
  { header: "email", value: (row) => row.email },
  { header: "locale", value: (row) => row.locale },
  { header: "status", value: (row) => row.status },
  { header: "source", value: (row) => row.source },
  { header: "consent_at", value: (row) => row.consentAt },
  { header: "confirmed_at", value: (row) => row.confirmedAt },
  { header: "unsubscribed_at", value: (row) => row.unsubscribedAt },
]);

/**
 * Data UTC compacta (`AAAAMMDD`) para o nome do arquivo CSV.
 *
 * @param now Instante do relógio injetado.
 * @returns Data em `AAAAMMDD` (UTC).
 * @throws Nunca lança.
 * @example
 * compactDateUtc(new Date("2026-12-29T23:59:00.000Z")); // => "20261229"
 */
function compactDateUtc(now: Date): string {
  return now.toISOString().slice(0, 10).replaceAll("-", "");
}

/**
 * Casos de uso da Newsletter do site (Estúdio IA v2, Fase 5 — `juliapontes#113`):
 * double opt-in público (`subscribe` → `PENDING` + e-mail com token HMAC; `confirm` →
 * `CONFIRMED`; `unsubscribe` → `UNSUBSCRIBED`) e administração (`listAdmin` paginada com
 * busca/filtro + contadores, `exportCsv` RFC 4180 anti-fórmula) sob `content:manage_newsletter`.
 *
 * Máquina de estados: `PENDING → CONFIRMED → UNSUBSCRIBED`; nova inscrição de `UNSUBSCRIBED`
 * volta a `PENDING` (novo consentimento); `CONFIRMED` nunca é rebaixado por um POST anônimo;
 * `UNSUBSCRIBED` não é reativado por link de confirmação antigo (revogação soberana).
 */
export class NewsletterService {
  constructor(private readonly deps: NewsletterServiceDeps) {}

  /**
   * Inscreve um e-mail (normalizado) na newsletter: grava/renova `PENDING` e envia o e-mail de
   * confirmação com token HMAC (24h). Inscrito já `CONFIRMED` responde com sucesso sem
   * rebaixar o status e sem reenviar e-mail (antiabuso).
   *
   * @param input E-mail, locale e origem opcional (`source`).
   * @returns `{ status, confirmationSent }`.
   * @throws Nunca lança — falhas do provedor de e-mail retornam `err` (ex.: `502`).
   * @example
   * const res = await newsletterService.subscribe({ email: "leitora@exemplo.com", locale: "pt", source: "footer" });
   * if (res.ok) logger.info("newsletter.subscribed", { status: res.data.status });
   */
  async subscribe(
    input: NewsletterSubscribeInput,
  ): Promise<Result<NewsletterSubscribeOutcome, AppError>> {
    const now = this.deps.clock.now();
    const email = normalizeEmail(input.email);
    const locale: SupportedLocale = input.locale === "it" ? "it" : "pt";
    const upserted = await this.deps.repo.upsertPending({
      id: generateUuidV7(now.getTime()),
      email,
      locale,
      source: input.source?.trim() || null,
      now,
    });

    if (!upserted.needsConfirmation) {
      return ok(Object.freeze({ status: upserted.record.status, confirmationSent: false }));
    }

    const token = createNewsletterToken(this.deps.tokenSecret, {
      email,
      purpose: "confirm",
      expiresAt: new Date(now.getTime() + NEWSLETTER_CONFIRM_TOKEN_TTL_MS),
    });
    const baseUrl = this.deps.appUrl.replace(/\/+$/u, "");
    const confirmUrl = `${baseUrl}/${locale}/newsletter/confirmar?token=${encodeURIComponent(token)}`;

    const sent = await this.deps.emailProvider.sendNewsletterConfirmationEmail({
      toEmail: email,
      locale,
      confirmUrl,
    });
    if (!sent.ok) return sent;

    return ok(Object.freeze({ status: "PENDING" as const, confirmationSent: true }));
  }

  /**
   * Confirma a inscrição a partir do token do e-mail (double opt-in): `PENDING → CONFIRMED`
   * com `confirmed_at` e devolve um token de descadastro (365 dias). Idempotente para
   * `CONFIRMED`; recusa token expirado/adulterado e inscrito `UNSUBSCRIBED`.
   *
   * @param token Token assinado da finalidade `confirm`.
   * @returns `{ status: "CONFIRMED", unsubscribeToken }`.
   * @throws Nunca lança — token inválido → `400 VALIDATION_ERROR` (`newsletter.errors.invalidToken`);
   *   inscrito descadastrado → `400 VALIDATION_ERROR` (`newsletter.errors.unsubscribed`).
   * @example
   * const res = await newsletterService.confirm(tokenFromEmail);
   * if (res.ok) logger.info("newsletter.confirmed");
   */
  async confirm(token: string): Promise<Result<NewsletterConfirmOutcome, AppError>> {
    const now = this.deps.clock.now();
    const verified = verifyNewsletterToken(this.deps.tokenSecret, token, { purpose: "confirm", now });
    if (!verified.ok) {
      return err(createAppError("VALIDATION_ERROR", 400, INVALID_TOKEN_MESSAGE_KEY));
    }

    const existing = await this.deps.repo.findByEmail(verified.email);
    if (!existing) {
      return err(createAppError("VALIDATION_ERROR", 400, INVALID_TOKEN_MESSAGE_KEY));
    }
    if (existing.status === "UNSUBSCRIBED") {
      return err(createAppError("VALIDATION_ERROR", 400, UNSUBSCRIBED_MESSAGE_KEY));
    }

    if (existing.status === "PENDING") {
      const confirmed = await this.deps.repo.markConfirmed(existing.email, now);
      if (!confirmed) {
        // Corrida: o status mudou entre a leitura e o CAS — decide pelo estado atual.
        const recheck = await this.deps.repo.findByEmail(existing.email);
        if (!recheck) {
          return err(createAppError("VALIDATION_ERROR", 400, INVALID_TOKEN_MESSAGE_KEY));
        }
        if (recheck.status === "UNSUBSCRIBED") {
          return err(createAppError("VALIDATION_ERROR", 400, UNSUBSCRIBED_MESSAGE_KEY));
        }
      }
    }

    const unsubscribeToken = createNewsletterToken(this.deps.tokenSecret, {
      email: existing.email,
      purpose: "unsubscribe",
      expiresAt: new Date(now.getTime() + NEWSLETTER_UNSUBSCRIBE_TOKEN_TTL_MS),
    });
    return ok(Object.freeze({ status: "CONFIRMED" as const, unsubscribeToken }));
  }

  /**
   * Descadastra o inscrito a partir do token assinado (finalidade `unsubscribe`):
   * `CONFIRMED|PENDING → UNSUBSCRIBED` com `unsubscribed_at`. Idempotente.
   *
   * @param token Token assinado da finalidade `unsubscribe`.
   * @returns `{ status: "UNSUBSCRIBED" }`.
   * @throws Nunca lança — token inválido/expirado → `400 VALIDATION_ERROR` (`newsletter.errors.invalidToken`).
   * @example
   * await newsletterService.unsubscribe(unsubscribeToken);
   */
  async unsubscribe(token: string): Promise<Result<NewsletterUnsubscribeOutcome, AppError>> {
    const now = this.deps.clock.now();
    const verified = verifyNewsletterToken(this.deps.tokenSecret, token, {
      purpose: "unsubscribe",
      now,
    });
    if (!verified.ok) {
      return err(createAppError("VALIDATION_ERROR", 400, INVALID_TOKEN_MESSAGE_KEY));
    }

    const existing = await this.deps.repo.findByEmail(verified.email);
    if (!existing) {
      return err(createAppError("VALIDATION_ERROR", 400, INVALID_TOKEN_MESSAGE_KEY));
    }
    if (existing.status !== "UNSUBSCRIBED") {
      const updated = await this.deps.repo.markUnsubscribed(existing.email, now);
      if (!updated) {
        const recheck = await this.deps.repo.findByEmail(existing.email);
        if (!recheck) {
          return err(createAppError("VALIDATION_ERROR", 400, INVALID_TOKEN_MESSAGE_KEY));
        }
      }
    }
    return ok(Object.freeze({ status: "UNSUBSCRIBED" as const }));
  }

  /**
   * Descadastra um inscrito por id (ação administrativa em lote): `PENDING|CONFIRMED →
   * UNSUBSCRIBED` com `unsubscribed_at`, idempotente quando já está descadastrado. Exige
   * `content:manage_newsletter` (ADMIN com 2FA) e audita `NEWSLETTER_SUBSCRIBER_UNSUBSCRIBED`.
   *
   * @param actor Ator autenticado; exige `content:manage_newsletter`.
   * @param subscriberId Id do inscrito (UUID); id inválido/inexistente retorna 404 `NOT_FOUND`.
   * @param _reqCtx Contexto da requisição (reservado para auditoria; esta camada não tem o hash de IP).
   * @returns `ok(undefined)` quando o inscrito ficou `UNSUBSCRIBED`.
   * @throws Nunca lança — RBAC/2FA/inexistente retornam `err`.
   * @example
   * const res = await newsletterService.unsubscribeAdmin(admin2fa, subscriberId);
   */
  async unsubscribeAdmin(
    actor: AuthenticatedActor | null,
    subscriberId: string,
    _reqCtx?: unknown,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_newsletter");
    if (!auth.ok) return auth;
    if (!isValidUuid(subscriberId)) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    const updated = await this.deps.repo.markUnsubscribedById(subscriberId, this.deps.clock.now());
    if (!updated) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "NEWSLETTER_SUBSCRIBER_UNSUBSCRIBED", subscriberId);
    return ok(undefined);
  }

  /**
   * Remove definitivamente um inscrito (ação administrativa em lote) — a Newsletter não tem
   * Lixeira. Exige `content:manage_newsletter` (ADMIN com 2FA) e audita
   * `NEWSLETTER_SUBSCRIBER_DELETED`.
   *
   * @param actor Ator autenticado; exige `content:manage_newsletter`.
   * @param subscriberId Id do inscrito (UUID); id inválido/inexistente retorna 404 `NOT_FOUND`.
   * @param _reqCtx Contexto da requisição (reservado para auditoria; esta camada não tem o hash de IP).
   * @returns `ok(undefined)` quando o registro foi removido.
   * @throws Nunca lança — RBAC/2FA/inexistente retornam `err`.
   * @example
   * const res = await newsletterService.deleteAdmin(admin2fa, subscriberId);
   */
  async deleteAdmin(
    actor: AuthenticatedActor | null,
    subscriberId: string,
    _reqCtx?: unknown,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_newsletter");
    if (!auth.ok) return auth;
    if (!isValidUuid(subscriberId)) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    const deleted = await this.deps.repo.deleteById(subscriberId);
    if (!deleted) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "NEWSLETTER_SUBSCRIBER_DELETED", subscriberId);
    return ok(undefined);
  }

  /**
   * Grava a auditoria de uma ação administrativa da Newsletter (sem PII; `ipHash` fica nulo
   * porque o serviço não recebe o cipher da sessão).
   *
   * @param actor Ator autenticado responsável pela ação.
   * @param action Nome canônico da ação (`NEWSLETTER_SUBSCRIBER_*`).
   * @param subscriberId Id do inscrito afetado.
   * @returns Promessa resolvida após o append (ou imediatamente sem porta de auditoria).
   * @throws Propaga erro do repositório de auditoria.
   * @example
   * await this.logAudit(actor, "NEWSLETTER_SUBSCRIBER_DELETED", subscriberId);
   */
  private async logAudit(
    actor: AuthenticatedActor,
    action: string,
    subscriberId: string,
  ): Promise<void> {
    if (!this.deps.audit) return;
    const entry: NewsletterAuditEntry = {
      id: generateUuidV7(this.deps.clock.now().getTime()),
      actorUserId: actor.user.id,
      action,
      resourceType: "newsletter_subscriber",
      resourceId: subscriberId,
      metadataSafe: {},
      ipHash: null,
    };
    await this.deps.audit.appendAuditLog(entry);
  }

  /**
   * Listagem administrativa paginada dos inscritos (busca por e-mail + filtro de status) com
   * os contadores globais por status para os cards do painel.
   *
   * @param actor Ator autenticado; exige `content:manage_newsletter` (ADMIN + 2FA).
   * @param query Paginação, busca e status (já validados pelo contrato).
   * @returns Página de inscritos + contadores globais.
   * @throws Nunca lança — RBAC/2FA retornam `err`.
   * @example
   * const res = await newsletterService.listAdmin(admin2fa, { page: 1, pageSize: 20, search: "maria" });
   */
  async listAdmin(
    actor: AuthenticatedActor | null,
    query: NewsletterListQueryInput,
  ): Promise<Result<NewsletterAdminListResult, AppError>> {
    const auth = assertPermission(actor, "content:manage_newsletter");
    if (!auth.ok) return auth;

    const [page, counts] = await Promise.all([
      this.deps.repo.list({
        search: query.search,
        status: query.status,
        page: query.page,
        pageSize: query.pageSize,
      }),
      this.deps.repo.countByStatus(),
    ]);
    return ok(Object.freeze({ ...page, counts }));
  }

  /**
   * Exporta os inscritos filtrados como CSV (`text/csv; charset=utf-8`): escaping RFC 4180
   * (vírgula, CRLF, aspas duplicadas) e proteção anti-fórmula do `toCsv` dos relatórios
   * (texto iniciado por `=`, `+`, `-`, `@`, tab ou CR recebe prefixo `'`).
   *
   * @param actor Ator autenticado; exige `content:manage_newsletter` (ADMIN + 2FA).
   * @param query Filtros opcionais (busca/status) aplicados antes do export.
   * @returns Conteúdo CSV, `contentType` e `filename` (`newsletter-inscritos-AAAAMMDD.csv`).
   * @throws Nunca lança — RBAC/2FA retornam `err`.
   * @example
   * const res = await newsletterService.exportCsv(admin2fa, { status: "CONFIRMED" });
   * if (res.ok) logger.info("newsletter.export", { rows: res.data.csv.split("\r\n").length - 2 });
   */
  async exportCsv(
    actor: AuthenticatedActor | null,
    query: NewsletterExportQueryInput,
  ): Promise<Result<NewsletterCsvExport, AppError>> {
    const auth = assertPermission(actor, "content:manage_newsletter");
    if (!auth.ok) return auth;

    const rows = await this.deps.repo.listAll({ search: query.search, status: query.status });
    const now = this.deps.clock.now();
    return ok(
      Object.freeze({
        filename: `newsletter-inscritos-${compactDateUtc(now)}.csv`,
        contentType: "text/csv; charset=utf-8" as const,
        csv: toCsv(NEWSLETTER_CSV_COLUMNS, rows),
      }),
    );
  }
}
