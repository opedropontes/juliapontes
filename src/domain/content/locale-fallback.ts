import type { SupportedLocale } from "@/domain/identity/types";

export interface FallbackSelection<T> {
  readonly translation: T;
  readonly resolvedLocale: SupportedLocale;
  readonly isFallback: boolean;
}

/**
 * Resolve a tradução de uma entidade editorial para o idioma solicitado,
 * aplicando fallback seguro para o idioma original quando a tradução ainda não existe (ADR-0006).
 */
export function selectTranslationWithFallback<T extends { readonly locale: SupportedLocale }>(
  translations: readonly T[],
  requestedLocale: SupportedLocale,
): FallbackSelection<T> | null {
  if (translations.length === 0) {
    return null;
  }

  const exact = translations.find((item) => item.locale === requestedLocale);
  if (exact) {
    return Object.freeze({
      translation: exact,
      resolvedLocale: exact.locale,
      isFallback: false,
    });
  }

  const fallback = translations[0];
  if (!fallback) {
    return null;
  }

  return Object.freeze({
    translation: fallback,
    resolvedLocale: fallback.locale,
    isFallback: true,
  });
}
