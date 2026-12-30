import type { AgendaEvent } from "@/domain/admin/agenda";
import {
  formatDateKey,
  getZonedDateParts,
  zonedWallTimeToUtc,
} from "@/domain/booking/timezone";

/**
 * Calendário da Agenda do Estúdio (Estúdio IA v3 — Fase D, `juliapontes#124`): visão
 * semana/mês, âncora de navegação e intervalos `from/to` calculados em `America/Sao_Paulo`
 * (UTC-3, sem horário de verão desde 2019 — usa o conversor IANA de `domain/booking/timezone`).
 */

/** Visão da Agenda: semana civil (segunda → domingo) ou mês civil. */
export type AgendaView = "week" | "month";

/** Fuso de referência da Agenda do Estúdio. */
export const AGENDA_TIMEZONE = "America/Sao_Paulo";

/** Consulta resolvida da Agenda: visão, âncora `YYYY-MM-DD`, intervalo UTC e dias cobertos. */
export interface AgendaCalendarQuery {
  readonly view: AgendaView;
  /** Data âncora na visão: `YYYY-MM-DD` (data civil em São Paulo). */
  readonly anchorIso: string;
  /** Início do intervalo (ISO-8601 UTC, inclusivo). */
  readonly fromIso: string;
  /** Fim do intervalo (ISO-8601 UTC, inclusivo — 23:59:59.999 em São Paulo). */
  readonly toIso: string;
  /** Dias civis cobertos pela visão (semana: 7; mês: todos os dias do mês). */
  readonly dayKeys: readonly string[];
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;

interface DateParts {
  readonly year: number;
  readonly month: number; // 1..12
  readonly day: number; // 1..31
}

/**
 * Valida uma chave `YYYY-MM-DD` real (rejeita `2026-02-30`, `2026-13-01`, etc.).
 *
 * @param key Texto candidato a data civil.
 * @returns Componentes da data ou `null` quando inválida.
 * @throws Nunca lança.
 * @example
 * parseDateKey("2026-12-30"); // => { year: 2026, month: 12, day: 30 }
 * parseDateKey("2026-02-30"); // => null
 */
function parseDateKey(key: string): DateParts | null {
  const match = DATE_KEY_PATTERN.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function requireDateParts(key: string): DateParts {
  const parts = parseDateKey(key);
  if (!parts) throw new Error(`Chave de data inválida: ${JSON.stringify(key)}`);
  return parts;
}

function dateKeyOfUtc(date: Date): string {
  return formatDateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

function addDaysToKey(dateKey: string, delta: number): string {
  const { year, month, day } = requireDateParts(dateKey);
  return dateKeyOfUtc(new Date(Date.UTC(year, month - 1, day + delta)));
}

/** Índice do dia da semana com a semana começando na segunda (0 = segunda … 6 = domingo). */
function mondayIndex(dateKey: string): number {
  const { year, month, day } = requireDateParts(dateKey);
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function firstValue(raw: string | readonly string[] | undefined): string | undefined {
  return Array.isArray(raw) ? (raw[0] as string | undefined) : (raw as string | undefined);
}

/**
 * Data civil de hoje em `America/Sao_Paulo` (`YYYY-MM-DD`).
 *
 * @param now Instante de referência.
 * @returns Chave `YYYY-MM-DD` do dia civil em São Paulo.
 * @throws Nunca lança para `Date` válido.
 * @example
 * getSaoPauloToday(new Date("2026-12-31T02:00:00.000Z")); // => "2026-12-30"
 */
export function getSaoPauloToday(now: Date = new Date()): string {
  const parts = getZonedDateParts(now, AGENDA_TIMEZONE);
  return formatDateKey(parts.year, parts.month, parts.day);
}

/**
 * Normaliza o parâmetro `?view=` (`week` | `month`), com default `week`.
 *
 * @param raw Valor cru de `searchParams` (string, lista ou ausente).
 * @returns `"month"` somente quando o valor é exatamente `"month"`; caso contrário `"week"`.
 * @throws Nunca lança.
 * @example
 * parseAgendaView("month"); // => "month"
 * parseAgendaView(undefined); // => "week"
 */
export function parseAgendaView(raw: string | readonly string[] | undefined): AgendaView {
  return firstValue(raw) === "month" ? "month" : "week";
}

/**
 * Normaliza o parâmetro `?date=YYYY-MM-DD`; ausente ou inválido cai para o dia de hoje em
 * São Paulo (nunca ecoa entrada inválida na URL).
 *
 * @param raw Valor cru de `searchParams` (string, lista ou ausente).
 * @param now Instante de referência para o fallback "hoje".
 * @returns Chave `YYYY-MM-DD` válida.
 * @throws Nunca lança.
 * @example
 * parseAgendaAnchor("2026-12-15", new Date("2026-12-30T12:00:00.000Z")); // => "2026-12-15"
 * parseAgendaAnchor("2026-02-30", new Date("2026-12-30T12:00:00.000Z")); // => "2026-12-30"
 */
export function parseAgendaAnchor(
  raw: string | readonly string[] | undefined,
  now: Date = new Date(),
): string {
  const value = firstValue(raw);
  if (typeof value === "string" && parseDateKey(value) !== null) return value;
  return getSaoPauloToday(now);
}

/**
 * Calcula o intervalo UTC inclusivo da visão em `America/Sao_Paulo`:
 * semana = segunda 00:00 → domingo 23:59:59.999; mês = 1º dia 00:00 → último dia 23:59:59.999.
 *
 * @param view Visão (`week` | `month`).
 * @param anchorIso Data âncora `YYYY-MM-DD` válida.
 * @returns `{ fromIso, toIso }` em ISO-8601 UTC.
 * @throws Error quando `anchorIso` não é uma data `YYYY-MM-DD` real (uso programático).
 * @example
 * getAgendaRange("week", "2026-12-30");
 * // => { fromIso: "2026-12-28T03:00:00.000Z", toIso: "2027-01-04T02:59:59.999Z" }
 */
export function getAgendaRange(
  view: AgendaView,
  anchorIso: string,
): { readonly fromIso: string; readonly toIso: string } {
  const anchor = requireDateParts(anchorIso);
  const startKey =
    view === "week"
      ? addDaysToKey(anchorIso, -mondayIndex(anchorIso))
      : formatDateKey(anchor.year, anchor.month, 1);
  const endKey =
    view === "week"
      ? addDaysToKey(startKey, 6)
      : formatDateKey(anchor.year, anchor.month, lastDayOfMonth(anchor.year, anchor.month));

  const start = requireDateParts(startKey);
  const afterEnd = requireDateParts(addDaysToKey(endKey, 1));
  const from = zonedWallTimeToUtc(
    start.year,
    start.month,
    start.day,
    0,
    0,
    AGENDA_TIMEZONE,
  );
  const endBoundary = zonedWallTimeToUtc(
    afterEnd.year,
    afterEnd.month,
    afterEnd.day,
    0,
    0,
    AGENDA_TIMEZONE,
  );
  return Object.freeze({
    fromIso: from.toISOString(),
    toIso: new Date(endBoundary.getTime() - 1).toISOString(),
  });
}

/**
 * Resolve `searchParams` (`view`, `date`) em uma consulta completa para a página da Agenda.
 *
 * @param raw `searchParams` crus da rota (`view`/`date`).
 * @param now Instante de referência para o fallback "hoje" (default `new Date()`).
 * @returns Visão, âncora, intervalo UTC e dias civis cobertos.
 * @throws Nunca lança — entradas inválidas caem nos defaults (`week`, hoje em São Paulo).
 * @example
 * resolveAgendaQuery({ view: "month", date: "2026-12-15" }, new Date("2026-12-30T12:00:00.000Z"))
 * // => { view: "month", anchorIso: "2026-12-15", fromIso: "2026-12-01T03:00:00.000Z", … }
 */
export function resolveAgendaQuery(
  raw: {
    readonly view?: string | readonly string[];
    readonly date?: string | readonly string[];
  },
  now: Date = new Date(),
): AgendaCalendarQuery {
  const view = parseAgendaView(raw.view);
  const anchorIso = parseAgendaAnchor(raw.date, now);
  const { fromIso, toIso } = getAgendaRange(view, anchorIso);
  const dayKeys = view === "week" ? getWeekDayKeys(anchorIso) : getMonthDayKeys(anchorIso);
  return Object.freeze({ view, anchorIso, fromIso, toIso, dayKeys });
}

/**
 * Navega a âncora: ±7 dias na semana, ±1 mês na visão mensal (dia ajustado ao último dia
 * do mês de destino, ex.: 31/01 + 1 mês → 28/02).
 *
 * @param view Visão corrente (`week` | `month`).
 * @param anchorIso Data âncora `YYYY-MM-DD` válida.
 * @param delta Passos: `-1` (anterior) ou `1` (próximo).
 * @returns Nova âncora `YYYY-MM-DD`.
 * @throws Error quando `anchorIso` é inválida (uso programático).
 * @example
 * shiftAgendaAnchor("week", "2026-12-30", 1); // => "2027-01-06"
 * shiftAgendaAnchor("month", "2026-01-31", 1); // => "2026-02-28"
 */
export function shiftAgendaAnchor(view: AgendaView, anchorIso: string, delta: number): string {
  const anchor = requireDateParts(anchorIso);
  if (view === "week") return addDaysToKey(anchorIso, 7 * delta);

  const totalMonths = anchor.year * 12 + (anchor.month - 1) + delta;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;
  const day = Math.min(anchor.day, lastDayOfMonth(targetYear, targetMonth));
  return formatDateKey(targetYear, targetMonth, day);
}

/**
 * Lista os 7 dias civis (segunda → domingo) da semana que contém a âncora.
 *
 * @param anchorIso Data âncora `YYYY-MM-DD` válida.
 * @returns 7 chaves `YYYY-MM-DD` em ordem.
 * @throws Error quando `anchorIso` é inválida (uso programático).
 * @example
 * getWeekDayKeys("2026-12-30"); // => ["2026-12-28", …, "2027-01-03"]
 */
export function getWeekDayKeys(anchorIso: string): readonly string[] {
  const monday = addDaysToKey(anchorIso, -mondayIndex(anchorIso));
  return Object.freeze(Array.from({ length: 7 }, (_, i) => addDaysToKey(monday, i)));
}

/**
 * Lista todos os dias civis do mês da âncora (`01` … último dia).
 *
 * @param anchorIso Data âncora `YYYY-MM-DD` válida.
 * @returns Chaves `YYYY-MM-DD` do mês em ordem.
 * @throws Error quando `anchorIso` é inválida (uso programático).
 * @example
 * getMonthDayKeys("2028-02-10").length; // => 29
 */
export function getMonthDayKeys(anchorIso: string): readonly string[] {
  const { year, month } = requireDateParts(anchorIso);
  const last = lastDayOfMonth(year, month);
  return Object.freeze(
    Array.from({ length: last }, (_, i) => formatDateKey(year, month, i + 1)),
  );
}

/**
 * Monta a grade mensal alinhada em colunas de segunda a domingo: células vazias (`null`) antes
 * do dia 1º e depois do último dia para completar semanas inteiras (5 ou 6 linhas).
 *
 * @param anchorIso Data âncora `YYYY-MM-DD` válida.
 * @returns Células `YYYY-MM-DD | null` em ordem de leitura (múltiplo de 7).
 * @throws Error quando `anchorIso` é inválida (uso programático).
 * @example
 * getMonthGridCells("2026-12-15")[0]; // => null (1º/12/2026 é terça-feira)
 * getMonthGridCells("2026-12-15")[1]; // => "2026-12-01"
 */
export function getMonthGridCells(anchorIso: string): readonly (string | null)[] {
  const days = getMonthDayKeys(anchorIso);
  const leading = mondayIndex(days[0] ?? anchorIso);
  const totalCells = Math.ceil((leading + days.length) / 7) * 7;
  const cells: Array<string | null> = Array.from({ length: totalCells }, () => null);
  for (let i = 0; i < days.length; i += 1) {
    cells[leading + i] = days[i] ?? null;
  }
  return Object.freeze(cells);
}

/**
 * Converte um instante ISO-8601 em sua data civil `YYYY-MM-DD` em `America/Sao_Paulo`.
 *
 * @param instantIso Instante ISO-8601 (ex.: `startsAt` de um evento).
 * @returns Data civil em São Paulo ou `""` quando o instante é inválido.
 * @throws Nunca lança.
 * @example
 * formatSaoPauloDateKey("2026-12-29T02:00:00.000Z"); // => "2026-12-28"
 */
export function formatSaoPauloDateKey(instantIso: string): string {
  const date = new Date(instantIso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = getZonedDateParts(date, AGENDA_TIMEZONE);
  return formatDateKey(parts.year, parts.month, parts.day);
}

/**
 * Agrupa os eventos pelo dia civil de São Paulo (`formatSaoPauloDateKey`), preservando a ordem
 * recebida dentro de cada dia (a lista do serviço já vem ordenada por `startsAt`).
 *
 * @param events Eventos da Agenda (qualquer ordem; a ordem interna é preservada por dia).
 * @returns `Map` `YYYY-MM-DD → eventos do dia` (somente dias com eventos).
 * @throws Nunca lança.
 * @example
 * groupAgendaEventsByDateKey(events).get("2026-12-29")?.length ?? 0; // => eventos do dia 29/12
 */
export function groupAgendaEventsByDateKey(
  events: readonly AgendaEvent[],
): ReadonlyMap<string, readonly AgendaEvent[]> {
  const grouped = new Map<string, AgendaEvent[]>();
  for (const event of events) {
    const key = formatSaoPauloDateKey(event.startsAt);
    if (key === "") continue;
    const bucket = grouped.get(key);
    if (bucket) bucket.push(event);
    else grouped.set(key, [event]);
  }
  return grouped;
}
