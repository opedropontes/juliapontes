/**
 * Agenda do Estúdio (Estúdio IA v3 — Fase D, `juliapontes#124`): tipos dos eventos
 * exibidos no calendário semanal/mensal e cálculo puro do vencimento de correção.
 */

/** Origem do evento na Agenda do Estúdio. */
export type AgendaEventKind = "LESSON_101" | "LIVE_CLASS" | "CORRECTION_DUE" | "GOOGLE_CALENDAR";

/**
 * Evento normalizado da Agenda (todas as fontes compartilham o mesmo formato).
 * `startsAt`/`endsAt` são ISO-8601 UTC; `overdue` só existe em `CORRECTION_DUE` vencidos.
 */
export interface AgendaEvent {
  readonly id: string;
  readonly kind: AgendaEventKind;
  readonly title: string;
  readonly startsAt: string;
  readonly endsAt?: string;
  readonly href?: string;
  readonly overdue?: boolean;
}

/** Intervalo consultado pela Agenda (ISO-8601, inclusivo nas duas pontas). */
export interface AgendaRange {
  readonly fromIso: string;
  readonly toIso: string;
}

const MS_PER_DAY = 86_400_000;

/**
 * Calcula o vencimento de uma correção: `submittedAt + deadlineDays` (dias corridos em ms).
 *
 * @param submittedAt Instante da submissão da atividade pelo aluno.
 * @param deadlineDays Prazo em dias (setting "Gerais", default 7).
 * @returns Novo `Date` com o vencimento do prazo de correção.
 * @throws Nunca lança.
 * @example
 * computeCorrectionDueDate(new Date("2026-12-20T10:00:00.000Z"), 7).toISOString();
 * // => "2026-12-27T10:00:00.000Z"
 */
export function computeCorrectionDueDate(submittedAt: Date, deadlineDays: number): Date {
  return new Date(submittedAt.getTime() + deadlineDays * MS_PER_DAY);
}
