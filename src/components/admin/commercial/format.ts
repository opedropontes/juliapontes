/**
 * Formata data/hora curta no fuso de São Paulo para as listagens administrativas.
 *
 * @param iso Data em ISO-8601.
 * @param locale Locale da interface (`pt` → `pt-BR`, `it` → `it-IT`).
 * @returns Data e hora curtas (ex.: `27/12/26, 09:30`).
 * @throws Nunca lança para datas ISO válidas.
 * @example
 * formatAdminShortDate("2026-12-27T12:30:00.000Z", "pt"); // => "27/12/26, 09:30"
 */
export function formatAdminShortDate(iso: string, locale: "pt" | "it"): string {
  return new Intl.DateTimeFormat(locale === "it" ? "it-IT" : "pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));
}
