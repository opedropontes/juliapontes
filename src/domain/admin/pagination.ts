import type { AdminPaginationQuery } from "@/domain/admin/types";

/** Tamanho de página padrão das listagens administrativas. */
export const ADMIN_DEFAULT_PAGE_SIZE = 10;

/** Teto de itens por página aceito nas listagens administrativas. */
export const ADMIN_MAX_PAGE_SIZE = 100;

/** Tamanho máximo do termo de busca normalizado (protege ILIKE contra padrões gigantes). */
export const ADMIN_MAX_SEARCH_LENGTH = 120;

export interface NormalizedAdminPagination {
  readonly page: number;
  readonly pageSize: number;
  readonly offset: number;
}

/**
 * Normaliza `page`/`pageSize` para valores inteiros seguros (página ≥ 1, tamanho entre 1 e 100).
 *
 * @param query Parâmetros brutos de paginação (opcionais).
 * @returns Página, tamanho e `offset` calculado.
 * @throws Nunca lança — entradas inválidas caem nos defaults seguros.
 * @example
 * normalizeAdminPagination({ page: 2, pageSize: 20 }); // => { page: 2, pageSize: 20, offset: 20 }
 */
export function normalizeAdminPagination(query?: AdminPaginationQuery): NormalizedAdminPagination {
  const rawPage = typeof query?.page === "number" && Number.isFinite(query.page) ? Math.trunc(query.page) : 1;
  const rawSize =
    typeof query?.pageSize === "number" && Number.isFinite(query.pageSize)
      ? Math.trunc(query.pageSize)
      : ADMIN_DEFAULT_PAGE_SIZE;
  const page = rawPage >= 1 ? rawPage : 1;
  const pageSize = rawSize >= 1 ? Math.min(rawSize, ADMIN_MAX_PAGE_SIZE) : ADMIN_DEFAULT_PAGE_SIZE;
  return Object.freeze({ page, pageSize, offset: (page - 1) * pageSize });
}

/**
 * Normaliza o termo de busca textual (`trim`, vazio → `null`, limite de 120 caracteres).
 *
 * @param raw Termo bruto vindo da query string ou UI.
 * @returns Termo aparado ou `null` quando vazio.
 * @throws Nunca lança.
 * @example
 * normalizeSearchTerm("  Zuleica  "); // => "Zuleica"
 */
export function normalizeSearchTerm(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed.slice(0, ADMIN_MAX_SEARCH_LENGTH) : null;
}

/**
 * Escapa curingas (`%`, `_` e `\`) para que a busca `ILIKE` case apenas texto literal.
 *
 * @param term Termo já normalizado.
 * @returns Termo com curingas escapados por `\`.
 * @throws Nunca lança.
 * @example
 * escapeLikePattern("100%_ok"); // => "100\\%\\_ok"
 */
export function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/gu, (ch) => `\\${ch}`);
}

/**
 * Monta o padrão `%termo%` escapado para cláusulas `ILIKE` parametrizadas.
 *
 * @param term Termo normalizado.
 * @returns Padrão pronto para `ILIKE`.
 * @throws Nunca lança.
 * @example
 * buildContainsPattern("Zuleica%Antiga"); // => "%Zuleica\\%Antiga%"
 */
export function buildContainsPattern(term: string): string {
  return `%${escapeLikePattern(term)}%`;
}
