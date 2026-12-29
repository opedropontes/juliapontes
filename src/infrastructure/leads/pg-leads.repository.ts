import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type {
  LeadNoteRecord,
  LeadRecord,
  LeadStageRecord,
} from "@/domain/leads/types";
import type {
  AddLeadNoteRepoInput,
  CreateLeadRepoInput,
  CreateLeadStageRepoInput,
  DeleteLeadStageResult,
  LeadsRepositoryPort,
  UpdateLeadRepoInput,
  UpdateLeadStageRepoInput,
} from "@/domain/ports/leads.ports";
import { getDb } from "@/infrastructure/db/client";
import { leadNotes, leadStages, leads, users } from "@/infrastructure/db/schema";

type DbClient = ReturnType<typeof getDb>["db"];
type TxClient = Parameters<Parameters<DbClient["transaction"]>[0]>[0];

type LeadStageRow = typeof leadStages.$inferSelect;
type LeadRow = typeof leads.$inferSelect;
type LeadNoteRow = typeof leadNotes.$inferSelect;

/**
 * Mapeia a linha de `lead_stages` para o contrato de aplicação (datas em ISO).
 *
 * @param row Linha do Drizzle.
 * @returns Etapa imutável com `createdAt` ISO.
 * @throws Nunca lança.
 * @example
 * mapStage({ id: "…", name: "Novo", position: 0, isWon: false, isLost: false, color: null, createdAt: new Date() });
 */
function mapStage(row: LeadStageRow): LeadStageRecord {
  return Object.freeze({
    id: row.id,
    name: row.name,
    position: row.position,
    isWon: row.isWon,
    isLost: row.isLost,
    color: row.color,
    createdAt: row.createdAt.toISOString(),
  });
}

/**
 * Mapeia a linha de `leads` + contagem de notas para o contrato de aplicação.
 *
 * @param row Linha do Drizzle.
 * @param notesCount Quantidade de anotações no histórico do lead.
 * @returns Lead imutável com datas ISO.
 * @throws Nunca lança.
 * @example
 * mapLead({ id: "…", stageId: "…", position: 0, name: "Maria", … }, 2);
 */
function mapLead(row: LeadRow, notesCount: number): LeadRecord {
  return Object.freeze({
    id: row.id,
    stageId: row.stageId,
    position: row.position,
    name: row.name,
    email: row.email,
    phone: row.phone,
    locale: row.locale,
    source: row.source,
    statusNote: row.statusNote,
    convertedUserId: row.convertedUserId,
    convertedAt: row.convertedAt ? row.convertedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    notesCount,
  });
}

/**
 * Mapeia a linha de `lead_notes` para o contrato de aplicação.
 *
 * @param row Linha do Drizzle.
 * @param authorName Nome do autor (join opcional com `users`).
 * @returns Anotação imutável com `createdAt` ISO.
 * @throws Nunca lança.
 * @example
 * mapNote({ id: "…", leadId: "…", authorUserId: null, body: "Ligação", createdAt: new Date() }, null);
 */
function mapNote(row: LeadNoteRow, authorName: string | null): LeadNoteRecord {
  return Object.freeze({
    id: row.id,
    leadId: row.leadId,
    authorUserId: row.authorUserId,
    authorName,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  });
}

/**
 * Repositório PostgreSQL do kanban de leads (Drizzle + `node-postgres`).
 * Todas as operações que mexem em `position` rodam em transação (renumeração atômica).
 */
export class PgLeadsRepository implements LeadsRepositoryPort {
  constructor(private readonly databaseUrl: string) {}

  private db(): DbClient {
    return getDb(this.databaseUrl).db;
  }

  /**
   * Atualiza `position` das linhas cuja posição mudou (uma instrução por linha alterada).
   *
   * @param tx Transação ativa.
   * @param currentById Posições atuais por id.
   * @param orderedIds Nova ordem completa da etapa.
   * @returns Nada; altera `leads.position` das linhas divergentes.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * await renumberStage(tx, new Map([["a", 0], ["b", 1]]), ["b", "a"]);
   */
  private async renumberStage(
    tx: TxClient,
    currentById: ReadonlyMap<string, number>,
    orderedIds: readonly string[],
  ): Promise<void> {
    for (let index = 0; index < orderedIds.length; index += 1) {
      const id = orderedIds[index]!;
      if (currentById.get(id) === index) continue;
      await tx.update(leads).set({ position: index }).where(eq(leads.id, id));
    }
  }

  /**
   * Lê a ordem atual (ids por `position, id`) de uma etapa.
   *
   * @param client Db ou transação.
   * @param stageId Etapa alvo.
   * @returns Lista ordenada de `{ id, position }`.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const rows = await this.stageRows(tx, stageId);
   */
  private async stageRows(
    client: DbClient | TxClient,
    stageId: string,
  ): Promise<readonly { readonly id: string; readonly position: number }[]> {
    return client
      .select({ id: leads.id, position: leads.position })
      .from(leads)
      .where(and(eq(leads.stageId, stageId), isNull(leads.deletedAt)))
      .orderBy(asc(leads.position), asc(leads.id));
  }

  /**
   * Conta as anotações de um lead.
   *
   * @param client Db ou transação.
   * @param leadId Lead alvo.
   * @returns Quantidade de `lead_notes`.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const count = await this.countNotes(tx, leadId);
   */
  private async countNotes(client: DbClient | TxClient, leadId: string): Promise<number> {
    const rows = await client
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(leadNotes)
      .where(eq(leadNotes.leadId, leadId));
    return Number(rows[0]?.count ?? 0);
  }

  async listStages(): Promise<readonly LeadStageRecord[]> {
    const rows = await this.db()
      .select()
      .from(leadStages)
      .orderBy(asc(leadStages.position), asc(leadStages.id));
    return Object.freeze(rows.map(mapStage));
  }

  async findStage(stageId: string): Promise<LeadStageRecord | null> {
    const rows = await this.db()
      .select()
      .from(leadStages)
      .where(eq(leadStages.id, stageId))
      .limit(1);
    return rows[0] ? mapStage(rows[0]) : null;
  }

  async createStage(input: CreateLeadStageRepoInput): Promise<LeadStageRecord> {
    return this.db().transaction(async (tx) => {
      const maxRows = await tx
        .select({ max: sql<number>`COALESCE(MAX(${leadStages.position}), -1)::int` })
        .from(leadStages);
      const position = Number(maxRows[0]?.max ?? -1) + 1;
      const inserted = await tx
        .insert(leadStages)
        .values({
          id: input.id,
          name: input.name,
          position,
          isWon: input.isWon,
          isLost: input.isLost,
          color: input.color,
          createdAt: input.now,
        })
        .returning();
      return mapStage(inserted[0]!);
    });
  }

  async updateStage(input: UpdateLeadStageRepoInput): Promise<LeadStageRecord | null> {
    const patch: Partial<typeof leadStages.$inferInsert> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.color !== undefined) patch.color = input.color;
    if (input.isWon !== undefined) patch.isWon = input.isWon;
    if (input.isLost !== undefined) patch.isLost = input.isLost;
    if (Object.keys(patch).length === 0) return this.findStage(input.id);
    const rows = await this.db()
      .update(leadStages)
      .set(patch)
      .where(eq(leadStages.id, input.id))
      .returning();
    return rows[0] ? mapStage(rows[0]) : null;
  }

  async deleteStage(stageId: string): Promise<DeleteLeadStageResult> {
    return this.db().transaction(async (tx) => {
      const stage = await tx
        .select({ id: leadStages.id })
        .from(leadStages)
        .where(eq(leadStages.id, stageId))
        .limit(1);
      if (!stage[0]) return "not_found";

      const activeCount = await tx
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(leads)
        .where(and(eq(leads.stageId, stageId), isNull(leads.deletedAt)));
      if (Number(activeCount[0]?.count ?? 0) > 0) return "has_leads";

      // Leads soft-deleted ainda referenciam a etapa (FK RESTRICT): reaproveita na primeira
      // etapa restante; sem outra etapa sobrando, a exclusão é recusada.
      const softDeleted = await tx
        .select({ id: leads.id })
        .from(leads)
        .where(eq(leads.stageId, stageId));
      if (softDeleted.length > 0) {
        const fallback = await tx
          .select({ id: leadStages.id })
          .from(leadStages)
          .where(ne(leadStages.id, stageId))
          .orderBy(asc(leadStages.position), asc(leadStages.id))
          .limit(1);
        if (!fallback[0]) return "has_leads";
        await tx
          .update(leads)
          .set({ stageId: fallback[0].id })
          .where(eq(leads.stageId, stageId));
      }

      await tx.delete(leadStages).where(eq(leadStages.id, stageId));
      return "deleted";
    });
  }

  async reorderStages(stageIds: readonly string[]): Promise<readonly LeadStageRecord[] | null> {
    return this.db().transaction(async (tx) => {
      const current = await tx
        .select({ id: leadStages.id, position: leadStages.position })
        .from(leadStages);
      if (current.length !== stageIds.length) return null;
      const currentIds = new Set(current.map((row) => row.id));
      if (!stageIds.every((id) => currentIds.has(id))) return null;
      const positionById = new Map(current.map((row) => [row.id, row.position] as const));
      for (let index = 0; index < stageIds.length; index += 1) {
        const id = stageIds[index]!;
        if (positionById.get(id) === index) continue;
        await tx.update(leadStages).set({ position: index }).where(eq(leadStages.id, id));
      }
      const rows = await tx
        .select()
        .from(leadStages)
        .orderBy(asc(leadStages.position), asc(leadStages.id));
      return Object.freeze(rows.map(mapStage));
    });
  }

  async listLeads(): Promise<readonly LeadRecord[]> {
    const rows = await this.db()
      .select({ lead: leads })
      .from(leads)
      .innerJoin(leadStages, eq(leads.stageId, leadStages.id))
      .where(isNull(leads.deletedAt))
      .orderBy(asc(leadStages.position), asc(leads.position), asc(leads.id));
    if (rows.length === 0) return Object.freeze([]);
    const leadIds = rows.map((row) => row.lead.id);
    const countRows = await this.db()
      .select({ leadId: leadNotes.leadId, count: sql<number>`COUNT(*)::int` })
      .from(leadNotes)
      .where(inArray(leadNotes.leadId, leadIds))
      .groupBy(leadNotes.leadId);
    const countByLead = new Map(countRows.map((row) => [row.leadId, Number(row.count)] as const));
    return Object.freeze(rows.map((row) => mapLead(row.lead, countByLead.get(row.lead.id) ?? 0)));
  }

  async getLead(leadId: string): Promise<LeadRecord | null> {
    const rows = await this.db()
      .select()
      .from(leads)
      .where(and(eq(leads.id, leadId), isNull(leads.deletedAt)))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const notesCount = await this.countNotes(this.db(), leadId);
    return mapLead(row, notesCount);
  }

  async createLead(input: CreateLeadRepoInput): Promise<LeadRecord | null> {
    return this.db().transaction(async (tx) => {
      let stageId = input.stageId;
      if (stageId) {
        const stage = await tx
          .select({ id: leadStages.id })
          .from(leadStages)
          .where(eq(leadStages.id, stageId))
          .limit(1);
        if (!stage[0]) return null;
      } else {
        const first = await tx
          .select({ id: leadStages.id })
          .from(leadStages)
          .orderBy(asc(leadStages.position), asc(leadStages.id))
          .limit(1);
        if (!first[0]) return null;
        stageId = first[0].id;
      }
      const maxRows = await tx
        .select({ max: sql<number>`COALESCE(MAX(${leads.position}), -1)::int` })
        .from(leads)
        .where(and(eq(leads.stageId, stageId), isNull(leads.deletedAt)));
      const position = Number(maxRows[0]?.max ?? -1) + 1;
      const inserted = await tx
        .insert(leads)
        .values({
          id: input.id,
          stageId,
          position,
          name: input.name,
          email: input.email,
          phone: input.phone,
          locale: input.locale,
          source: input.source,
          statusNote: input.statusNote,
          createdAt: input.now,
          updatedAt: input.now,
        })
        .returning();
      return mapLead(inserted[0]!, 0);
    });
  }

  async updateLead(input: UpdateLeadRepoInput): Promise<LeadRecord | null> {
    return this.db().transaction(async (tx) => {
      const currentRows = await tx
        .select()
        .from(leads)
        .where(and(eq(leads.id, input.id), isNull(leads.deletedAt)))
        .limit(1);
      const current = currentRows[0];
      if (!current) return null;

      const nextStageId = input.stageId ?? current.stageId;
      let nextPosition = current.position;
      const moving = input.stageId !== undefined || input.position !== undefined;

      if (input.stageId !== undefined && input.stageId !== current.stageId) {
        const stage = await tx
          .select({ id: leadStages.id })
          .from(leadStages)
          .where(eq(leadStages.id, input.stageId))
          .limit(1);
        if (!stage[0]) return null;
      }

      if (moving) {
        const targetRows = await this.stageRows(tx, nextStageId);
        const targetOrder = targetRows.map((row) => row.id).filter((id) => id !== input.id);
        const index =
          input.position === undefined
            ? targetOrder.length
            : Math.max(0, Math.min(input.position, targetOrder.length));
        targetOrder.splice(index, 0, input.id);
        await this.renumberStage(
          tx,
          new Map(targetRows.map((row) => [row.id, row.position] as const)),
          targetOrder,
        );
        nextPosition = index;

        if (nextStageId !== current.stageId) {
          const oldRows = await this.stageRows(tx, current.stageId);
          const oldOrder = oldRows.map((row) => row.id).filter((id) => id !== input.id);
          await this.renumberStage(
            tx,
            new Map(oldRows.map((row) => [row.id, row.position] as const)),
            oldOrder,
          );
        }
      }

      const patch: Partial<typeof leads.$inferInsert> = {
        stageId: nextStageId,
        position: nextPosition,
        updatedAt: input.now,
      };
      if (input.name !== undefined) patch.name = input.name;
      if (input.email !== undefined) patch.email = input.email;
      if (input.phone !== undefined) patch.phone = input.phone;
      if (input.locale !== undefined) patch.locale = input.locale;
      if (input.source !== undefined) patch.source = input.source;
      if (input.statusNote !== undefined) patch.statusNote = input.statusNote;

      const updated = await tx
        .update(leads)
        .set(patch)
        .where(eq(leads.id, input.id))
        .returning();
      if (!updated[0]) return null;
      const notesCount = await this.countNotes(tx, input.id);
      return mapLead(updated[0], notesCount);
    });
  }

  async deleteLead(leadId: string, now: Date): Promise<boolean> {
    const rows = await this.db()
      .update(leads)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(leads.id, leadId), isNull(leads.deletedAt)))
      .returning({ id: leads.id });
    return rows.length > 0;
  }

  async listNotes(leadId: string): Promise<readonly LeadNoteRecord[]> {
    const rows = await this.db()
      .select({ note: leadNotes, authorName: users.name })
      .from(leadNotes)
      .leftJoin(users, eq(users.id, leadNotes.authorUserId))
      .where(eq(leadNotes.leadId, leadId))
      .orderBy(asc(leadNotes.createdAt), asc(leadNotes.id));
    return Object.freeze(rows.map((row) => mapNote(row.note, row.authorName ?? null)));
  }

  async addNote(input: AddLeadNoteRepoInput): Promise<LeadNoteRecord> {
    const inserted = await this.db()
      .insert(leadNotes)
      .values({
        id: input.id,
        leadId: input.leadId,
        authorUserId: input.authorUserId,
        body: input.body,
        createdAt: input.now,
      })
      .returning();
    return mapNote(inserted[0]!, null);
  }

  async markConverted(
    id: string,
    convertedUserId: string,
    now: Date,
  ): Promise<LeadRecord | null> {
    return this.db().transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(leads)
        .where(and(eq(leads.id, id), isNull(leads.deletedAt)))
        .limit(1);
      const current = rows[0];
      if (!current) return null;

      let nextStageId = current.stageId;
      let nextPosition = current.position;
      const wonStage = await tx
        .select({ id: leadStages.id })
        .from(leadStages)
        .where(eq(leadStages.isWon, true))
        .orderBy(asc(leadStages.position), asc(leadStages.id))
        .limit(1);
      if (wonStage[0] && wonStage[0].id !== current.stageId) {
        const wonRows = await this.stageRows(tx, wonStage[0].id);
        const wonOrder = [...wonRows.map((row) => row.id), id];
        await this.renumberStage(
          tx,
          new Map(wonRows.map((row) => [row.id, row.position] as const)),
          wonOrder,
        );
        nextStageId = wonStage[0].id;
        nextPosition = wonOrder.length - 1;

        const oldRows = await this.stageRows(tx, current.stageId);
        const oldOrder = oldRows.map((row) => row.id).filter((rowId) => rowId !== id);
        await this.renumberStage(
          tx,
          new Map(oldRows.map((row) => [row.id, row.position] as const)),
          oldOrder,
        );
      }

      const updated = await tx
        .update(leads)
        .set({
          convertedUserId,
          convertedAt: now,
          stageId: nextStageId,
          position: nextPosition,
          updatedAt: now,
        })
        .where(eq(leads.id, id))
        .returning();
      if (!updated[0]) return null;
      const notesCount = await this.countNotes(tx, id);
      return mapLead(updated[0], notesCount);
    });
  }
}
