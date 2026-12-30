import { and, asc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import type {
  LiveClassCreateRepoInput,
  LiveClassesRepositoryPort,
  LiveClassUpdateRepoInput,
} from "@/domain/ports/live-classes.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import type { LiveClassLink, LiveClassLinkType, LiveClassRecord } from "@/domain/teaching/types";
import { writeAuditLog } from "@/infrastructure/db/audit-log";
import { getDb } from "@/infrastructure/db/client";
import {
  courses,
  formationTranslations,
  formations,
  liveClassLinks,
  liveClasses,
  productTranslations,
  products,
} from "@/infrastructure/db/schema";

const NOT_FOUND = (): AppError => createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");
const COURSE_NOT_FOUND = (): AppError =>
  createAppError("NOT_FOUND", 404, "lms.errors.courseNotFound");
const PRODUCT_INVALID = (): AppError =>
  createAppError("VALIDATION_ERROR", 422, "teaching.errors.liveClassProductInvalid");
const WINDOW_INVALID = (): AppError =>
  createAppError("VALIDATION_ERROR", 422, "teaching.errors.liveClassInvalidWindow");
const CAPACITY_EXCEEDED = (): AppError =>
  createAppError("VALIDATION_ERROR", 422, "teaching.errors.liveClassCapacityExceeded");

function isCheckViolation(error: unknown): boolean {
  const errObj = error as { readonly code?: string; readonly cause?: { readonly code?: string } };
  return errObj?.code === "23514" || errObj?.cause?.code === "23514";
}

type LiveClassRow = typeof liveClasses.$inferSelect;
type LiveClassesDb = ReturnType<typeof getDb>["db"];
type LiveClassesTx = Parameters<Parameters<LiveClassesDb["transaction"]>[0]>[0];

/** Escolhe o título preferindo `pt` e caindo para o primeiro locale disponível. */
function pickTitle(byId: Map<string, Map<string, string>>, id: string): string | null {
  const locales = byId.get(id);
  if (!locales) return null;
  return locales.get("pt") ?? locales.get("it") ?? locales.values().next().value ?? null;
}

/**
 * Adaptador Drizzle/PostgreSQL das Aulas Ao Vivo (Estúdio IA v2, M5 — `juliapontes#119`).
 * Toda mutação roda em transação com auditoria (`writeAuditLog`) e valida na própria transação
 * a janela `ends_at > starts_at`, a capacidade (`enrolled_count <= max_seats` ou `max_seats = 0`)
 * e a coerência do produto avulso (`products.sellable_type = 'LIVE_CLASS'`).
 *
 * @example
 * const repo = new PgLiveClassesRepository(process.env.DATABASE_URL!);
 * const list = await repo.listLiveClasses();
 */
export class PgLiveClassesRepository implements LiveClassesRepositoryPort {
  constructor(private readonly databaseUrl: string) {}

  private db() {
    return getDb(this.databaseUrl).db;
  }

  private toRecord(row: LiveClassRow, links: readonly LiveClassLink[]): LiveClassRecord {
    return Object.freeze({
      id: row.id,
      titlePt: row.titlePt,
      titleIt: row.titleIt,
      descriptionPt: row.descriptionPt,
      descriptionIt: row.descriptionIt,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      meetingProvider: row.meetingProvider,
      meetingUrl: row.meetingUrl,
      maxSeats: row.maxSeats,
      enrolledCount: row.enrolledCount,
      productId: row.productId,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      deletedAt: row.deletedAt,
      links: Object.freeze(links),
    });
  }

  /** Hidrata um lote de linhas com os vínculos (`live_class_links`) e títulos em 3 consultas. */
  private async hydrate(rows: readonly LiveClassRow[]): Promise<LiveClassRecord[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const linkRows = await this.db()
      .select()
      .from(liveClassLinks)
      .where(inArray(liveClassLinks.liveClassId, ids));

    const courseIds = [...new Set(linkRows.filter((l) => l.linkType === "COURSE").map((l) => l.linkId))];
    const formationIds = [
      ...new Set(linkRows.filter((l) => l.linkType === "FORMATION").map((l) => l.linkId)),
    ];

    const courseTitles = new Map<string, Map<string, string>>();
    if (courseIds.length > 0) {
      const titleRows = await this.db()
        .select({
          id: courses.id,
          locale: productTranslations.locale,
          title: productTranslations.title,
        })
        .from(courses)
        .leftJoin(productTranslations, eq(productTranslations.productId, courses.productId))
        .where(inArray(courses.id, courseIds));
      for (const row of titleRows) {
        if (!row.title || !row.locale) continue;
        const byLocale = courseTitles.get(row.id) ?? new Map<string, string>();
        byLocale.set(row.locale, row.title);
        courseTitles.set(row.id, byLocale);
      }
    }

    const formationTitles = new Map<string, Map<string, string>>();
    if (formationIds.length > 0) {
      const titleRows = await this.db()
        .select({
          formationId: formationTranslations.formationId,
          locale: formationTranslations.locale,
          title: formationTranslations.title,
        })
        .from(formationTranslations)
        .where(inArray(formationTranslations.formationId, formationIds));
      for (const row of titleRows) {
        const byLocale = formationTitles.get(row.formationId) ?? new Map<string, string>();
        byLocale.set(row.locale, row.title);
        formationTitles.set(row.formationId, byLocale);
      }
    }

    const linksByClass = new Map<string, LiveClassLink[]>();
    for (const link of linkRows) {
      const list = linksByClass.get(link.liveClassId) ?? [];
      list.push({
        linkType: link.linkType,
        linkId: link.linkId,
        title:
          link.linkType === "COURSE"
            ? pickTitle(courseTitles, link.linkId)
            : pickTitle(formationTitles, link.linkId),
      });
      linksByClass.set(link.liveClassId, list);
    }
    for (const list of linksByClass.values()) {
      list.sort((a, b) =>
        a.linkType === b.linkType
          ? a.linkId.localeCompare(b.linkId)
          : a.linkType === "COURSE"
            ? -1
            : 1,
      );
    }

    return rows.map((row) => this.toRecord(row, linksByClass.get(row.id) ?? []));
  }

  /**
   * Valida que o produto é um `LIVE_CLASS` ativo, coerente com a aula (`sellable_id` nulo ou
   * igual ao id da aula) e não usado por outra Aula Ao Vivo ativa. Roda DENTRO da transação.
   */
  private async validateProduct(
    tx: LiveClassesTx,
    liveClassId: string,
    productId: string,
  ): Promise<AppError | null> {
    const [product] = await tx
      .select({
        id: products.id,
        sellableType: products.sellableType,
        sellableId: products.sellableId,
      })
      .from(products)
      .where(and(eq(products.id, productId), isNull(products.deletedAt)))
      .limit(1);
    if (!product || product.sellableType !== "LIVE_CLASS") return PRODUCT_INVALID();
    if (product.sellableId !== null && product.sellableId !== liveClassId) return PRODUCT_INVALID();

    const [other] = await tx
      .select({ id: liveClasses.id })
      .from(liveClasses)
      .where(
        and(
          eq(liveClasses.productId, productId),
          ne(liveClasses.id, liveClassId),
          isNull(liveClasses.deletedAt),
        ),
      )
      .limit(1);
    if (other) return PRODUCT_INVALID();
    return null;
  }

  async listLiveClasses(): Promise<readonly LiveClassRecord[]> {
    const rows = await this.db()
      .select()
      .from(liveClasses)
      .where(isNull(liveClasses.deletedAt))
      .orderBy(asc(liveClasses.startsAt), asc(liveClasses.createdAt), asc(liveClasses.id));
    return this.hydrate(rows);
  }

  /**
   * Aulas Ao Vivo não excluídas com `starts_at` no intervalo `[fromUtc, toUtc]` (inclusivo),
   * ordenadas por `starts_at`, com vínculos e títulos hidratados em lote (sem N+1).
   *
   * @param fromUtc Início do intervalo (inclusive).
   * @param toUtc Fim do intervalo (inclusive).
   * @returns Aulas do intervalo (mesmo formato de `listLiveClasses`).
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const list = await repo.listLiveClassesInRange(from, to);
   */
  async listLiveClassesInRange(
    fromUtc: Date,
    toUtc: Date,
  ): Promise<readonly LiveClassRecord[]> {
    const rows = await this.db()
      .select()
      .from(liveClasses)
      .where(
        and(
          isNull(liveClasses.deletedAt),
          gte(liveClasses.startsAt, fromUtc),
          lte(liveClasses.startsAt, toUtc),
        ),
      )
      .orderBy(asc(liveClasses.startsAt), asc(liveClasses.createdAt), asc(liveClasses.id));
    return this.hydrate(rows);
  }

  async findLiveClassById(id: string): Promise<LiveClassRecord | null> {
    const [row] = await this.db()
      .select()
      .from(liveClasses)
      .where(eq(liveClasses.id, id))
      .limit(1);
    if (!row) return null;
    const [record] = await this.hydrate([row]);
    return record ?? null;
  }

  async createLiveClass(
    input: LiveClassCreateRepoInput,
    actorUserId: string,
  ): Promise<Result<LiveClassRecord, AppError>> {
    const failure = await this.db().transaction(async (tx): Promise<AppError | null> => {
      if (input.endsAt.getTime() <= input.startsAt.getTime()) return WINDOW_INVALID();
      if (input.productId !== null) {
        const productError = await this.validateProduct(tx, input.id, input.productId);
        if (productError) return productError;
      }

      await tx.insert(liveClasses).values({
        id: input.id,
        titlePt: input.titlePt,
        titleIt: input.titleIt,
        descriptionPt: input.descriptionPt,
        descriptionIt: input.descriptionIt,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        meetingProvider: input.meetingProvider,
        meetingUrl: input.meetingUrl,
        maxSeats: input.maxSeats,
        enrolledCount: 0,
        productId: input.productId,
        status: input.status,
        createdAt: input.now,
        updatedAt: input.now,
      });
      await writeAuditLog(tx, {
        actorUserId,
        action: "LIVE_CLASS_CREATED",
        resourceType: "live_class",
        resourceId: input.id,
        metadataSafe: {
          status: input.status,
          maxSeats: input.maxSeats,
          productId: input.productId,
        },
        now: input.now,
      });
      return null;
    });
    if (failure) return err(failure);

    const saved = await this.findLiveClassById(input.id);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  async updateLiveClass(
    id: string,
    input: LiveClassUpdateRepoInput,
    actorUserId: string,
  ): Promise<Result<LiveClassRecord, AppError>> {
    let failure: AppError | null;
    try {
      failure = await this.db().transaction(async (tx): Promise<AppError | null> => {
        const [row] = await tx
          .select()
          .from(liveClasses)
          .where(and(eq(liveClasses.id, id), isNull(liveClasses.deletedAt)))
          .limit(1)
          .for("update");
        if (!row) return NOT_FOUND();

        const startsAt = input.startsAt ?? row.startsAt;
        const endsAt = input.endsAt ?? row.endsAt;
        if (endsAt.getTime() <= startsAt.getTime()) return WINDOW_INVALID();

        const maxSeats = input.maxSeats ?? row.maxSeats;
        if (maxSeats !== 0 && maxSeats < row.enrolledCount) return CAPACITY_EXCEEDED();

        const patch: Partial<typeof liveClasses.$inferInsert> = { updatedAt: input.now };
        if (input.titlePt !== undefined) patch.titlePt = input.titlePt;
        if (input.titleIt !== undefined) patch.titleIt = input.titleIt;
        if (input.descriptionPt !== undefined) patch.descriptionPt = input.descriptionPt;
        if (input.descriptionIt !== undefined) patch.descriptionIt = input.descriptionIt;
        if (input.startsAt !== undefined) patch.startsAt = input.startsAt;
        if (input.endsAt !== undefined) patch.endsAt = input.endsAt;
        if (input.meetingProvider !== undefined) patch.meetingProvider = input.meetingProvider;
        if (input.meetingUrl !== undefined) patch.meetingUrl = input.meetingUrl;
        if (input.maxSeats !== undefined) patch.maxSeats = input.maxSeats;
        if (input.status !== undefined) patch.status = input.status;

        await tx.update(liveClasses).set(patch).where(eq(liveClasses.id, id));
        await writeAuditLog(tx, {
          actorUserId,
          action: "LIVE_CLASS_UPDATED",
          resourceType: "live_class",
          resourceId: id,
          metadataSafe: {
            fields: Object.keys(patch).filter((key) => key !== "updatedAt"),
            maxSeats,
            status: input.status ?? row.status,
          },
          now: input.now,
        });
        return null;
      });
    } catch (error) {
      // Corrida entre leitura e escrita: o CHECK físico de capacidade é a última linha de defesa.
      if (isCheckViolation(error)) return err(CAPACITY_EXCEEDED());
      throw error;
    }
    if (failure) return err(failure);

    const saved = await this.findLiveClassById(id);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  async deleteLiveClass(id: string, now: Date, actorUserId: string): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const [row] = await tx
        .select({ id: liveClasses.id })
        .from(liveClasses)
        .where(and(eq(liveClasses.id, id), isNull(liveClasses.deletedAt)))
        .limit(1)
        .for("update");
      if (!row) return false;

      await tx
        .update(liveClasses)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(liveClasses.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "LIVE_CLASS_DELETED",
        resourceType: "live_class",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  async setLiveClassProduct(
    id: string,
    productId: string | null,
    now: Date,
    actorUserId: string,
  ): Promise<Result<LiveClassRecord, AppError>> {
    const failure = await this.db().transaction(async (tx): Promise<AppError | null> => {
      const [row] = await tx
        .select({ id: liveClasses.id })
        .from(liveClasses)
        .where(and(eq(liveClasses.id, id), isNull(liveClasses.deletedAt)))
        .limit(1)
        .for("update");
      if (!row) return NOT_FOUND();

      if (productId !== null) {
        const productError = await this.validateProduct(tx, id, productId);
        if (productError) return productError;
      }

      await tx
        .update(liveClasses)
        .set({ productId, updatedAt: now })
        .where(eq(liveClasses.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "LIVE_CLASS_PRODUCT_SET",
        resourceType: "live_class",
        resourceId: id,
        metadataSafe: { productId },
        now,
      });
      return null;
    });
    if (failure) return err(failure);

    const saved = await this.findLiveClassById(id);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  async linkLiveClass(
    id: string,
    linkType: LiveClassLinkType,
    linkId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<LiveClassRecord, AppError>> {
    const failure = await this.db().transaction(async (tx): Promise<AppError | null> => {
      const [row] = await tx
        .select({ id: liveClasses.id })
        .from(liveClasses)
        .where(and(eq(liveClasses.id, id), isNull(liveClasses.deletedAt)))
        .limit(1);
      if (!row) return NOT_FOUND();

      if (linkType === "COURSE") {
        const [course] = await tx
          .select({ id: courses.id })
          .from(courses)
          .where(eq(courses.id, linkId))
          .limit(1);
        if (!course) return COURSE_NOT_FOUND();
      } else {
        const [formation] = await tx
          .select({ id: formations.id })
          .from(formations)
          .where(and(eq(formations.id, linkId), isNull(formations.deletedAt)))
          .limit(1);
        if (!formation) return NOT_FOUND();
      }

      const inserted = await tx
        .insert(liveClassLinks)
        .values({ liveClassId: id, linkType, linkId })
        .onConflictDoNothing()
        .returning({ linkId: liveClassLinks.linkId });
      if (inserted.length > 0) {
        await writeAuditLog(tx, {
          actorUserId,
          action: "LIVE_CLASS_LINKED",
          resourceType: "live_class",
          resourceId: id,
          metadataSafe: { linkType, linkId },
          now,
        });
      }
      return null;
    });
    if (failure) return err(failure);

    const saved = await this.findLiveClassById(id);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  async unlinkLiveClass(
    id: string,
    linkType: LiveClassLinkType,
    linkId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<LiveClassRecord, AppError>> {
    const failure = await this.db().transaction(async (tx): Promise<AppError | null> => {
      const [row] = await tx
        .select({ id: liveClasses.id })
        .from(liveClasses)
        .where(and(eq(liveClasses.id, id), isNull(liveClasses.deletedAt)))
        .limit(1);
      if (!row) return NOT_FOUND();

      const removed = await tx
        .delete(liveClassLinks)
        .where(
          and(
            eq(liveClassLinks.liveClassId, id),
            eq(liveClassLinks.linkType, linkType),
            eq(liveClassLinks.linkId, linkId),
          ),
        )
        .returning({ linkId: liveClassLinks.linkId });
      if (removed.length === 0) return NOT_FOUND();

      await writeAuditLog(tx, {
        actorUserId,
        action: "LIVE_CLASS_UNLINKED",
        resourceType: "live_class",
        resourceId: id,
        metadataSafe: { linkType, linkId },
        now,
      });
      return null;
    });
    if (failure) return err(failure);

    const saved = await this.findLiveClassById(id);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }
}
