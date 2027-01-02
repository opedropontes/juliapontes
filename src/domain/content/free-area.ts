/**
 * Regra única da Área Gratuita (Estúdio IA v3 — Fase G, `juliapontes#127`): um item de Ensino
 * aparece na Área Gratuita pública enquanto a flag `is_free_area` estiver ligada e a validade
 * opcional `free_area_until` (`YYYY-MM-DD`, inclusiva) não tiver vencido.
 */
import { formatDateKey, getZonedDateParts } from "@/domain/booking/timezone";

/** Fuso de referência das datas civis da Área Gratuita (mesmo da Agenda do Estúdio). */
export const FREE_AREA_TIMEZONE = "America/Sao_Paulo";

/** Estado de gratuidade de uma entidade de Ensino (`is_free_area` + `free_area_until`). */
export interface FreeAreaState {
  readonly isFreeArea: boolean;
  /** Validade civil `YYYY-MM-DD` (inclusiva); `null`/vazio = sem prazo. */
  readonly freeAreaUntil?: string | null;
}

/** Flags de gratuidade aceitas pelos contratos (ambas opcionais: ausência = não alterar). */
export interface FreeAreaFlagsInput {
  readonly isFreeArea?: boolean;
  readonly freeAreaUntil?: string | null;
}

const FREE_AREA_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;

/**
 * Indica se o item está disponível na Área Gratuita na data civil informada.
 * Espelho SQL: `is_free_area = true AND (free_area_until IS NULL OR free_area_until >= hoje)`.
 *
 * @param input Flag `isFreeArea` e validade opcional `freeAreaUntil` (`YYYY-MM-DD`, inclusiva).
 * @param todayIso Data civil de hoje `YYYY-MM-DD` (em São Paulo: `freeAreaTodayIso`).
 * @returns `true` quando a flag está ligada e a validade não venceu (hoje conta como válido).
 * @throws Nunca lança.
 * @example
 * isFreeToday({ isFreeArea: true, freeAreaUntil: "2027-01-02" }, "2027-01-02"); // => true (inclusivo)
 * isFreeToday({ isFreeArea: true, freeAreaUntil: "2027-01-01" }, "2027-01-02"); // => false (vencido)
 */
export function isFreeToday(input: FreeAreaState, todayIso: string): boolean {
  if (!input.isFreeArea) return false;
  if (!input.freeAreaUntil) return true;
  return input.freeAreaUntil >= todayIso;
}

/**
 * Valida uma chave de data civil `YYYY-MM-DD` real (rejeita `2027-02-30`, `2027-13-01`, etc.).
 *
 * @param value Texto candidato a data civil.
 * @returns `true` somente para datas válidas do calendário gregoriano em `YYYY-MM-DD`.
 * @throws Nunca lança.
 * @example
 * isFreeAreaDateKey("2027-12-31"); // => true
 * isFreeAreaDateKey("2027-02-30"); // => false
 */
export function isFreeAreaDateKey(value: string): boolean {
  const match = FREE_AREA_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Data civil de hoje em `America/Sao_Paulo` (`YYYY-MM-DD`) — referência de `isFreeToday`.
 *
 * @param now Instante de referência (default `new Date()`).
 * @returns Chave `YYYY-MM-DD` do dia civil em São Paulo (UTC-3, sem horário de verão).
 * @throws Nunca lança para `Date` válido.
 * @example
 * freeAreaTodayIso(new Date("2027-01-03T02:00:00.000Z")); // => "2027-01-02"
 */
export function freeAreaTodayIso(now: Date = new Date()): string {
  const parts = getZonedDateParts(now, FREE_AREA_TIMEZONE);
  return formatDateKey(parts.year, parts.month, parts.day);
}

/**
 * Normaliza a validade para gravação: flag desligada ou data vazia gravam `null` (FR-004).
 *
 * @param input Flag `isFreeArea` já resolvida + validade opcional informada.
 * @returns `YYYY-MM-DD` quando ligada com data, ou `null`.
 * @throws Nunca lança.
 * @example
 * resolveFreeAreaUntil({ isFreeArea: false, freeAreaUntil: "2099-12-31" }); // => null
 * resolveFreeAreaUntil({ isFreeArea: true, freeAreaUntil: "2099-12-31" }); // => "2099-12-31"
 */
export function resolveFreeAreaUntil(input: {
  readonly isFreeArea: boolean;
  readonly freeAreaUntil?: string | null;
}): string | null {
  if (!input.isFreeArea) return null;
  const until = input.freeAreaUntil?.trim();
  return until ? until : null;
}

/**
 * Resolve o par de flags a gravar. `isFreeArea` ausente devolve `null` (não alterar no update;
 * default no insert); `isFreeArea=true` preserva a validade; `isFreeArea=false` grava `null`.
 *
 * @param input Flags cruas do contrato (`isFreeArea` e `freeAreaUntil` opcionais).
 * @returns `{ isFreeArea, freeAreaUntil }` normalizado, ou `null` quando `isFreeArea` é ausente.
 * @throws Nunca lança.
 * @example
 * resolveFreeAreaFlags({ isFreeArea: false, freeAreaUntil: "2099-12-31" });
 * // => { isFreeArea: false, freeAreaUntil: null }
 */
export function resolveFreeAreaFlags(
  input: FreeAreaFlagsInput,
): { readonly isFreeArea: boolean; readonly freeAreaUntil: string | null } | null {
  if (input.isFreeArea === undefined) return null;
  return Object.freeze({
    isFreeArea: input.isFreeArea,
    freeAreaUntil: resolveFreeAreaUntil({
      isFreeArea: input.isFreeArea,
      freeAreaUntil: input.freeAreaUntil,
    }),
  });
}
