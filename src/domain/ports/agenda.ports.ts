/**
 * Porta hexagonal de leitura da Agenda do Estúdio (Estúdio IA v3 — Fase D, `juliapontes#124`):
 * entregas pendentes de correção (`assignment_submissions`) e o setting "Gerais" (`site_settings`).
 */

/** Entrega pendente de correção: `assignment_submissions.status = 'SUBMITTED'` e `graded_at IS NULL`. */
export interface PendingSubmissionRecord {
  readonly id: string;
  readonly assignmentTitlePt: string;
  readonly assignmentTitleIt: string;
  readonly studentName: string;
  readonly submittedAt: Date;
}

/** Porta de leitura usada pelo `AgendaService` para a fonte `CORRECTION_DUE`. */
export interface AgendaRepositoryPort {
  /**
   * Lista as entregas aguardando correção, das mais antigas para as mais recentes.
   *
   * @returns Entregas `SUBMITTED` sem `graded_at`, com título da atividade e nome do aluno.
   * @throws Propaga erro do banco (o chamador decide como degradar).
   * @example
   * const pending = await repo.listPendingSubmissions(); // [{ id, assignmentTitlePt, ... }]
   */
  listPendingSubmissions(): Promise<readonly PendingSubmissionRecord[]>;

  /**
   * Lê o valor cru do setting "Gerais" (`site_settings` key `general`).
   *
   * @returns JSON persistido ou `undefined` quando nunca foi salvo (usar default 7 dias).
   * @throws Propaga erro do banco.
   * @example
   * const raw = await repo.getGeneralSettingsValue(); // { correctionDeadlineDays: 7 } | undefined
   */
  getGeneralSettingsValue(): Promise<unknown>;
}
