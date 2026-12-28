import { eq } from "drizzle-orm";
import type { SupportedLocale } from "@/domain/identity/types";
import { getDb } from "@/infrastructure/db/client";
import { siteTexts } from "@/infrastructure/db/schema";
import { logger } from "@/infrastructure/logging/logger";

/**
 * Carrega os overrides de textos da UI (`site_texts`) de um locale como mapa
 * `chave pontuada → valor`, consumido por `applyMessageOverrides` em `src/i18n/request.ts`.
 *
 * Fail-safe do render (ADR-0011 §2): qualquer falha de banco/ambiente devolve `{}` —
 * a página continua renderizando com os defaults versionados em `messages/<locale>.json`.
 *
 * @param databaseUrl URL do PostgreSQL (normalmente `process.env.DATABASE_URL`).
 * @param locale Locale cujos overrides serão lidos (`pt` | `it`).
 * @returns Mapa de overrides (vazio quando não há linhas ou em erro de banco).
 * @throws Nunca lança — erros são registrados no logger e convertidos em `{}`.
 * @example
 * const overrides = await loadSiteTextOverrides(process.env.DATABASE_URL!, "pt");
 * // => { "nav.catalog": "Cursos e Materiais" }
 */
export async function loadSiteTextOverrides(
  databaseUrl: string,
  locale: SupportedLocale,
): Promise<Record<string, string>> {
  try {
    const rows = await getDb(databaseUrl)
      .db.select({ key: siteTexts.key, value: siteTexts.value })
      .from(siteTexts)
      .where(eq(siteTexts.locale, locale));
    const overrides: Record<string, string> = {};
    for (const row of rows) {
      if (row.value.trim().length > 0) {
        overrides[row.key] = row.value;
      }
    }
    return overrides;
  } catch (error) {
    logger.error("site_texts.overrides_fallback", {
      locale,
      error: error instanceof Error ? error.message : String(error),
    });
    return {};
  }
}
