import { isFreeToday, resolveFreeAreaUntil } from "@/domain/content/free-area";

/**
 * Helpers puros da UI da Área Gratuita (Estúdio IA v3 — Fase G3, `juliapontes#127` · FR-005):
 * convertem o registro persistido (`isFreeArea`/`freeAreaUntil: YYYY-MM-DD | null`) para os
 * campos crus do formulário (`freeAreaUntil` string do `<input type="date">`), normalizam o
 * payload de criar/editar (`isFreeArea=false` → `freeAreaUntil=null`) e calculam o badge das
 * listagens ("Grátis", "Grátis até DD/MM" ou "expirado").
 */

/** Campos crus (estado de formulário) da gratuidade: checkbox + data `YYYY-MM-DD` ("" = sem prazo). */
export interface FreeAreaFormFields {
  readonly isFreeArea: boolean;
  readonly freeAreaUntil: string;
}

/** Valores iniciais de um item novo (flag desligada, sem validade). */
export const EMPTY_FREE_AREA_FORM: FreeAreaFormFields = Object.freeze({
  isFreeArea: false,
  freeAreaUntil: "",
});

/** Registro persistido (ou `null` ao criar) lido pelos formulários. */
export interface FreeAreaRecordInput {
  readonly isFreeArea?: boolean | null;
  readonly freeAreaUntil?: string | null;
}

/**
 * Converte o registro persistido para os campos crus do formulário (nulo → item novo).
 *
 * @param input Registro com `isFreeArea`/`freeAreaUntil` (ou `null` ao criar).
 * @returns `{ isFreeArea, freeAreaUntil }` com `""` quando não há validade.
 * @throws Nunca lança.
 * @example
 * freeAreaFormFieldsFrom({ isFreeArea: true, freeAreaUntil: "2027-12-31" });
 * // => { isFreeArea: true, freeAreaUntil: "2027-12-31" }
 */
export function freeAreaFormFieldsFrom(input: FreeAreaRecordInput | null): FreeAreaFormFields {
  if (!input) return EMPTY_FREE_AREA_FORM;
  return {
    isFreeArea: input.isFreeArea === true,
    freeAreaUntil: input.freeAreaUntil ?? "",
  };
}

/**
 * Monta os campos do contrato (`isFreeArea` + `freeAreaUntil`) a partir do formulário:
 * flag desligada ou data vazia gravam `freeAreaUntil = null` (FR-004/FR-005).
 *
 * @param input Valores crus do formulário.
 * @returns `{ isFreeArea, freeAreaUntil }` prontos para o corpo da API.
 * @throws Nunca lança.
 * @example
 * freeAreaUpsertFields({ isFreeArea: false, freeAreaUntil: "2027-12-31" });
 * // => { isFreeArea: false, freeAreaUntil: null }
 */
export function freeAreaUpsertFields(input: FreeAreaFormFields): {
  readonly isFreeArea: boolean;
  readonly freeAreaUntil: string | null;
} {
  return {
    isFreeArea: input.isFreeArea,
    freeAreaUntil: resolveFreeAreaUntil(input),
  };
}

/**
 * Formata uma chave civil `YYYY-MM-DD` no padrão curto do badge (`DD/MM`), sem conversão de fuso.
 *
 * @param dateKey Chave civil `YYYY-MM-DD` (ou texto livre quando inválido, devolvido como veio).
 * @returns `DD/MM` para chaves válidas; o texto aparado quando não é uma chave `YYYY-MM-DD`.
 * @throws Nunca lança.
 * @example
 * formatFreeAreaShortDate("2027-01-05"); // => "05/01"
 */
export function formatFreeAreaShortDate(dateKey: string): string {
  const trimmed = dateKey.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(trimmed);
  return match ? `${match[3]}/${match[2]}` : trimmed;
}

/** Estado do badge de gratuidade exibido nas listagens. */
export interface FreeAreaBadgeModel {
  /** `true` quando a validade já passou (badge mostra "expirado"). */
  readonly expired: boolean;
  /** Validade curta `DD/MM` ou `null` quando o item não tem prazo. */
  readonly untilShort: string | null;
}

/**
 * Calcula o estado do badge de gratuidade usando a regra única `isFreeToday` (hoje é inclusivo).
 *
 * @param input Flag `isFreeArea` + validade opcional `freeAreaUntil` (`YYYY-MM-DD`).
 * @param todayIso Data civil de hoje `YYYY-MM-DD` em São Paulo (`freeAreaTodayIso`).
 * @returns `null` quando o item não está na Área Gratuita; senão `{ expired, untilShort }`.
 * @throws Nunca lança.
 * @example
 * freeAreaBadgeModel({ isFreeArea: true, freeAreaUntil: "2027-01-01" }, "2027-01-02");
 * // => { expired: true, untilShort: "01/01" }
 */
export function freeAreaBadgeModel(
  input: FreeAreaRecordInput,
  todayIso: string,
): FreeAreaBadgeModel | null {
  if (input.isFreeArea !== true) return null;
  const until = input.freeAreaUntil?.trim() || null;
  if (!until) return { expired: false, untilShort: null };
  return {
    expired: !isFreeToday({ isFreeArea: true, freeAreaUntil: until }, todayIso),
    untilShort: formatFreeAreaShortDate(until),
  };
}
