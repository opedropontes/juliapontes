/**
 * Configurações gerais do Estúdio (Fase D — Estúdio IA v3): o prazo de correção em dias
 * após a submissão de uma atividade, persistido em `site_settings` key `general`.
 */

/** Chave de `site_settings` que guarda o setting "Gerais". */
export const GENERAL_SETTINGS_KEY = "general";

/** Prazo padrão de correção (dias após a submissão) quando não há override persistido. */
export const DEFAULT_CORRECTION_DEADLINE_DAYS = 7;

/** Limite inferior aceito para o prazo de correção (dias). */
export const MIN_CORRECTION_DEADLINE_DAYS = 1;

/** Limite superior aceito para o prazo de correção (dias). */
export const MAX_CORRECTION_DEADLINE_DAYS = 90;

/** Setting "Gerais" tipado (formato persistido em `site_settings.value_json`). */
export interface GeneralSettings {
  readonly correctionDeadlineDays: number;
}

/** Default imutável de {@link GeneralSettings}. */
export const DEFAULT_GENERAL_SETTINGS: GeneralSettings = Object.freeze({
  correctionDeadlineDays: DEFAULT_CORRECTION_DEADLINE_DAYS,
});

/**
 * Converte o valor persistido em `site_settings` (key `general`) em `GeneralSettings`,
 * caindo no default de 7 dias quando o valor está ausente, malformado ou fora de 1..90.
 *
 * @param raw Valor JSON lido do banco (`null`/`undefined`/qualquer coisa).
 * @returns Setting válido — nunca parcial.
 * @throws Nunca lança.
 * @example
 * parseStoredGeneralSettings({ correctionDeadlineDays: 21 }).correctionDeadlineDays; // 21
 * parseStoredGeneralSettings({ correctionDeadlineDays: 0 }).correctionDeadlineDays; // 7 (default)
 */
export function parseStoredGeneralSettings(raw: unknown): GeneralSettings {
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const days = (raw as Record<string, unknown>).correctionDeadlineDays;
    if (
      typeof days === "number" &&
      Number.isInteger(days) &&
      days >= MIN_CORRECTION_DEADLINE_DAYS &&
      days <= MAX_CORRECTION_DEADLINE_DAYS
    ) {
      return { correctionDeadlineDays: days };
    }
  }
  return DEFAULT_GENERAL_SETTINGS;
}
