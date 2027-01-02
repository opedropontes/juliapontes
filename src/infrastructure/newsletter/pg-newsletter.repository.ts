import { and, desc, eq, ilike, ne, sql, type SQL } from "drizzle-orm";
import {
  buildContainsPattern,
  normalizeAdminPagination,
  normalizeSearchTerm,
} from "@/domain/admin/pagination";
import type { AdminPagedResult } from "@/domain/admin/types";
import type {
  NewsletterAdminFilters,
  NewsletterStatusCounts,
  NewsletterSubscriberRecord,
} from "@/domain/newsletter/types";
import type {
  NewsletterListQuery,
  NewsletterRepositoryPort,
  NewsletterUpsertPendingInput,
  NewsletterUpsertPendingResult,
} from "@/domain/ports/newsletter.ports";
import { getDb } from "@/infrastructure/db/client";
import { newsletterSubscribers } from "@/infrastructure/db/schema";

type DbClient = ReturnType<typeof getDb>["db"];
type NewsletterSubscriberRow = typeof newsletterSubscribers.$inferSelect;

/**
 * Mapeia a linha de `newsletter_subscribers` para o contrato de aplicação (datas em ISO 8601).
 *
 * @param row Linha do Drizzle.
 * @returns Inscrito imutável com datas ISO.
 * @throws Nunca lança.
 * @example
 * mapSubscriber({ id: "…", email: "a@b.co", locale: "pt", status: "PENDING", consentAt: new Date(), confirmedAt: null, unsubscribedAt: null, source: null });
 */
function mapSubscriber(row: NewsletterSubscriberRow): NewsletterSubscriberRecord {
  return Object.freeze({
    id: row.id,
    email: row.email,
    locale: row.locale,
    status: row.status,
    consentAt: row.consentAt.toISOString(),
    confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
    unsubscribedAt: row.unsubscribedAt ? row.unsubscribedAt.toISOString() : null,
    source: row.source,
  });
}

/**
 * Adaptador Drizzle/PostgreSQL da porta `NewsletterRepositoryPort` (`newsletter_subscribers`).
 * Usa o índice único funcional `newsletter_subscribers_email_unique_idx(lower(email))` em
 * todas as buscas por e-mail e fecha corridas de status com CAS (`UPDATE … WHERE status …`).
 */
export class PgNewsletterRepository implements NewsletterRepositoryPort {
  constructor(private readonly databaseUrl: string) {}

  private db(): DbClient {
    return getDb(this.databaseUrl).db;
  }

  /** @inheritdoc */
  async findByEmail(email: string): Promise<NewsletterSubscriberRecord | null> {
    const rows = await this.db()
      .select()
      .from(newsletterSubscribers)
      .where(sql`lower(${newsletterSubscribers.email}) = ${email}`)
      .limit(1);
    return rows[0] ? mapSubscriber(rows[0]) : null;
  }

  /** @inheritdoc */
  async upsertPending(input: NewsletterUpsertPendingInput): Promise<NewsletterUpsertPendingResult> {
    return this.db().transaction(async (tx) => {
      const inserted = await tx
        .insert(newsletterSubscribers)
        .values({
          id: input.id,
          email: input.email,
          locale: input.locale,
          status: "PENDING",
          consentAt: input.now,
          source: input.source,
        })
        .onConflictDoNothing()
        .returning();
      const created = inserted[0];
      if (created) {
        return Object.freeze({ record: mapSubscriber(created), needsConfirmation: true });
      }

      // Conflito no índice único funcional: trava a linha existente e decide pelo status.
      const locked = await tx
        .select()
        .from(newsletterSubscribers)
        .where(sql`lower(${newsletterSubscribers.email}) = ${input.email}`)
        .limit(1)
        .for("update");
      const row = locked[0];
      if (!row) {
        throw new Error(
          "newsletter_subscribers: registro ausente após conflito de unicidade — tente novamente.",
        );
      }
      if (row.status === "CONFIRMED") {
        return Object.freeze({ record: mapSubscriber(row), needsConfirmation: false });
      }

      const updated = await tx
        .update(newsletterSubscribers)
        .set({
          status: "PENDING",
          locale: input.locale,
          source: input.source,
          consentAt: input.now,
          confirmedAt: null,
          unsubscribedAt: null,
        })
        .where(eq(newsletterSubscribers.id, row.id))
        .returning();
      return Object.freeze({
        record: mapSubscriber(updated[0] ?? row),
        needsConfirmation: true,
      });
    });
  }

  /** @inheritdoc */
  async markConfirmed(email: string, now: Date): Promise<NewsletterSubscriberRecord | null> {
    const rows = await this.db()
      .update(newsletterSubscribers)
      .set({ status: "CONFIRMED", confirmedAt: now })
      .where(
        and(
          sql`lower(${newsletterSubscribers.email}) = ${email}`,
          eq(newsletterSubscribers.status, "PENDING"),
        ),
      )
      .returning();
    return rows[0] ? mapSubscriber(rows[0]) : null;
  }

  /** @inheritdoc */
  async markUnsubscribed(email: string, now: Date): Promise<NewsletterSubscriberRecord | null> {
    const rows = await this.db()
      .update(newsletterSubscribers)
      .set({ status: "UNSUBSCRIBED", unsubscribedAt: now })
      .where(
        and(
          sql`lower(${newsletterSubscribers.email}) = ${email}`,
          ne(newsletterSubscribers.status, "UNSUBSCRIBED"),
        ),
      )
      .returning();
    return rows[0] ? mapSubscriber(rows[0]) : null;
  }

  /** @inheritdoc */
  async markUnsubscribedById(id: string, now: Date): Promise<NewsletterSubscriberRecord | null> {
    return this.db().transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(newsletterSubscribers)
        .where(eq(newsletterSubscribers.id, id))
        .limit(1)
        .for("update");
      const existing = rows[0];
      if (!existing) return null;
      if (existing.status === "UNSUBSCRIBED") return mapSubscriber(existing);

      const updated = await tx
        .update(newsletterSubscribers)
        .set({ status: "UNSUBSCRIBED", unsubscribedAt: now })
        .where(eq(newsletterSubscribers.id, id))
        .returning();
      return updated[0] ? mapSubscriber(updated[0]) : mapSubscriber(existing);
    });
  }

  /** @inheritdoc */
  async deleteById(id: string): Promise<boolean> {
    const rows = await this.db()
      .delete(newsletterSubscribers)
      .where(eq(newsletterSubscribers.id, id))
      .returning({ id: newsletterSubscribers.id });
    return rows.length > 0;
  }

  /** @inheritdoc */
  async list(query: NewsletterListQuery): Promise<AdminPagedResult<NewsletterSubscriberRecord>> {
    const pagination = normalizeAdminPagination(query);
    const where = this.buildWhere(query);

    const [countRows, rows] = await Promise.all([
      this.db().select({ count: sql<number>`COUNT(*)::int` }).from(newsletterSubscribers).where(where),
      this.db()
        .select()
        .from(newsletterSubscribers)
        .where(where)
        .orderBy(desc(newsletterSubscribers.consentAt), desc(newsletterSubscribers.id))
        .limit(pagination.pageSize)
        .offset(pagination.offset),
    ]);

    return Object.freeze({
      items: Object.freeze(rows.map(mapSubscriber)),
      total: Number(countRows[0]?.count ?? 0),
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  }

  /** @inheritdoc */
  async countByStatus(): Promise<NewsletterStatusCounts> {
    const rows = await this.db()
      .select({ status: newsletterSubscribers.status, count: sql<number>`COUNT(*)::int` })
      .from(newsletterSubscribers)
      .groupBy(newsletterSubscribers.status);

    let pending = 0;
    let confirmed = 0;
    let unsubscribed = 0;
    for (const row of rows) {
      const count = Number(row.count ?? 0);
      if (row.status === "PENDING") pending = count;
      else if (row.status === "CONFIRMED") confirmed = count;
      else if (row.status === "UNSUBSCRIBED") unsubscribed = count;
    }
    return Object.freeze({
      total: pending + confirmed + unsubscribed,
      pending,
      confirmed,
      unsubscribed,
    });
  }

  /** @inheritdoc */
  async listAll(filters: NewsletterAdminFilters): Promise<readonly NewsletterSubscriberRecord[]> {
    const rows = await this.db()
      .select()
      .from(newsletterSubscribers)
      .where(this.buildWhere(filters))
      .orderBy(desc(newsletterSubscribers.consentAt), desc(newsletterSubscribers.id));
    return Object.freeze(rows.map(mapSubscriber));
  }

  /**
   * Monta o `WHERE` combinado (status exato + busca `ILIKE` por e-mail com curingas escapados).
   *
   * @param filters Filtros de status e busca textual.
   * @returns Cláusula SQL ou `undefined` quando não há filtros.
   * @throws Nunca lança.
   * @example
   * buildWhere({ status: "CONFIRMED", search: "maria" });
   */
  private buildWhere(filters: NewsletterAdminFilters): SQL | undefined {
    const clauses: SQL[] = [];
    if (filters.status) {
      clauses.push(eq(newsletterSubscribers.status, filters.status));
    }
    const search = normalizeSearchTerm(filters.search);
    if (search) {
      clauses.push(ilike(newsletterSubscribers.email, buildContainsPattern(search)));
    }
    if (clauses.length === 0) return undefined;
    return clauses.length === 1 ? clauses[0] : and(...clauses);
  }
}
