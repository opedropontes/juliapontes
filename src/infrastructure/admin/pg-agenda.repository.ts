import { and, asc, eq, isNull } from "drizzle-orm";
import { GENERAL_SETTINGS_KEY } from "@/domain/admin/general-settings";
import type { AgendaRepositoryPort, PendingSubmissionRecord } from "@/domain/ports/agenda.ports";
import { getDb } from "@/infrastructure/db/client";
import { assignmentSubmissions, assignments, siteSettings, users } from "@/infrastructure/db/schema";

/**
 * Adaptador Drizzle/PostgreSQL da leitura da Agenda do Estúdio (Estúdio IA v3 — Fase D3):
 * fila de correções pendentes (`assignment_submissions`) e o setting "Gerais" (`site_settings`).
 *
 * @example
 * const repo = new PgAgendaRepository(process.env.DATABASE_URL!);
 * const pending = await repo.listPendingSubmissions();
 */
export class PgAgendaRepository implements AgendaRepositoryPort {
  constructor(private readonly databaseUrl: string) {}

  private db() {
    return getDb(this.databaseUrl).db;
  }

  /**
   * Lista as entregas `SUBMITTED` sem `graded_at` (mais antigas primeiro) com o título da
   * atividade e o nome do aluno, em uma única consulta com joins.
   *
   * @returns Entregas pendentes de correção (ordenadas por `submitted_at`).
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const pending = await repo.listPendingSubmissions(); // [{ id, assignmentTitlePt, ... }]
   */
  async listPendingSubmissions(): Promise<readonly PendingSubmissionRecord[]> {
    const rows = await this.db()
      .select({
        id: assignmentSubmissions.id,
        assignmentTitlePt: assignments.titlePt,
        assignmentTitleIt: assignments.titleIt,
        studentName: users.name,
        submittedAt: assignmentSubmissions.submittedAt,
      })
      .from(assignmentSubmissions)
      .innerJoin(assignments, eq(assignmentSubmissions.assignmentId, assignments.id))
      .innerJoin(users, eq(assignmentSubmissions.userId, users.id))
      .where(
        and(
          eq(assignmentSubmissions.status, "SUBMITTED"),
          isNull(assignmentSubmissions.gradedAt),
        ),
      )
      .orderBy(asc(assignmentSubmissions.submittedAt));

    return Object.freeze(rows.map((row) => Object.freeze({ ...row })));
  }

  /**
   * Lê o valor cru do setting "Gerais" (`site_settings` key `general`).
   *
   * @returns JSON persistido ou `undefined` quando não existe (default 7 dias no domínio).
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const raw = await repo.getGeneralSettingsValue(); // { correctionDeadlineDays: 21 } | undefined
   */
  async getGeneralSettingsValue(): Promise<unknown> {
    const rows = await this.db()
      .select({ valueJson: siteSettings.valueJson })
      .from(siteSettings)
      .where(eq(siteSettings.key, GENERAL_SETTINGS_KEY))
      .limit(1);
    return rows[0]?.valueJson;
  }
}
