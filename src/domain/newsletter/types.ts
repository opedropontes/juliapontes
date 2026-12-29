import type { SupportedLocale } from "@/domain/identity/types";

/**
 * Status de inscrição na newsletter do site (`newsletter_status`):
 * `PENDING` (aguardando confirmação do double opt-in), `CONFIRMED` (ativo) e
 * `UNSUBSCRIBED` (descadastrado — só volta a receber com nova inscrição pelo formulário).
 */
export type NewsletterStatus = "PENDING" | "CONFIRMED" | "UNSUBSCRIBED";

/**
 * Inscrito na newsletter como exposto pela aplicação (datas em ISO 8601 UTC).
 */
export interface NewsletterSubscriberRecord {
  readonly id: string;
  readonly email: string;
  readonly locale: SupportedLocale;
  readonly status: NewsletterStatus;
  readonly consentAt: string;
  readonly confirmedAt: string | null;
  readonly unsubscribedAt: string | null;
  readonly source: string | null;
}

/**
 * Contadores globais por status da base de inscritos (cards do painel `/admin/site/newsletter`).
 */
export interface NewsletterStatusCounts {
  readonly total: number;
  readonly pending: number;
  readonly confirmed: number;
  readonly unsubscribed: number;
}

/**
 * Resultado administrativo da listagem: página de inscritos + contadores globais por status.
 */
export interface NewsletterAdminListResult {
  readonly items: readonly NewsletterSubscriberRecord[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly counts: NewsletterStatusCounts;
}

/**
 * Filtros administrativos de busca textual e status (compartilhados entre lista e export CSV).
 */
export interface NewsletterAdminFilters {
  readonly search?: string;
  readonly status?: NewsletterStatus;
}
