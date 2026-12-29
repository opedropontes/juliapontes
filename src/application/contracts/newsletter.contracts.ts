import { z } from "zod";

/**
 * Contratos Schema-First da Newsletter do site (Estúdio IA v2, Fase 5 — `juliapontes#113`):
 * inscrição pública, confirmação/descadastro com token assinado, listagem administrativa
 * paginada e export CSV.
 */

const newsletterEmailSchema = z.string().trim().min(5).max(254).email();
const newsletterTokenStringSchema = z.string().trim().min(16).max(4096);

/**
 * Status de inscrição aceito em filtros da query string (`newsletter_status`).
 */
export const newsletterStatusSchema = z.enum(["PENDING", "CONFIRMED", "UNSUBSCRIBED"]);

/**
 * Contrato da inscrição pública (`POST /api/newsletter/subscribe`). O e-mail é normalizado
 * (lowercase) pelo serviço; `locale` padrão `pt`; `source` identifica a origem do formulário
 * (rodapé, página `/newsletter`).
 *
 * @example
 * newsletterSubscribeSchema.parse({ email: "leitora@exemplo.com", locale: "pt", source: "footer" });
 * // => { email: "leitora@exemplo.com", locale: "pt", source: "footer" }
 */
export const newsletterSubscribeSchema = z
  .object({
    email: newsletterEmailSchema,
    locale: z.enum(["pt", "it"]).default("pt"),
    source: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

/** Entrada validada da inscrição pública. */
export type NewsletterSubscribeInput = z.infer<typeof newsletterSubscribeSchema>;

/**
 * Contrato do corpo de `POST /api/newsletter/unsubscribe` (`{ token }`).
 *
 * @example
 * newsletterTokenSchema.parse({ token: "<token-assinado-base64url>" });
 */
export const newsletterTokenSchema = z.object({ token: newsletterTokenStringSchema }).strict();

/** Entrada validada do descadastro. */
export type NewsletterTokenInput = z.infer<typeof newsletterTokenSchema>;

/**
 * Query string de `GET /api/newsletter/confirm?token=…`.
 *
 * @example
 * newsletterConfirmQuerySchema.parse({ token: "<token-assinado>" });
 */
export const newsletterConfirmQuerySchema = z.object({ token: newsletterTokenStringSchema }).strict();

/** Query validada da confirmação. */
export type NewsletterConfirmQueryInput = z.infer<typeof newsletterConfirmQuerySchema>;

/**
 * Query string da listagem administrativa (`GET /api/admin/newsletter`): paginação
 * (`page` ≥ 1, `pageSize` 1..100 padrão 20), busca `search` (≤ 120) e filtro `status`.
 *
 * @example
 * newsletterListQuerySchema.parse({ page: "2", pageSize: "20", status: "CONFIRMED" });
 * // => { page: 2, pageSize: 20, status: "CONFIRMED" }
 */
export const newsletterListQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    status: newsletterStatusSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

/** Query validada da listagem administrativa. */
export type NewsletterListQueryInput = z.infer<typeof newsletterListQuerySchema>;

/**
 * Query string do export CSV (`GET /api/admin/newsletter/export`): mesmos filtros da lista,
 * sem paginação (exporta todo o resultado filtrado).
 *
 * @example
 * newsletterExportQuerySchema.parse({ status: "CONFIRMED", search: "maria" });
 */
export const newsletterExportQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    status: newsletterStatusSchema.optional(),
  })
  .strict();

/** Query validada do export CSV. */
export type NewsletterExportQueryInput = z.infer<typeof newsletterExportQuerySchema>;

/** Leitura mínima de query string (`URLSearchParams` ou stub de teste). */
export interface NewsletterSearchParamsReader {
  get(name: string): string | null;
}

/**
 * Extrai e valida a query da listagem administrativa a partir de `URLSearchParams`.
 *
 * @param sp Leitor de query string (`request.nextUrl.searchParams`).
 * @returns `safeParse` do `newsletterListQuerySchema` com os parâmetros presentes.
 * @throws Nunca lança.
 * @example
 * parseNewsletterListQueryFromSearchParams(new URLSearchParams("page=2&status=PENDING"));
 */
export function parseNewsletterListQueryFromSearchParams(sp: NewsletterSearchParamsReader) {
  return newsletterListQuerySchema.safeParse({
    search: sp.get("search") ?? undefined,
    status: sp.get("status") ?? undefined,
    page: sp.get("page") ?? undefined,
    pageSize: sp.get("pageSize") ?? undefined,
  });
}

/**
 * Extrai e valida a query do export CSV a partir de `URLSearchParams`.
 *
 * @param sp Leitor de query string (`request.nextUrl.searchParams`).
 * @returns `safeParse` do `newsletterExportQuerySchema`.
 * @throws Nunca lança.
 * @example
 * parseNewsletterExportQueryFromSearchParams(new URLSearchParams("status=CONFIRMED"));
 */
export function parseNewsletterExportQueryFromSearchParams(sp: NewsletterSearchParamsReader) {
  return newsletterExportQuerySchema.safeParse({
    search: sp.get("search") ?? undefined,
    status: sp.get("status") ?? undefined,
  });
}

/**
 * Extrai e valida o `token` de `GET /api/newsletter/confirm` (ausência vira string vazia e
 * falha na validação → `400 VALIDATION_ERROR` na rota).
 *
 * @param sp Leitor de query string (`request.nextUrl.searchParams`).
 * @returns `safeParse` do `newsletterConfirmQuerySchema`.
 * @throws Nunca lança.
 * @example
 * parseNewsletterConfirmQueryFromSearchParams(new URLSearchParams("token=abc"));
 */
export function parseNewsletterConfirmQueryFromSearchParams(sp: NewsletterSearchParamsReader) {
  return newsletterConfirmQuerySchema.safeParse({ token: sp.get("token") ?? "" });
}
