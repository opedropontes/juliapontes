import { and, asc, desc, eq, exists, gte, ilike, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type {
  AdminAuditLogRecord,
  AdminAuditLogsQuery,
  AdminBlogPostRecord,
  AdminClientDetailRecord,
  AdminClientEntitlementRecord,
  AdminClientOrderSummary,
  AdminClientRecord,
  AdminClientsQuery,
  AdminCohortSummary,
  AdminCommentModerationItem,
  AdminCommercialRuleRecord,
  AdminContactMessageRecord,
  AdminContactMessagesQuery,
  AdminCouponRecord,
  AdminDashboardSnapshot,
  AdminFreeResourceRecord,
  AdminInstitutionalPageRecord,
  AdminInstitutionalPagesQuery,
  AdminLibraryLessonCourseRef,
  AdminLibraryLessonRecord,
  AdminLibraryLessonsQuery,
  AdminNavigationItemRecord,
  AdminOfferCampaignRecord,
  AdminOrderSummary,
  AdminOrdersQuery,
  AdminPagedResult,
  AdminProductCourseSummary,
  AdminSellableOption,
  AdminSellableOptions,
  AdminSiteTextChange,
  AdminSiteTextOverrideRecord,
  AdminSiteTextsSaveResult,
  AdminStudentRecord,
  AdminStudentsQuery,
  AdminSubmissionQueueItem,
  AdminSubscriptionRecord,
  AdminSubscriptionsQuery,
  AdminTeamMemberRecord,
  AdminTeamQuery,
  CommentModerationStatus,
  MediaAssetKind,
  MediaAssetRecord,
  MediaSourceProvider,
  StockMediaProvider,
} from "@/domain/admin/types";
import {
  buildContainsPattern,
  normalizeAdminPagination,
  normalizeSearchTerm,
} from "@/domain/admin/pagination";
import { buildDashboardMonthlyRevenue } from "@/domain/admin/dashboard-kpi";
import { resolveReportPeriods } from "@/domain/admin/report-period";
import type { CouponDiscountType, ProductSellableType } from "@/domain/catalog/types";
import { GENERAL_SETTINGS_KEY, type GeneralSettings } from "@/domain/admin/general-settings";
import { UI_THEME_SETTING_KEY } from "@/domain/content/theme";
import type {
  ContentStatus,
  EditorialBlock,
  PublicSiteSettings,
  UiThemeConfig,
} from "@/domain/content/types";
import { computeDocumentContentHash } from "@/domain/ai-tutor/chunking";
import type { SupportedLocale, UserRole } from "@/domain/identity/types";
import type {
  AdminRepositoryPort,
  UpsertBlogPostRepoInput,
  UpsertCommercialRuleRepoInput,
  UpsertFreeResourceRepoInput,
  UpsertInstitutionalPageRepoInput,
  UpsertOfferCampaignRepoInput,
  UpsertProductRepoInput,
} from "@/domain/ports/admin.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import {
  normalizeCefrLevels,
  restoreCouponCodeCandidate,
  restoreSlugCandidate,
  tombstoneCouponCode,
  tombstoneSlug,
} from "@/domain/shared/soft-delete";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { getDb } from "@/infrastructure/db/client";
import { listLessonIdsByModule, listModulesByCourse } from "@/infrastructure/lms/lesson-links";
import { replaceEntityTaxonomyLinks } from "@/infrastructure/taxonomy/entity-taxonomy-links";
import {
  assignments,
  assignmentSubmissions,
  auditLogs,
  blogPosts,
  blogPostTranslations,
  cohorts,
  commercialRules,
  contactMessages,
  coupons,
  courses,
  disciplines,
  entitlements,
  entityCategories,
  entityDisciplines,
  entityTags,
  freeResources,
  freeResourceTranslations,
  institutionalPages,
  institutionalPageTranslations,
  integrationSecrets,
  lessonComments,
  lessonCreditLedger,
  lessonProgress,
  lessons,
  lessonTranslations,
  liveClasses,
  mediaAssets,
  moduleItems,
  modules,
  navigationItems,
  offerCampaigns,
  orderItems,
  orders,
  passwordResetTokens,
  privateLessonBookings,
  products,
  productTranslations,
  ragDocuments,
  sessions,
  siteSettings,
  siteTexts,
  subscriptions,
  supportMaterialTranslations,
  supportMaterials,
  users,
} from "@/infrastructure/db/schema";

const DEFAULT_SETTINGS: PublicSiteSettings = {
  whatsappEnabled: true,
  whatsappNumber: "5511999990000",
  whatsappMessagePt:
    "Olá, professora Júlia! Gostaria de saber mais sobre as aulas de Italiano e Português.",
  whatsappMessageIt:
    "Ciao, professoressa Júlia! Vorrei sapere di più sulle lezioni di Italiano e Portoghese.",
  contactEmail: "contato@juliapontes.com.br",
};

function mapAdminClient(
  row: typeof users.$inferSelect,
  activeEntitlementsCount: number,
  creditBalance: number,
): AdminClientRecord {
  return Object.freeze({
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    preferredLocale: row.preferredLocale === "it" ? "it" : "pt",
    kind: activeEntitlementsCount > 0 ? "STUDENT" : "FREE",
    activeEntitlementsCount,
    creditBalance,
    createdAt: row.createdAt.toISOString(),
  });
}

function mapAdminTeamMember(row: typeof users.$inferSelect): AdminTeamMemberRecord {
  return Object.freeze({
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role === "ADMIN" ? "ADMIN" : "EDITOR",
    preferredLocale: row.preferredLocale === "it" ? "it" : "pt",
    disabledAt: row.disabledAt ? row.disabledAt.toISOString() : null,
    emailVerifiedAt: row.emailVerifiedAt ? row.emailVerifiedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  });
}

function mapMediaAsset(row: typeof mediaAssets.$inferSelect): MediaAssetRecord {
  return Object.freeze({
    id: row.id,
    kind: row.kind,
    sourceProvider: row.sourceProvider,
    externalId: row.externalId,
    r2ObjectKey: row.r2ObjectKey,
    publicUrl: `/api/media/${row.id}`,
    fileName: row.fileName,
    mimeType: row.mimeType,
    fileSizeBytes: row.fileSizeBytes,
    width: row.width,
    height: row.height,
    altPt: row.altPt,
    altIt: row.altIt,
    authorName: row.authorName,
    authorUrl: row.authorUrl,
    licenseLabel: row.licenseLabel,
    createdAt: row.createdAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  });
}

function isUniqueViolation(error: unknown): boolean {
  const errObj = error as { readonly code?: string; readonly cause?: { readonly code?: string } };
  return errObj?.code === "23505" || errObj?.cause?.code === "23505";
}

/**
 * Extrai o nome da constraint violada num erro `23505` do PostgreSQL (útil para distinguir
 * o índice único parcial da casca de produto do índice de slug).
 *
 * @param error Erro capturado do Drizzle/pg.
 * @returns Nome da constraint ou `null` quando indisponível.
 * @throws Nunca lança.
 * @example
 * uniqueViolationConstraint({ code: "23505", constraint: "products_sellable_unique_idx" });
 */
function uniqueViolationConstraint(error: unknown): string | null {
  const errObj = error as {
    readonly constraint?: string;
    readonly cause?: { readonly constraint?: string };
  };
  return errObj?.constraint ?? errObj?.cause?.constraint ?? null;
}

/**
 * Subquery correlacionada (uso só de exibição): produto do primeiro curso que contém a aula
 * via `module_items` (`item_type = 'LESSON'`), em ordem determinística de criação do curso.
 * Necessária porque uma aula pode estar em vários cursos (ADR-0013).
 *
 * @param lessonIdColumn Coluna com o id da aula (ex.: `assignments.lessonId`).
 * @returns `SQL` escalar com o `product_id` do curso (ou `NULL` se a aula não tiver vínculo).
 * @throws Nunca lança — monta apenas o fragmento SQL.
 * @example
 * productId: firstCourseProductIdForLesson(assignments.lessonId)
 */
function firstCourseProductIdForLesson(lessonIdColumn: SQLWrapper): SQL<string | null> {
  return sql<string | null>`(
    SELECT c.product_id
    FROM module_items mi
    INNER JOIN modules m ON m.id = mi.module_id
    INNER JOIN courses c ON c.id = m.course_id
    WHERE mi.lesson_id = ${lessonIdColumn} AND mi.item_type = 'LESSON'
    ORDER BY c.created_at ASC, c.id ASC
    LIMIT 1
  )`;
}

export class PgAdminRepository implements AdminRepositoryPort {
  constructor(private readonly databaseUrl: string) {}

  private db() {
    return getDb(this.databaseUrl).db;
  }

  /**
   * Snapshot do Painel do Dia. A receita do KPI "Resumo do Mês" (issue #150 · UX-19) soma pedidos
   * `PAID` por `paid_at` nas janelas resolvidas do preset `current_month` dos Relatórios:
   * `period` = [1º do mês corrente 00:00 UTC, `now`] e `comparison` = [1º do mês anterior 00:00
   * UTC, mesmo dia/hora com clamp] — numa única consulta agregada com `FILTER` (sem N+1).
   *
   * @param now Instante de referência (relógio injetado; UTC).
   * @param includeFinance `true` para ADMIN (receita, comparativo, Δ e auditoria); `false` devolve
   *   zeros e `revenueMonthDeltaPct: null`, mantendo `period`/`comparison` resolvidos.
   * @returns Snapshot congelado do dashboard (inclui o contrato `DashboardMonthlyRevenue`).
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const snapshot = await repo.getDashboardSnapshot(new Date("2026-12-15T12:00:00.000Z"), true);
   * snapshot.period.from; // "2026-12-01T00:00:00.000Z"
   */
  async getDashboardSnapshot(now: Date, includeFinance: boolean): Promise<AdminDashboardSnapshot> {
    const { current, comparison } = resolveReportPeriods({ preset: "current_month" }, now);

    const [
      paidOrdersRows,
      studentsRows,
      pendingSubsRows,
      flaggedCommentsRows,
      upcomingBookingsRows,
      upcomingBookingsList,
      postsRows,
      freeRows,
      mediaRows,
      contactsRows,
      logs,
    ] = await Promise.all([
      includeFinance
        ? this.db()
            .select({
              revenue: sql<string>`COALESCE(SUM(${orders.totalCents}) FILTER (WHERE ${orders.paidAt} >= ${current.from} AND ${orders.paidAt} <= ${current.to}), 0)::bigint`,
              previousRevenue: sql<string>`COALESCE(SUM(${orders.totalCents}) FILTER (WHERE ${orders.paidAt} >= ${comparison.from} AND ${orders.paidAt} <= ${comparison.to}), 0)::bigint`,
              count: sql<number>`COUNT(*) FILTER (WHERE ${orders.paidAt} >= ${current.from} AND ${orders.paidAt} <= ${current.to})::int`,
            })
            .from(orders)
            .where(
              and(
                eq(orders.status, "PAID"),
                gte(orders.paidAt, comparison.from),
                lte(orders.paidAt, current.to),
              ),
            )
        : Promise.resolve([{ revenue: 0, previousRevenue: 0, count: 0 }]),
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(users)
        .where(and(eq(users.role, "STUDENT"), isNull(users.anonymizedAt))),
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(assignmentSubmissions)
        .where(inArray(assignmentSubmissions.status, ["SUBMITTED", "IN_REVIEW"])),
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(lessonComments)
        .where(eq(lessonComments.status, "FLAGGED")),
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(privateLessonBookings)
        .where(
          and(
            eq(privateLessonBookings.status, "CONFIRMED"),
            gte(privateLessonBookings.startsAt, now),
          ),
        ),
      includeFinance
        ? this.db()
            .select({
              id: privateLessonBookings.id,
              studentName: users.name,
              discipline: privateLessonBookings.discipline,
              startsAt: privateLessonBookings.startsAt,
              endsAt: privateLessonBookings.endsAt,
              meetingJoinUrl: privateLessonBookings.meetingJoinUrl,
            })
            .from(privateLessonBookings)
            .innerJoin(users, eq(users.id, privateLessonBookings.studentUserId))
            .where(
              and(
                eq(privateLessonBookings.status, "CONFIRMED"),
                gte(privateLessonBookings.startsAt, now),
              ),
            )
            .orderBy(asc(privateLessonBookings.startsAt))
            .limit(3)
        : Promise.resolve([]),
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(blogPosts)
        .where(and(eq(blogPosts.status, "PUBLISHED"), isNull(blogPosts.deletedAt))),
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(freeResources)
        .where(and(eq(freeResources.status, "PUBLISHED"), isNull(freeResources.deletedAt))),
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(mediaAssets)
        .where(isNull(mediaAssets.deletedAt)),
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(contactMessages)
        .where(isNull(contactMessages.readAt)),
      includeFinance ? this.listAuditLogs({ pageSize: 12 }).then((pageResult) => pageResult.items) : Promise.resolve([]),
    ]);

    const revenueMonthCents = Number(paidOrdersRows[0]?.revenue ?? 0);
    const revenuePreviousMonthCents = Number(paidOrdersRows[0]?.previousRevenue ?? 0);

    return Object.freeze({
      ...buildDashboardMonthlyRevenue(revenueMonthCents, revenuePreviousMonthCents, now),
      paidOrdersMonthCount: Number(paidOrdersRows[0]?.count ?? 0),
      activeStudentsCount: Number(studentsRows[0]?.count ?? 0),
      pendingSubmissionsCount: Number(pendingSubsRows[0]?.count ?? 0),
      flaggedCommentsCount: Number(flaggedCommentsRows[0]?.count ?? 0),
      upcomingBookingsCount: Number(upcomingBookingsRows[0]?.count ?? 0),
      upcomingBookings: Object.freeze(
        upcomingBookingsList.map((row) =>
          Object.freeze({
            id: row.id,
            studentName: row.studentName,
            discipline: row.discipline,
            startsAt: row.startsAt.toISOString(),
            endsAt: row.endsAt.toISOString(),
            meetingJoinUrl: row.meetingJoinUrl,
          }),
        ),
      ),
      publishedPostsCount: Number(postsRows[0]?.count ?? 0),
      freeResourcesCount: Number(freeRows[0]?.count ?? 0),
      mediaAssetsCount: Number(mediaRows[0]?.count ?? 0),
      contactMessagesCount: Number(contactsRows[0]?.count ?? 0),
      recentAuditLogs: logs,
    });
  }

  // ==========================================================================
  // Blog Bilíngue + Sync com `rag_documents`
  // ==========================================================================

  async listBlogPosts(includeDeleted = false): Promise<readonly AdminBlogPostRecord[]> {
    const postRows = includeDeleted
      ? await this.db().select().from(blogPosts).orderBy(desc(blogPosts.updatedAt))
      : await this.db()
          .select()
          .from(blogPosts)
          .where(isNull(blogPosts.deletedAt))
          .orderBy(desc(blogPosts.updatedAt));

    if (postRows.length === 0) return [];
    const postIds = postRows.map((p) => p.id);

    const [trRows, ragRows, catLinks, tagLinks] = await Promise.all([
      this.db()
        .select()
        .from(blogPostTranslations)
        .where(inArray(blogPostTranslations.postId, postIds)),
      this.db()
        .select({
          sourceRefId: ragDocuments.sourceRefId,
          isEnabled: ragDocuments.isEnabled,
        })
        .from(ragDocuments)
        .where(
          and(
            eq(ragDocuments.sourceType, "MANUAL_NOTE"),
            inArray(ragDocuments.sourceRefId, postIds),
          ),
        ),
      this.db()
        .select()
        .from(entityCategories)
        .where(
          and(
            eq(entityCategories.entityType, "BLOG_POST"),
            inArray(entityCategories.entityId, postIds),
          ),
        ),
      this.db()
        .select()
        .from(entityTags)
        .where(
          and(
            eq(entityTags.entityType, "BLOG_POST"),
            inArray(entityTags.entityId, postIds),
          ),
        ),
    ]);

    const catByPost = new Map<string, string[]>();
    for (const c of catLinks) {
      const list = catByPost.get(c.entityId) ?? [];
      list.push(c.categoryId);
      catByPost.set(c.entityId, list);
    }
    const tagByPost = new Map<string, string[]>();
    for (const tg of tagLinks) {
      const list = tagByPost.get(tg.entityId) ?? [];
      list.push(tg.tagId);
      tagByPost.set(tg.entityId, list);
    }

    const ragMap = new Map<string, boolean>();
    for (const r of ragRows) {
      if (r.sourceRefId) ragMap.set(r.sourceRefId, r.isEnabled);
    }

    const trByPost = new Map<string, (typeof trRows)[number][]>();
    for (const tr of trRows) {
      const list = trByPost.get(tr.postId) ?? [];
      list.push(tr);
      trByPost.set(tr.postId, list);
    }

    return postRows.map((p) => {
      const trs = trByPost.get(p.id) ?? [];
      const pt = trs.find((t) => t.locale === "pt");
      const it = trs.find((t) => t.locale === "it");

      return Object.freeze({
        id: p.id,
        discipline: p.discipline,
        disciplineId: p.disciplineId,
        status: p.status,
        isFreeArea: p.isFreeArea,
        freeAccessGate: p.freeAccessGate,
        coverImagePath: p.coverImagePath,
        readingMinutes: p.readingMinutes,
        publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
        updatedAt: p.updatedAt.toISOString(),
        deletedAt: p.deletedAt ? p.deletedAt.toISOString() : null,
        indexInTutor: ragMap.get(p.id) ?? false,
        categoryIds: catByPost.get(p.id) ?? [],
        tagIds: tagByPost.get(p.id) ?? [],
        translations: {
          ...(pt
            ? {
                pt: {
                  slug: pt.slug,
                  title: pt.title,
                  excerpt: pt.excerpt,
                  content: pt.contentJson as unknown as readonly EditorialBlock[],
                  richContent: pt.richContentJson ?? null,
                  seoTitle: pt.seoTitle,
                  seoDescription: pt.seoDescription,
                },
              }
            : {}),
          ...(it
            ? {
                it: {
                  slug: it.slug,
                  title: it.title,
                  excerpt: it.excerpt,
                  content: it.contentJson as unknown as readonly EditorialBlock[],
                  richContent: it.richContentJson ?? null,
                  seoTitle: it.seoTitle,
                  seoDescription: it.seoDescription,
                },
              }
            : {}),
        },
      });
    });
  }

  async upsertBlogPost(input: UpsertBlogPostRepoInput): Promise<Result<AdminBlogPostRecord, AppError>> {
    try {
      await this.db().transaction(async (tx) => {
        const existingRows = await tx
          .select({ id: blogPosts.id, publishedAt: blogPosts.publishedAt })
          .from(blogPosts)
          .where(eq(blogPosts.id, input.id))
          .limit(1);

        const publishedAt =
          input.status === "PUBLISHED"
            ? (existingRows[0]?.publishedAt ?? input.now)
            : (existingRows[0]?.publishedAt ?? null);

        if (existingRows.length === 0) {
          await tx.insert(blogPosts).values({
            id: input.id,
            discipline: input.discipline,
            disciplineId: input.disciplineId ?? null,
            status: input.status,
            isFreeArea: input.isFreeArea ?? false,
            freeAccessGate: input.freeAccessGate ?? "PUBLIC",
            coverImagePath: input.coverImagePath,
            readingMinutes: input.readingMinutes,
            authorUserId: input.authorUserId,
            publishedAt,
            createdAt: input.now,
            updatedAt: input.now,
          });
        } else {
          await tx
            .update(blogPosts)
            .set({
              discipline: input.discipline,
              ...(input.disciplineId !== undefined ? { disciplineId: input.disciplineId } : {}),
              status: input.status,
              ...(input.isFreeArea !== undefined ? { isFreeArea: input.isFreeArea } : {}),
              ...(input.freeAccessGate !== undefined ? { freeAccessGate: input.freeAccessGate } : {}),
              coverImagePath: input.coverImagePath,
              readingMinutes: input.readingMinutes,
              publishedAt,
              updatedAt: input.now,
            })
            .where(eq(blogPosts.id, input.id));
        }

        for (const [locale, tr] of [
          ["pt", input.pt],
          ["it", input.it],
        ] as const) {
          if (!tr) continue;
          const existingTr = await tx
            .select({ id: blogPostTranslations.id })
            .from(blogPostTranslations)
            .where(
              and(
                eq(blogPostTranslations.postId, input.id),
                eq(blogPostTranslations.locale, locale),
              ),
            )
            .limit(1);

          if (existingTr.length === 0) {
            await tx.insert(blogPostTranslations).values({
              id: generateUuidV7(input.now.getTime()),
              postId: input.id,
              locale,
              slug: tr.slug,
              title: tr.title,
              excerpt: tr.excerpt,
              contentJson: tr.content as unknown as readonly Record<string, unknown>[],
              richContentJson: tr.richContent ?? null,
              seoTitle: tr.seoTitle,
              seoDescription: tr.seoDescription,
              createdAt: input.now,
              updatedAt: input.now,
            });
          } else {
            await tx
              .update(blogPostTranslations)
              .set({
                slug: tr.slug,
                title: tr.title,
                excerpt: tr.excerpt,
                contentJson: tr.content as unknown as readonly Record<string, unknown>[],
                ...(tr.richContent !== undefined ? { richContentJson: tr.richContent } : {}),
                seoTitle: tr.seoTitle,
                seoDescription: tr.seoDescription,
                updatedAt: input.now,
              })
              .where(eq(blogPostTranslations.id, existingTr[0]!.id));
          }
        }

        if (input.categoryIds) {
          await tx
            .delete(entityCategories)
            .where(
              and(
                eq(entityCategories.entityType, "BLOG_POST"),
                eq(entityCategories.entityId, input.id),
              ),
            );
          const uniqueCats = [...new Set(input.categoryIds)];
          if (uniqueCats.length > 0) {
            await tx
              .insert(entityCategories)
              .values(
                uniqueCats.map((categoryId) => ({
                  entityType: "BLOG_POST" as const,
                  entityId: input.id,
                  categoryId,
                })),
              )
              .onConflictDoNothing();
          }
        }

        if (input.tagIds) {
          await tx
            .delete(entityTags)
            .where(
              and(
                eq(entityTags.entityType, "BLOG_POST"),
                eq(entityTags.entityId, input.id),
              ),
            );
          const uniqueTags = [...new Set(input.tagIds)];
          if (uniqueTags.length > 0) {
            await tx
              .insert(entityTags)
              .values(
                uniqueTags.map((tagId) => ({
                  entityType: "BLOG_POST" as const,
                  entityId: input.id,
                  tagId,
                })),
              )
              .onConflictDoNothing();
          }
        }

        // Sincroniza toggle de inclusão na base de estudos do Tutor IA (ADR-0004)
        const existingRag = await tx
          .select({ id: ragDocuments.id })
          .from(ragDocuments)
          .where(
            and(
              eq(ragDocuments.sourceType, "MANUAL_NOTE"),
              eq(ragDocuments.sourceRefId, input.id),
            ),
          )
          .limit(1);

        const ragDiscipline =
          input.discipline === "PORTUGUESE" ? "PORTUGUESE" : "ITALIAN";

        if (input.indexInTutor && input.status === "PUBLISHED") {
          const contentHash = computeDocumentContentHash(input.ragMarkdown);
          if (existingRag.length === 0) {
            await tx.insert(ragDocuments).values({
              id: generateUuidV7(input.now.getTime()),
              title: `Blog · ${input.ragTitle}`,
              discipline: ragDiscipline,
              locale: input.ragLocale,
              scopeType: "GLOBAL_PAID",
              productId: null,
              sourceType: "MANUAL_NOTE",
              sourceRefId: input.id,
              rawContent: input.ragMarkdown,
              indexStatus: "PENDING",
              contentHash,
              isEnabled: true,
              createdAt: input.now,
              updatedAt: input.now,
            });
          } else {
            await tx
              .update(ragDocuments)
              .set({
                title: `Blog · ${input.ragTitle}`,
                discipline: ragDiscipline,
                locale: input.ragLocale,
                rawContent: input.ragMarkdown,
                contentHash,
                indexStatus: "PENDING",
                isEnabled: true,
                updatedAt: input.now,
              })
              .where(eq(ragDocuments.id, existingRag[0]!.id));
          }
        } else if (existingRag.length > 0) {
          await tx
            .update(ragDocuments)
            .set({ isEnabled: false, updatedAt: input.now })
            .where(eq(ragDocuments.id, existingRag[0]!.id));
        }
      });

      const list = await this.listBlogPosts();
      const saved = list.find((p) => p.id === input.id);
      if (!saved) {
        return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
      }
      return ok(saved);
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists"));
      }
      throw error;
    }
  }

  /**
   * Troca o status editorial de um artigo ativo e mantém o documento RAG coerente
   * (`is_enabled` = publicado). `published_at` é definido na primeira publicação e preservado
   * nas seguintes; artigo na Lixeira ou inexistente devolve `false`.
   *
   * @param postId Id do artigo.
   * @param status `PUBLISHED` ou `DRAFT`.
   * @param now Instante da alteração.
   * @returns `true` quando o artigo ativo existia e foi atualizado.
   * @throws Propaga erro de banco.
   * @example
   * await repo.updateBlogPostStatus(postId, "PUBLISHED", new Date());
   */
  async updateBlogPostStatus(
    postId: string,
    status: "PUBLISHED" | "DRAFT",
    now: Date,
  ): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const rows = await tx
        .select({ id: blogPosts.id, publishedAt: blogPosts.publishedAt })
        .from(blogPosts)
        .where(and(eq(blogPosts.id, postId), isNull(blogPosts.deletedAt)))
        .limit(1);
      const row = rows[0];
      if (!row) return false;

      const published = status === "PUBLISHED";
      await tx
        .update(blogPosts)
        .set({
          status,
          publishedAt: published ? (row.publishedAt ?? now) : row.publishedAt,
          updatedAt: now,
        })
        .where(eq(blogPosts.id, postId));

      await tx
        .update(ragDocuments)
        .set({ isEnabled: published, updatedAt: now })
        .where(
          and(
            eq(ragDocuments.sourceType, "MANUAL_NOTE"),
            eq(ragDocuments.sourceRefId, postId),
          ),
        );
      return true;
    });
  }

  async deleteBlogPost(postId: string, now = new Date()): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const existing = await tx
        .select({ id: blogPosts.id })
        .from(blogPosts)
        .where(and(eq(blogPosts.id, postId), isNull(blogPosts.deletedAt)))
        .limit(1);
      if (existing.length === 0) return false;

      await tx
        .update(ragDocuments)
        .set({ isEnabled: false, updatedAt: now })
        .where(eq(ragDocuments.sourceRefId, postId));

      const trs = await tx
        .select({ id: blogPostTranslations.id, slug: blogPostTranslations.slug })
        .from(blogPostTranslations)
        .where(eq(blogPostTranslations.postId, postId));
      for (const tr of trs) {
        await tx
          .update(blogPostTranslations)
          .set({ slug: tombstoneSlug(tr.slug, postId), updatedAt: now })
          .where(eq(blogPostTranslations.id, tr.id));
      }

      await tx
        .update(blogPosts)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(blogPosts.id, postId));
      return true;
    });
  }

  async restoreBlogPost(postId: string, now: Date): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const existing = await tx
        .select({ id: blogPosts.id })
        .from(blogPosts)
        .where(eq(blogPosts.id, postId))
        .limit(1);
      if (existing.length === 0) return false;

      const trs = await tx
        .select({
          id: blogPostTranslations.id,
          locale: blogPostTranslations.locale,
          slug: blogPostTranslations.slug,
        })
        .from(blogPostTranslations)
        .where(eq(blogPostTranslations.postId, postId));

      for (const tr of trs) {
        const baseSlug = restoreSlugCandidate(tr.slug, postId, false);
        const conflict = await tx
          .select({ id: blogPostTranslations.id })
          .from(blogPostTranslations)
          .where(
            and(
              eq(blogPostTranslations.locale, tr.locale),
              eq(blogPostTranslations.slug, baseSlug),
              ne(blogPostTranslations.postId, postId),
            ),
          )
          .limit(1);
        const finalSlug = restoreSlugCandidate(tr.slug, postId, conflict.length > 0);
        await tx
          .update(blogPostTranslations)
          .set({ slug: finalSlug, updatedAt: now })
          .where(eq(blogPostTranslations.id, tr.id));
      }

      await tx
        .update(blogPosts)
        .set({ deletedAt: null, updatedAt: now })
        .where(eq(blogPosts.id, postId));
      return true;
    });
  }

  // ==========================================================================
  // Páginas institucionais (ADR-0011 — item 2 do PO)
  // ==========================================================================

  private toInstitutionalPageRecord(
    row: typeof institutionalPages.$inferSelect,
    translations: readonly (typeof institutionalPageTranslations.$inferSelect)[],
  ): AdminInstitutionalPageRecord {
    const mapTranslation = (tr: typeof institutionalPageTranslations.$inferSelect) =>
      Object.freeze({
        title: tr.title,
        summary: tr.summary,
        richContent: tr.richContentJson ?? null,
        seoTitle: tr.seoTitle,
        seoDescription: tr.seoDescription,
      });
    const pt = translations.find((tr) => tr.locale === "pt");
    const it = translations.find((tr) => tr.locale === "it");

    return Object.freeze({
      id: row.id,
      slug: row.slug,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
      translations: Object.freeze({
        ...(pt ? { pt: mapTranslation(pt) } : {}),
        ...(it ? { it: mapTranslation(it) } : {}),
      }),
    });
  }

  private async findInstitutionalPageById(
    pageId: string,
  ): Promise<AdminInstitutionalPageRecord | null> {
    const rows = await this.db()
      .select()
      .from(institutionalPages)
      .where(eq(institutionalPages.id, pageId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const translations = await this.db()
      .select()
      .from(institutionalPageTranslations)
      .where(eq(institutionalPageTranslations.pageId, pageId));
    return this.toInstitutionalPageRecord(row, translations);
  }

  /**
   * Lista páginas institucionais paginadas, com busca por slug/título/resumo das traduções
   * e filtro de Lixeira (`includeDeleted`).
   *
   * @param query Busca (`search`), paginação (`page`/`pageSize`) e `includeDeleted`.
   * @returns Página de registros com as traduções PT/IT carregadas (2 queries, sem N+1).
   * @throws Propaga erro de banco.
   * @example
   * const page = await repo.listInstitutionalPages({ search: "imprensa", page: 1, pageSize: 10 });
   */
  async listInstitutionalPages(
    query: AdminInstitutionalPagesQuery = {},
  ): Promise<AdminPagedResult<AdminInstitutionalPageRecord>> {
    const pagination = normalizeAdminPagination(query);
    const search = normalizeSearchTerm(query.search);
    const pattern = search ? buildContainsPattern(search) : null;

    const conditions: SQL[] = [];
    if (query.deletedOnly) {
      conditions.push(isNotNull(institutionalPages.deletedAt));
    } else if (!query.includeDeleted) {
      conditions.push(isNull(institutionalPages.deletedAt));
    }
    if (pattern) {
      const searchClause = or(
        ilike(institutionalPages.slug, pattern),
        exists(
          this.db()
            .select({ id: institutionalPageTranslations.id })
            .from(institutionalPageTranslations)
            .where(
              and(
                eq(institutionalPageTranslations.pageId, institutionalPages.id),
                or(
                  ilike(institutionalPageTranslations.title, pattern),
                  ilike(institutionalPageTranslations.summary, pattern),
                ),
              ),
            ),
        ),
      );
      if (searchClause) conditions.push(searchClause);
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRows, rows] = await Promise.all([
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(institutionalPages)
        .where(where),
      this.db()
        .select()
        .from(institutionalPages)
        .where(where)
        .orderBy(desc(institutionalPages.updatedAt), desc(institutionalPages.id))
        .limit(pagination.pageSize)
        .offset(pagination.offset),
    ]);

    const pageIds = rows.map((row) => row.id);
    const translations =
      pageIds.length > 0
        ? await this.db()
            .select()
            .from(institutionalPageTranslations)
            .where(inArray(institutionalPageTranslations.pageId, pageIds))
        : [];

    const byPageId = new Map<string, (typeof translations)[number][]>();
    for (const tr of translations) {
      const list = byPageId.get(tr.pageId) ?? [];
      list.push(tr);
      byPageId.set(tr.pageId, list);
    }

    return Object.freeze({
      items: rows.map((row) => this.toInstitutionalPageRecord(row, byPageId.get(row.id) ?? [])),
      total: Number(countRows[0]?.count ?? 0),
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  }

  /**
   * Cria ou atualiza uma página institucional e suas traduções numa única transação
   * (`onConflictDoUpdate` em `(page_id, locale)`); slug duplicado → `err` 409.
   *
   * @param input Id, slug, status, traduções PT/IT opcionais e instante da operação.
   * @returns Registro persistido com as traduções.
   * @throws Propaga erro de banco que não seja violação de unicidade (23505).
   * @example
   * const res = await repo.upsertInstitutionalPage({ id, slug: "imprensa", status: "PUBLISHED", pt, now });
   */
  async upsertInstitutionalPage(
    input: UpsertInstitutionalPageRepoInput,
  ): Promise<Result<AdminInstitutionalPageRecord, AppError>> {
    try {
      await this.db().transaction(async (tx) => {
        const existing = await tx
          .select({ id: institutionalPages.id })
          .from(institutionalPages)
          .where(eq(institutionalPages.id, input.id))
          .limit(1);

        if (existing.length === 0) {
          await tx.insert(institutionalPages).values({
            id: input.id,
            slug: input.slug,
            status: input.status,
            createdAt: input.now,
            updatedAt: input.now,
          });
        } else {
          await tx
            .update(institutionalPages)
            .set({ slug: input.slug, status: input.status, updatedAt: input.now })
            .where(eq(institutionalPages.id, input.id));
        }

        for (const [locale, tr] of [
          ["pt", input.pt],
          ["it", input.it],
        ] as const) {
          if (!tr) continue;
          await tx
            .insert(institutionalPageTranslations)
            .values({
              id: generateUuidV7(input.now.getTime()),
              pageId: input.id,
              locale,
              title: tr.title,
              summary: tr.summary,
              richContentJson: tr.richContent ?? null,
              seoTitle: tr.seoTitle,
              seoDescription: tr.seoDescription,
            })
            .onConflictDoUpdate({
              target: [institutionalPageTranslations.pageId, institutionalPageTranslations.locale],
              set: {
                title: tr.title,
                summary: tr.summary,
                richContentJson: tr.richContent ?? null,
                seoTitle: tr.seoTitle,
                seoDescription: tr.seoDescription,
              },
            });
        }
      });

      const saved = await this.findInstitutionalPageById(input.id);
      if (!saved) {
        return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
      }
      return ok(saved);
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists"));
      }
      throw error;
    }
  }

  /**
   * Troca o status editorial de uma página institucional ativa (`deleted_at IS NULL`).
   *
   * @param pageId Id da página.
   * @param status `PUBLISHED` ou `DRAFT`.
   * @param now Instante da alteração.
   * @returns `true` quando a página ativa existia e foi atualizada.
   * @throws Propaga erro de banco.
   * @example
   * await repo.updateInstitutionalPageStatus(pageId, "PUBLISHED", new Date());
   */
  async updateInstitutionalPageStatus(
    pageId: string,
    status: "PUBLISHED" | "DRAFT",
    now: Date,
  ): Promise<boolean> {
    const rows = await this.db()
      .update(institutionalPages)
      .set({ status, updatedAt: now })
      .where(and(eq(institutionalPages.id, pageId), isNull(institutionalPages.deletedAt)))
      .returning({ id: institutionalPages.id });
    return rows.length > 0;
  }

  /**
   * Exclui logicamente uma página institucional: aplica sufixo `--del-<id>` ao slug (libera
   * o endereço original para reuso) e grava `deleted_at`.
   *
   * @param pageId Id da página.
   * @param now Instante do soft delete.
   * @returns `true` quando a página existia e não estava excluída.
   * @throws Propaga erro de banco.
   * @example
   * const ok = await repo.deleteInstitutionalPage(pageId, new Date());
   */
  async deleteInstitutionalPage(pageId: string, now = new Date()): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const existing = await tx
        .select({ id: institutionalPages.id, slug: institutionalPages.slug })
        .from(institutionalPages)
        .where(and(eq(institutionalPages.id, pageId), isNull(institutionalPages.deletedAt)))
        .limit(1);
      const row = existing[0];
      if (!row) return false;

      await tx
        .update(institutionalPages)
        .set({ slug: tombstoneSlug(row.slug, pageId), deletedAt: now, updatedAt: now })
        .where(eq(institutionalPages.id, pageId));
      return true;
    });
  }

  /**
   * Restaura uma página institucional da Lixeira: remove `deleted_at` e devolve o slug
   * original (ou variante `-restaurado-<id>` quando o endereço já foi reutilizado).
   *
   * @param pageId Id da página.
   * @param now Instante da restauração.
   * @returns `true` quando a página existia.
   * @throws Propaga erro de banco.
   * @example
   * const ok = await repo.restoreInstitutionalPage(pageId, new Date());
   */
  async restoreInstitutionalPage(pageId: string, now: Date): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const existing = await tx
        .select({ id: institutionalPages.id, slug: institutionalPages.slug })
        .from(institutionalPages)
        .where(eq(institutionalPages.id, pageId))
        .limit(1);
      const row = existing[0];
      if (!row) return false;

      const baseSlug = restoreSlugCandidate(row.slug, pageId, false);
      const conflict = await tx
        .select({ id: institutionalPages.id })
        .from(institutionalPages)
        .where(and(eq(institutionalPages.slug, baseSlug), ne(institutionalPages.id, pageId)))
        .limit(1);
      const finalSlug = restoreSlugCandidate(row.slug, pageId, conflict.length > 0);

      await tx
        .update(institutionalPages)
        .set({ slug: finalSlug, deletedAt: null, updatedAt: now })
        .where(eq(institutionalPages.id, pageId));
      return true;
    });
  }

  // ==========================================================================
  // Textos da UI e menus (ADR-0011 — item 3 do PO)
  // ==========================================================================

  /**
   * Lista todos os overrides de textos da UI (`site_texts`) em uma única query.
   *
   * @returns Pares `(key, locale, value)` persistidos; lista vazia quando não há overrides.
   * @throws Propaga erro de banco.
   * @example
   * const overrides = await repo.listSiteTextOverrides();
   */
  async listSiteTextOverrides(): Promise<readonly AdminSiteTextOverrideRecord[]> {
    const rows = await this.db()
      .select({ key: siteTexts.key, locale: siteTexts.locale, value: siteTexts.value })
      .from(siteTexts);
    return rows.map((row) => ({
      key: row.key,
      locale: row.locale,
      value: row.value,
    }));
  }

  /**
   * Aplica o lote de alterações de textos da UI numa única transação: upsert do override
   * (`value !== null`) ou remoção da linha (`value === null` → volta ao default).
   *
   * @param changes Alterações validadas pelo serviço (chave existente + locale).
   * @param adminUserId Id do administrador que assinou a alteração (`updated_by_user_id`).
   * @param now Instante da gravação.
   * @returns Contagem real de overrides gravados (`updated`) e removidos (`removed`).
   * @throws Propaga erro de banco (rollback completo da transação).
   * @example
   * await repo.applySiteTextChanges([{ key: "nav.catalog", locale: "pt", value: "Cursos" }], adminId, new Date());
   */
  async applySiteTextChanges(
    changes: readonly AdminSiteTextChange[],
    adminUserId: string,
    now: Date,
  ): Promise<AdminSiteTextsSaveResult> {
    return this.db().transaction(async (tx) => {
      let updated = 0;
      let removed = 0;
      for (const change of changes) {
        if (change.value === null) {
          const deleted = await tx
            .delete(siteTexts)
            .where(and(eq(siteTexts.key, change.key), eq(siteTexts.locale, change.locale)))
            .returning({ key: siteTexts.key });
          removed += deleted.length;
          continue;
        }
        await tx
          .insert(siteTexts)
          .values({
            key: change.key,
            locale: change.locale,
            value: change.value,
            updatedByUserId: adminUserId,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [siteTexts.key, siteTexts.locale],
            set: { value: change.value, updatedByUserId: adminUserId, updatedAt: now },
          });
        updated += 1;
      }
      return { updated, removed };
    });
  }

  /**
   * Lista os itens de menu (cabeçalho/rodapé) ordenados por posição e criação.
   *
   * @returns Itens de `navigation_items` (visíveis e ocultos) prontos para o Estúdio.
   * @throws Propaga erro de banco.
   * @example
   * const items = await repo.listNavigationItems();
   */
  async listNavigationItems(): Promise<readonly AdminNavigationItemRecord[]> {
    const rows = await this.db()
      .select()
      .from(navigationItems)
      .orderBy(asc(navigationItems.position), asc(navigationItems.createdAt));
    return rows.map((row) => ({
      id: row.id,
      href: row.href,
      labelPt: row.labelPt,
      labelIt: row.labelIt,
      position: row.position,
      isVisible: row.isVisible,
      showInHeader: row.showInHeader,
      showInFooter: row.showInFooter,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  /**
   * Cria ou atualiza um item de menu (upsert por `id` — PK da tabela).
   *
   * @param input Id, destino seguro, rótulos PT/IT, posição, visibilidade e flags de exibição.
   * @returns Registro persistido com os timestamps do banco.
   * @throws Propaga erro de banco.
   * @example
   * const item = await repo.upsertNavigationItem({ id, href: "/cursos", labelPt: "Cursos", labelIt: "Corsi", position: 1, isVisible: true, showInHeader: true, showInFooter: false, now: new Date() });
   */
  async upsertNavigationItem(input: {
    readonly id: string;
    readonly href: string;
    readonly labelPt: string;
    readonly labelIt: string;
    readonly position: number;
    readonly isVisible: boolean;
    readonly showInHeader: boolean;
    readonly showInFooter: boolean;
    readonly now: Date;
  }): Promise<AdminNavigationItemRecord> {
    const [row] = await this.db()
      .insert(navigationItems)
      .values({
        id: input.id,
        href: input.href,
        labelPt: input.labelPt,
        labelIt: input.labelIt,
        position: input.position,
        isVisible: input.isVisible,
        showInHeader: input.showInHeader,
        showInFooter: input.showInFooter,
        createdAt: input.now,
        updatedAt: input.now,
      })
      .onConflictDoUpdate({
        target: navigationItems.id,
        set: {
          href: input.href,
          labelPt: input.labelPt,
          labelIt: input.labelIt,
          position: input.position,
          isVisible: input.isVisible,
          showInHeader: input.showInHeader,
          showInFooter: input.showInFooter,
          updatedAt: input.now,
        },
      })
      .returning();
    if (!row) throw new Error("navigation_items.upsert sem linha retornada");
    return {
      id: row.id,
      href: row.href,
      labelPt: row.labelPt,
      labelIt: row.labelIt,
      position: row.position,
      isVisible: row.isVisible,
      showInHeader: row.showInHeader,
      showInFooter: row.showInFooter,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /**
   * Remove fisicamente um item de menu (a tabela não usa soft delete — o item deixa de
   * existir no menu público imediatamente).
   *
   * @param itemId Id do item (UUID).
   * @returns `true` quando o item existia e foi removido.
   * @throws Propaga erro de banco.
   * @example
   * const deleted = await repo.deleteNavigationItem(itemId);
   */
  async deleteNavigationItem(itemId: string): Promise<boolean> {
    const deleted = await this.db()
      .delete(navigationItems)
      .where(eq(navigationItems.id, itemId))
      .returning({ id: navigationItems.id });
    return deleted.length > 0;
  }

  // ==========================================================================
  // Área Gratuita
  // ==========================================================================

  async listFreeResources(includeDeleted = false): Promise<readonly AdminFreeResourceRecord[]> {
    const rows = includeDeleted
      ? await this.db().select().from(freeResources).orderBy(desc(freeResources.updatedAt))
      : await this.db()
          .select()
          .from(freeResources)
          .where(isNull(freeResources.deletedAt))
          .orderBy(desc(freeResources.updatedAt));
    if (rows.length === 0) return [];

    const trRows = await this.db()
      .select()
      .from(freeResourceTranslations)
      .where(inArray(freeResourceTranslations.resourceId, rows.map((r) => r.id)));

    const trByRes = new Map<string, (typeof trRows)[number][]>();
    for (const tr of trRows) {
      const list = trByRes.get(tr.resourceId) ?? [];
      list.push(tr);
      trByRes.set(tr.resourceId, list);
    }

    return rows.map((r) => {
      const trs = trByRes.get(r.id) ?? [];
      const pt = trs.find((t) => t.locale === "pt");
      const it = trs.find((t) => t.locale === "it");

      return Object.freeze({
        id: r.id,
        discipline: r.discipline,
        levelLabel: r.levelLabel,
        resourceType: r.resourceType,
        accessGate: r.accessGate,
        status: r.status,
        coverImagePath: r.coverImagePath,
        videoProvider: r.videoProvider,
        videoExternalId: r.videoExternalId,
        durationLabel: r.durationLabel,
        r2ObjectKey: r.r2ObjectKey,
        downloadFileName: r.downloadFileName,
        downloadCount: r.downloadCount,
        translations: {
          ...(pt ? { pt: { slug: pt.slug, title: pt.title, summary: pt.summary } } : {}),
          ...(it ? { it: { slug: it.slug, title: it.title, summary: it.summary } } : {}),
        },
      });
    });
  }

  async upsertFreeResource(
    input: UpsertFreeResourceRepoInput,
  ): Promise<Result<AdminFreeResourceRecord, AppError>> {
    try {
      await this.db().transaction(async (tx) => {
        const existingRows = await tx
          .select({ id: freeResources.id, publishedAt: freeResources.publishedAt })
          .from(freeResources)
          .where(eq(freeResources.id, input.id))
          .limit(1);

        const publishedAt =
          input.status === "PUBLISHED"
            ? (existingRows[0]?.publishedAt ?? input.now)
            : (existingRows[0]?.publishedAt ?? null);

        if (existingRows.length === 0) {
          await tx.insert(freeResources).values({
            id: input.id,
            discipline: input.discipline,
            levelLabel: input.levelLabel,
            resourceType: input.resourceType,
            accessGate: input.accessGate,
            status: input.status,
            coverImagePath: input.coverImagePath,
            videoProvider: input.videoProvider,
            videoExternalId: input.videoExternalId,
            durationLabel: input.durationLabel,
            r2ObjectKey: input.r2ObjectKey,
            downloadFileName: input.downloadFileName,
            publishedAt,
            createdAt: input.now,
            updatedAt: input.now,
          });
        } else {
          await tx
            .update(freeResources)
            .set({
              discipline: input.discipline,
              levelLabel: input.levelLabel,
              resourceType: input.resourceType,
              accessGate: input.accessGate,
              status: input.status,
              coverImagePath: input.coverImagePath,
              videoProvider: input.videoProvider,
              videoExternalId: input.videoExternalId,
              durationLabel: input.durationLabel,
              publishedAt,
              updatedAt: input.now,
            })
            .where(eq(freeResources.id, input.id));
        }

        for (const [locale, tr] of [
          ["pt", input.pt],
          ["it", input.it],
        ] as const) {
          if (!tr) continue;
          const existingTr = await tx
            .select({ id: freeResourceTranslations.id })
            .from(freeResourceTranslations)
            .where(
              and(
                eq(freeResourceTranslations.resourceId, input.id),
                eq(freeResourceTranslations.locale, locale),
              ),
            )
            .limit(1);

          if (existingTr.length === 0) {
            await tx.insert(freeResourceTranslations).values({
              id: generateUuidV7(input.now.getTime()),
              resourceId: input.id,
              locale,
              slug: tr.slug,
              title: tr.title,
              summary: tr.summary,
              createdAt: input.now,
              updatedAt: input.now,
            });
          } else {
            await tx
              .update(freeResourceTranslations)
              .set({
                slug: tr.slug,
                title: tr.title,
                summary: tr.summary,
                updatedAt: input.now,
              })
              .where(eq(freeResourceTranslations.id, existingTr[0]!.id));
          }
        }
      });

      const list = await this.listFreeResources();
      const saved = list.find((r) => r.id === input.id);
      if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
      return ok(saved);
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists"));
      }
      throw error;
    }
  }

  async deleteFreeResource(resourceId: string, now = new Date()): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const existing = await tx
        .select({ id: freeResources.id })
        .from(freeResources)
        .where(and(eq(freeResources.id, resourceId), isNull(freeResources.deletedAt)))
        .limit(1);
      if (existing.length === 0) return false;

      const trs = await tx
        .select({ id: freeResourceTranslations.id, slug: freeResourceTranslations.slug })
        .from(freeResourceTranslations)
        .where(eq(freeResourceTranslations.resourceId, resourceId));
      for (const tr of trs) {
        await tx
          .update(freeResourceTranslations)
          .set({ slug: tombstoneSlug(tr.slug, resourceId), updatedAt: now })
          .where(eq(freeResourceTranslations.id, tr.id));
      }

      await tx
        .update(freeResources)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(freeResources.id, resourceId));
      return true;
    });
  }

  async restoreFreeResource(resourceId: string, now: Date): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const existing = await tx
        .select({ id: freeResources.id })
        .from(freeResources)
        .where(eq(freeResources.id, resourceId))
        .limit(1);
      if (existing.length === 0) return false;

      const trs = await tx
        .select({
          id: freeResourceTranslations.id,
          locale: freeResourceTranslations.locale,
          slug: freeResourceTranslations.slug,
        })
        .from(freeResourceTranslations)
        .where(eq(freeResourceTranslations.resourceId, resourceId));
      for (const tr of trs) {
        const baseSlug = restoreSlugCandidate(tr.slug, resourceId, false);
        const conflict = await tx
          .select({ id: freeResourceTranslations.id })
          .from(freeResourceTranslations)
          .where(
            and(
              eq(freeResourceTranslations.locale, tr.locale),
              eq(freeResourceTranslations.slug, baseSlug),
              ne(freeResourceTranslations.resourceId, resourceId),
            ),
          )
          .limit(1);
        const finalSlug = restoreSlugCandidate(tr.slug, resourceId, conflict.length > 0);
        await tx
          .update(freeResourceTranslations)
          .set({ slug: finalSlug, updatedAt: now })
          .where(eq(freeResourceTranslations.id, tr.id));
      }

      await tx
        .update(freeResources)
        .set({ deletedAt: null, updatedAt: now })
        .where(eq(freeResources.id, resourceId));
      return true;
    });
  }

  // ==========================================================================
  // Biblioteca de Mídia (`media_assets`) — Soft delete preserva arquivo no R2
  // ==========================================================================

  async listMediaAssets(limit = 60, includeDeleted = false): Promise<readonly MediaAssetRecord[]> {
    const safeLimit = Math.max(1, Math.min(limit, 120));
    const rows = includeDeleted
      ? await this.db().select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt)).limit(safeLimit)
      : await this.db()
          .select()
          .from(mediaAssets)
          .where(isNull(mediaAssets.deletedAt))
          .orderBy(desc(mediaAssets.createdAt))
          .limit(safeLimit);
    return rows.map(mapMediaAsset);
  }

  async findMediaAssetById(assetId: string): Promise<MediaAssetRecord | null> {
    const rows = await this.db()
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.id, assetId))
      .limit(1);
    return rows[0] ? mapMediaAsset(rows[0]) : null;
  }

  /**
   * Verifica, em uma única consulta, se o asset é referenciado por conteúdo publicado:
   * capa/corpo (`content_json`/`rich_content_json`) de blog, capa de recurso gratuito legado,
   * material de apoio (`media_asset_id`, capa ou corpo), capa de produto ou mídia de questão
   * ligada a avaliação publicada. Conteúdo `DRAFT` ou soft-deleted não conta.
   *
   * @param assetId UUID do asset.
   * @returns `true` apenas se existir pelo menos um conteúdo publicado ativo referenciando o asset.
   * @example
   * await repo.isMediaAssetReferencedByPublishedContent(assetId); // true | false
   */
  async isMediaAssetReferencedByPublishedContent(assetId: string): Promise<boolean> {
    const publicUrl = `/api/media/${assetId}`;
    const marker = `%${publicUrl}%`;
    const result = await this.db().execute<{ found: boolean }>(sql`
      SELECT (
        EXISTS (
          SELECT 1 FROM blog_posts bp
          WHERE bp.status = 'PUBLISHED' AND bp.deleted_at IS NULL
            AND (
              bp.cover_image_path = ${publicUrl}
              OR EXISTS (
                SELECT 1 FROM blog_post_translations t
                WHERE t.post_id = bp.id
                  AND (
                    t.content_json::text LIKE ${marker}
                    OR COALESCE(t.rich_content_json::text, '') LIKE ${marker}
                  )
              )
            )
        )
        OR EXISTS (
          SELECT 1 FROM free_resources fr
          WHERE fr.status = 'PUBLISHED' AND fr.deleted_at IS NULL
            AND fr.cover_image_path = ${publicUrl}
        )
        OR EXISTS (
          SELECT 1 FROM support_materials sm
          WHERE sm.status = 'PUBLISHED' AND sm.deleted_at IS NULL
            AND (
              sm.media_asset_id = ${assetId}::uuid
              OR sm.cover_image_path = ${publicUrl}
              OR EXISTS (
                SELECT 1 FROM support_material_translations t
                WHERE t.material_id = sm.id
                  AND COALESCE(t.rich_content_json::text, '') LIKE ${marker}
              )
            )
        )
        OR EXISTS (
          SELECT 1 FROM products p
          WHERE p.status = 'PUBLISHED' AND p.deleted_at IS NULL
            AND p.cover_image_path = ${publicUrl}
        )
        OR EXISTS (
          SELECT 1
          FROM question_bank_media qm
          JOIN question_bank_items q ON q.id = qm.question_id
          JOIN assessment_items ai ON ai.question_id = q.id
          JOIN assessments a ON a.id = ai.assessment_id
          WHERE qm.media_asset_id = ${assetId}::uuid
            AND q.is_active = true AND q.deleted_at IS NULL
            AND a.status = 'PUBLISHED' AND a.deleted_at IS NULL
        )
        OR (
          EXISTS (
            SELECT 1 FROM assessments ra
            WHERE ra.status = 'PUBLISHED' AND ra.deleted_at IS NULL
              AND ra.selection_mode = 'RANDOM_PER_ATTEMPT'
          )
          AND EXISTS (
            SELECT 1
            FROM question_bank_media qm
            JOIN question_bank_items q ON q.id = qm.question_id
            WHERE qm.media_asset_id = ${assetId}::uuid
              AND q.is_active = true AND q.deleted_at IS NULL
          )
        )
        OR EXISTS (
          SELECT 1 FROM site_settings ss
          WHERE ss.key = 'ui_theme'
            AND (
              ss.value_json->'brand'->>'logoLightAssetId' = ${assetId}
              OR ss.value_json->'brand'->>'logoDarkAssetId' = ${assetId}
              OR ss.value_json->'brand'->>'faviconAssetId' = ${assetId}
            )
        )
      ) AS found
    `);
    return result.rows[0]?.found === true;
  }

  async createMediaAsset(input: {
    readonly id: string;
    readonly kind: MediaAssetKind;
    readonly sourceProvider: MediaSourceProvider;
    readonly externalId: string | null;
    readonly r2ObjectKey: string;
    readonly fileName: string;
    readonly mimeType: string;
    readonly fileSizeBytes: number;
    readonly width: number | null;
    readonly height: number | null;
    readonly altPt: string;
    readonly altIt: string | null;
    readonly authorName: string | null;
    readonly authorUrl: string | null;
    readonly licenseLabel: string | null;
    readonly uploadedByUserId: string;
    readonly now: Date;
  }): Promise<MediaAssetRecord> {
    const [row] = await this.db()
      .insert(mediaAssets)
      .values({
        id: input.id,
        kind: input.kind,
        sourceProvider: input.sourceProvider,
        externalId: input.externalId,
        r2ObjectKey: input.r2ObjectKey,
        fileName: input.fileName,
        mimeType: input.mimeType,
        fileSizeBytes: input.fileSizeBytes,
        width: input.width,
        height: input.height,
        altPt: input.altPt,
        altIt: input.altIt,
        authorName: input.authorName,
        authorUrl: input.authorUrl,
        licenseLabel: input.licenseLabel,
        uploadedByUserId: input.uploadedByUserId,
        createdAt: input.now,
      })
      .returning();

    return mapMediaAsset(row!);
  }

  async deleteMediaAsset(assetId: string, now = new Date()): Promise<MediaAssetRecord | null> {
    const rows = await this.db()
      .update(mediaAssets)
      .set({ deletedAt: now })
      .where(and(eq(mediaAssets.id, assetId), isNull(mediaAssets.deletedAt)))
      .returning();
    return rows[0] ? mapMediaAsset(rows[0]) : null;
  }

  async restoreMediaAsset(assetId: string): Promise<boolean> {
    const rows = await this.db()
      .update(mediaAssets)
      .set({ deletedAt: null })
      .where(eq(mediaAssets.id, assetId))
      .returning({ id: mediaAssets.id });
    return rows.length > 0;
  }

  // ==========================================================================
  // Catálogo / Cursos / Módulos / Aulas / Turmas
  // ==========================================================================

  async listProductsAndCourses(
    includeDeleted = false,
  ): Promise<readonly AdminProductCourseSummary[]> {
    const prodRows = includeDeleted
      ? await this.db().select().from(products).orderBy(asc(products.position))
      : await this.db()
          .select()
          .from(products)
          .where(isNull(products.deletedAt))
          .orderBy(asc(products.position));
    if (prodRows.length === 0) return [];
    const productIds = prodRows.map((p) => p.id);

    const [prodTrRows, courseRows, cohortRows] = await Promise.all([
      this.db()
        .select()
        .from(productTranslations)
        .where(inArray(productTranslations.productId, productIds)),
      this.db().select().from(courses).where(inArray(courses.productId, productIds)),
      this.db().select().from(cohorts).where(inArray(cohorts.productId, productIds)),
    ]);

    const courseIds = courseRows.map((c) => c.id);
    const modulesByCourse = await listModulesByCourse(this.db(), courseIds);
    const modRows = [...modulesByCourse.values()].flat();
    const moduleIds = modRows.map((m) => m.id);
    const lessonIdsByModule = await listLessonIdsByModule(this.db(), moduleIds);
    const allLessonIds = [...new Set([...lessonIdsByModule.values()].flat())];
    const lessonRows =
      allLessonIds.length > 0
        ? await this.db().select().from(lessons).where(inArray(lessons.id, allLessonIds))
        : [];
    const lessonById = new Map(lessonRows.map((l) => [l.id, l]));
    const lessonIds = allLessonIds;
    // Taxonomia N-N (fase 6b, `juliapontes#117`): lê os vínculos do COURSE (canônico) e, em
    // união, os legados gravados em PRODUCT (formulário comercial antigo) — sem duplicar.
    const taxonomyEntityIds = [...new Set([...productIds, ...courseIds])];
    const taxonomyRows =
      taxonomyEntityIds.length > 0
        ? await Promise.all([
            this.db()
              .select()
              .from(entityCategories)
              .where(inArray(entityCategories.entityId, taxonomyEntityIds)),
            this.db()
              .select()
              .from(entityTags)
              .where(inArray(entityTags.entityId, taxonomyEntityIds)),
            this.db()
              .select()
              .from(entityDisciplines)
              .where(inArray(entityDisciplines.entityId, taxonomyEntityIds)),
          ])
        : [[], [], []];
    const [catLinkRows, tagLinkRows, discLinkRows] = taxonomyRows;
    const catLinksByKey = new Map<string, string[]>();
    for (const row of catLinkRows) {
      const key = `${row.entityType}:${row.entityId}`;
      const list = catLinksByKey.get(key) ?? [];
      list.push(row.categoryId);
      catLinksByKey.set(key, list);
    }
    const tagLinksByKey = new Map<string, string[]>();
    for (const row of tagLinkRows) {
      const key = `${row.entityType}:${row.entityId}`;
      const list = tagLinksByKey.get(key) ?? [];
      list.push(row.tagId);
      tagLinksByKey.set(key, list);
    }
    const discLinksByKey = new Map<string, string[]>();
    for (const row of discLinkRows) {
      const key = `${row.entityType}:${row.entityId}`;
      const list = discLinksByKey.get(key) ?? [];
      list.push(row.disciplineId);
      discLinksByKey.set(key, list);
    }
    const taxonomyLinkKeys = (productId: string, courseId: string | null): readonly string[] =>
      courseId ? [`COURSE:${courseId}`, `PRODUCT:${productId}`] : [`PRODUCT:${productId}`];
    const linksFor = (byKey: Map<string, string[]>, keys: readonly string[]): readonly string[] => [
      ...new Set(keys.flatMap((key) => byKey.get(key) ?? [])),
    ];
    const [lessonTrRows, lessonRagRows] =
      lessonIds.length > 0
        ? await Promise.all([
            this.db()
              .select()
              .from(lessonTranslations)
              .where(inArray(lessonTranslations.lessonId, lessonIds)),
            this.db()
              .select({ sourceRefId: ragDocuments.sourceRefId, isEnabled: ragDocuments.isEnabled })
              .from(ragDocuments)
              .where(
                and(
                  eq(ragDocuments.sourceType, "LESSON_CONTENT"),
                  inArray(ragDocuments.sourceRefId, lessonIds),
                ),
              ),
          ])
        : [[], []];

    const ragLessonMap = new Map<string, boolean>();
    for (const r of lessonRagRows) {
      if (r.sourceRefId) ragLessonMap.set(r.sourceRefId, r.isEnabled);
    }

    return prodRows.map((p) => {
      const trs = prodTrRows.filter((t) => t.productId === p.id);
      const pt = trs.find((t) => t.locale === "pt");
      const it = trs.find((t) => t.locale === "it");
      const course = courseRows.find((c) => c.productId === p.id) ?? null;
      const courseTaxonomyKeys = taxonomyLinkKeys(p.id, course?.id ?? null);

      const courseModules = course
        ? (modulesByCourse.get(course.id) ?? []).map((m, moduleIndex) => ({
              id: m.id,
              courseId: m.courseId,
              position: moduleIndex + 1,
              titlePt: m.titlePt,
              titleIt: m.titleIt,
              lessons: (lessonIdsByModule.get(m.id) ?? []).flatMap((lessonId, idx) => {
                const l = lessonById.get(lessonId);
                if (!l) return [];
                const lTrs = lessonTrRows.filter((lt) => lt.lessonId === l.id);
                const lPt = lTrs.find((lt) => lt.locale === "pt");
                const lIt = lTrs.find((lt) => lt.locale === "it");
                return [
                  Object.freeze({
                    id: l.id,
                    moduleId: m.id,
                    position: idx + 1,
                    videoProvider: l.videoProvider,
                    videoExternalId: l.videoExternalId,
                    durationSeconds: l.durationSeconds,
                    isFreePreview: l.isFreePreview,
                    titlePt: lPt?.title ?? "",
                    titleIt: lIt?.title ?? "",
                    summaryPt: lPt?.summary ?? "",
                    summaryIt: lIt?.summary ?? "",
                    contentNotesPt: lPt?.contentNotes ?? "",
                    contentNotesIt: lIt?.contentNotes ?? "",
                    indexInTutor: ragLessonMap.get(l.id) ?? false,
                  }),
                ];
              }),
            }))
        : [];

      const prodCohorts = cohortRows
        .filter((c) => c.productId === p.id)
        .map((c) =>
          Object.freeze({
            id: c.id,
            productId: c.productId,
            name: c.name,
            maxSeats: c.maxSeats,
            enrolledCount: c.enrolledCount,
            startsAt: c.startsAt.toISOString(),
            endsAt: c.endsAt.toISOString(),
            meetingProvider: c.meetingProvider,
            meetingUrl: c.meetingUrl,
            scheduleDescriptionPt: c.scheduleDescriptionPt,
            scheduleDescriptionIt: c.scheduleDescriptionIt,
          }),
        );

      const cefrLevels =
        p.cefrLevelsJson && p.cefrLevelsJson.length > 0
          ? normalizeCefrLevels(p.cefrLevelsJson)
          : p.level !== "ALL"
            ? normalizeCefrLevels([p.level])
            : [];

      return Object.freeze({
        id: p.id,
        productType: p.productType,
        sellableType: p.sellableType,
        sellableId: p.sellableId,
        discipline: p.discipline,
        level: p.level,
        cefrLevels,
        commercialRuleId: p.commercialRuleId,
        priceCents: p.priceCents,
        billingInterval: p.billingInterval,
        maxInstallments: p.maxInstallments,
        creditsGranted: p.creditsGranted,
        includesAiTutor: p.includesAiTutor,
        status: p.status,
        coverImagePath: p.coverImagePath,
        slugPt: pt?.slug ?? "",
        titlePt: pt?.title ?? "",
        subtitlePt: pt?.subtitle ?? "",
        slugIt: it?.slug ?? "",
        titleIt: it?.title ?? "",
        subtitleIt: it?.subtitle ?? "",
        courseId: course?.id ?? null,
        workloadHours: course?.workloadHours ?? 0,
        certificateEnabled: course?.certificateEnabled ?? false,
        modules: courseModules,
        cohorts: prodCohorts,
        categoryIds: linksFor(catLinksByKey, courseTaxonomyKeys),
        disciplineIds: linksFor(discLinksByKey, courseTaxonomyKeys),
        tagIds: linksFor(tagLinksByKey, courseTaxonomyKeys),
        deletedAt: p.deletedAt ? p.deletedAt.toISOString() : null,
      });
    });
  }

  async upsertProductAndCourse(input: UpsertProductRepoInput): Promise<Result<string, AppError>> {
    try {
      const failure = await this.db().transaction(async (tx): Promise<AppError | null> => {
        const existing = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.id, input.id))
          .limit(1);

        if (existing.length === 0) {
          await tx.insert(products).values({
            id: input.id,
            productType: input.productType,
            ...(input.sellableType !== undefined
              ? {
                  sellableType: input.sellableType,
                  sellableId: input.sellableType === null ? null : (input.sellableId ?? null),
                }
              : {}),
            discipline: input.discipline,
            level: input.level,
            cefrLevelsJson: [...input.cefrLevels],
            commercialRuleId: input.commercialRuleId,
            priceCents: input.priceCents,
            billingInterval: input.billingInterval,
            maxInstallments: input.maxInstallments,
            creditsGranted: input.creditsGranted,
            includesAiTutor: input.includesAiTutor,
            status: input.status,
            coverImagePath: input.coverImagePath,
            createdAt: input.now,
            updatedAt: input.now,
          });
        } else {
          await tx
            .update(products)
            .set({
              productType: input.productType,
              ...(input.sellableType !== undefined
                ? {
                    sellableType: input.sellableType,
                    sellableId: input.sellableType === null ? null : (input.sellableId ?? null),
                  }
                : {}),
              discipline: input.discipline,
              level: input.level,
              cefrLevelsJson: [...input.cefrLevels],
              commercialRuleId: input.commercialRuleId,
              priceCents: input.priceCents,
              billingInterval: input.billingInterval,
              maxInstallments: input.maxInstallments,
              creditsGranted: input.creditsGranted,
              includesAiTutor: input.includesAiTutor,
              status: input.status,
              coverImagePath: input.coverImagePath,
              updatedAt: input.now,
            })
            .where(eq(products.id, input.id));
        }

        for (const tr of [
          {
            locale: "pt" as const,
            slug: input.slugPt,
            title: input.titlePt,
            subtitle: input.subtitlePt,
          },
          {
            locale: "it" as const,
            slug: input.slugIt,
            title: input.titleIt,
            subtitle: input.subtitleIt,
          },
        ]) {
          const exTr = await tx
            .select({ id: productTranslations.id })
            .from(productTranslations)
            .where(
              and(
                eq(productTranslations.productId, input.id),
                eq(productTranslations.locale, tr.locale),
              ),
            )
            .limit(1);

          if (exTr.length === 0) {
            await tx.insert(productTranslations).values({
              id: generateUuidV7(input.now.getTime()),
              productId: input.id,
              locale: tr.locale,
              slug: tr.slug,
              title: tr.title,
              subtitle: tr.subtitle,
              description: tr.subtitle,
              highlightsJson: [],
              createdAt: input.now,
              updatedAt: input.now,
            });
          } else {
            await tx
              .update(productTranslations)
              .set({
                slug: tr.slug,
                title: tr.title,
                subtitle: tr.subtitle,
                updatedAt: input.now,
              })
              .where(eq(productTranslations.id, exTr[0]!.id));
          }
        }

        // Casca comercial (M3): com entidade vendável definida o produto NÃO cria/atualiza a
        // linha legada de `courses` (o alvo é a própria entidade: curso existente, material, aula…).
        if ((input.sellableType ?? null) === null && input.productType !== "PRIVATE_LESSON_PACK") {
          const exCourse = await tx
            .select({ id: courses.id })
            .from(courses)
            .where(eq(courses.productId, input.id))
            .limit(1);
          if (exCourse.length === 0) {
            await tx.insert(courses).values({
              id: generateUuidV7(input.now.getTime()),
              productId: input.id,
              workloadHours: input.workloadHours,
              certificateEnabled: input.certificateEnabled,
              createdAt: input.now,
              updatedAt: input.now,
            });
          } else {
            await tx
              .update(courses)
              .set({
                workloadHours: input.workloadHours,
                certificateEnabled: input.certificateEnabled,
                updatedAt: input.now,
              })
              .where(eq(courses.id, exCourse[0]!.id));
          }
        }

        // Taxonomia N-N do curso (fase 6b, `juliapontes#117`): dono canônico é o COURSE quando o
        // produto tem linha em `courses`; produtos sem curso (ex.: pacote 1-a-1) usam PRODUCT.
        if (
          input.categoryIds !== undefined ||
          input.disciplineIds !== undefined ||
          input.tagIds !== undefined
        ) {
          const courseRow = await tx
            .select({ id: courses.id })
            .from(courses)
            .where(eq(courses.productId, input.id))
            .limit(1);
          const courseId = courseRow[0]?.id ?? null;
          const taxonomyFailure = await replaceEntityTaxonomyLinks(tx, {
            entityType: courseId ? "COURSE" : "PRODUCT",
            entityId: courseId ?? input.id,
            ...(input.categoryIds !== undefined ? { categoryIds: input.categoryIds } : {}),
            ...(input.disciplineIds !== undefined ? { disciplineIds: input.disciplineIds } : {}),
            ...(input.tagIds !== undefined ? { tagIds: input.tagIds } : {}),
          });
          if (taxonomyFailure) return taxonomyFailure;
        }

        return null;
      });
      if (failure) return err(failure);

      return ok(input.id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        if (uniqueViolationConstraint(error) === "products_sellable_unique_idx") {
          return err(
            createAppError("PRODUCT_ALREADY_EXISTS", 409, "adminStudio.errors.productAlreadyExists"),
          );
        }
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists"));
      }
      throw error;
    }
  }

  /**
   * Verifica se a entidade vendável `(sellableType, sellableId)` existe no banco (ignorando
   * registros soft-deleted quando a tabela tem `deleted_at`). `LIVE_CLASS` foi liberado na
   * Fase 7 (M5 — `juliapontes#119`); `FORMATION` ainda falha fechado (`false`).
   *
   * @param sellableType Tipo da entidade vendável.
   * @param sellableId Id da entidade alvo.
   * @returns `true` quando o alvo existe.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * await repo.sellableTargetExists("MATERIAL", materialId);
   */
  async sellableTargetExists(
    sellableType: ProductSellableType,
    sellableId: string,
  ): Promise<boolean> {
    if (sellableType === "COURSE") {
      const rows = await this.db()
        .select({ id: courses.id })
        .from(courses)
        .where(eq(courses.id, sellableId))
        .limit(1);
      return rows.length > 0;
    }
    if (sellableType === "MATERIAL") {
      const rows = await this.db()
        .select({ id: supportMaterials.id })
        .from(supportMaterials)
        .where(and(eq(supportMaterials.id, sellableId), isNull(supportMaterials.deletedAt)))
        .limit(1);
      return rows.length > 0;
    }
    if (sellableType === "LESSON") {
      const rows = await this.db()
        .select({ id: lessons.id })
        .from(lessons)
        .where(eq(lessons.id, sellableId))
        .limit(1);
      return rows.length > 0;
    }
    if (sellableType === "LIVE_CLASS") {
      const rows = await this.db()
        .select({ id: liveClasses.id })
        .from(liveClasses)
        .where(and(eq(liveClasses.id, sellableId), isNull(liveClasses.deletedAt)))
        .limit(1);
      return rows.length > 0;
    }
    return false;
  }

  /**
   * Procura o produto ativo que já encapsula a entidade vendável (ignorando `excludeProductId`,
   * normalmente o próprio produto em edição).
   *
   * @param sellableType Tipo da entidade vendável.
   * @param sellableId Id da entidade alvo.
   * @param excludeProductId Produto a excluir da checagem.
   * @returns Id do produto dono ou `null`.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * await repo.findProductIdBySellable("COURSE", courseId, productId);
   */
  async findProductIdBySellable(
    sellableType: ProductSellableType,
    sellableId: string,
    excludeProductId: string,
  ): Promise<string | null> {
    const rows = await this.db()
      .select({ id: products.id })
      .from(products)
      .where(
        and(
          eq(products.sellableType, sellableType),
          eq(products.sellableId, sellableId),
          isNull(products.deletedAt),
          ne(products.id, excludeProductId),
        ),
      )
      .limit(1);
    return rows[0]?.id ?? null;
  }

  /**
   * Lista as entidades vendáveis disponíveis para o formulário de produtos (cursos, materiais
   * de apoio e aulas) com títulos PT/IT — consultas em lote, sem 1+N.
   *
   * @returns `{ courses, materials, lessons }` com rótulos bilíngues.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const options = await repo.listSellableOptions();
   */
  async listSellableOptions(): Promise<AdminSellableOptions> {
    const [courseRows, courseTrs, materialRows, materialTrs, lessonRows, lessonTrs] =
      await Promise.all([
        this.db().select({ id: courses.id, productId: courses.productId }).from(courses),
        this.db()
          .select({
            parentId: productTranslations.productId,
            locale: productTranslations.locale,
            title: productTranslations.title,
          })
          .from(productTranslations),
        this.db()
          .select({ id: supportMaterials.id })
          .from(supportMaterials)
          .where(isNull(supportMaterials.deletedAt)),
        this.db()
          .select({
            parentId: supportMaterialTranslations.materialId,
            locale: supportMaterialTranslations.locale,
            title: supportMaterialTranslations.title,
          })
          .from(supportMaterialTranslations),
        this.db().select({ id: lessons.id }).from(lessons),
        this.db()
          .select({
            parentId: lessonTranslations.lessonId,
            locale: lessonTranslations.locale,
            title: lessonTranslations.title,
          })
          .from(lessonTranslations),
      ]);

    const groupTitles = (
      rows: ReadonlyArray<{ readonly parentId: string; readonly locale: string; readonly title: string }>,
    ): Map<string, readonly { readonly locale: string; readonly title: string }[]> => {
      const map = new Map<string, Array<{ locale: string; title: string }>>();
      for (const row of rows) {
        const bucket = map.get(row.parentId);
        if (bucket) bucket.push({ locale: row.locale, title: row.title });
        else map.set(row.parentId, [{ locale: row.locale, title: row.title }]);
      }
      return map;
    };
    const courseTitles = groupTitles(courseTrs);
    const materialTitles = groupTitles(materialTrs);
    const lessonTitles = groupTitles(lessonTrs);

    const toOption = (
      id: string,
      title: readonly { readonly locale: string; readonly title: string }[] | undefined,
      fallback: string,
    ): AdminSellableOption => {
      const pt = title?.find((t) => t.locale === "pt")?.title ?? null;
      const it = title?.find((t) => t.locale === "it")?.title ?? null;
      return Object.freeze({
        id,
        labelPt: pt ?? it ?? `${fallback} ${id.slice(0, 8)}`,
        labelIt: it ?? pt ?? `${fallback} ${id.slice(0, 8)}`,
      });
    };

    return Object.freeze({
      courses: Object.freeze(
        courseRows.map((c) => toOption(c.id, courseTitles.get(c.productId), "Curso")),
      ),
      materials: Object.freeze(
        materialRows.map((m) => toOption(m.id, materialTitles.get(m.id), "Material")),
      ),
      lessons: Object.freeze(
        lessonRows.map((l) => toOption(l.id, lessonTitles.get(l.id), "Aula")),
      ),
    });
  }

  async updateProductStatus(
    productId: string,
    status: ContentStatus,
    now: Date,
  ): Promise<boolean> {
    const rows = await this.db()
      .update(products)
      .set({ status, updatedAt: now })
      .where(eq(products.id, productId))
      .returning({ id: products.id });
    return rows.length > 0;
  }

  async deleteProductAndCourse(
    productId: string,
    now = new Date(),
  ): Promise<Result<boolean, AppError>> {
    const deleted = await this.db().transaction(async (tx) => {
      const existing = await tx
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.id, productId), isNull(products.deletedAt)))
        .limit(1);
      if (existing.length === 0) return false;

      const trs = await tx
        .select({ id: productTranslations.id, slug: productTranslations.slug })
        .from(productTranslations)
        .where(eq(productTranslations.productId, productId));
      for (const tr of trs) {
        await tx
          .update(productTranslations)
          .set({ slug: tombstoneSlug(tr.slug, productId), updatedAt: now })
          .where(eq(productTranslations.id, tr.id));
      }

      await tx
        .update(products)
        .set({ status: "ARCHIVED", deletedAt: now, updatedAt: now })
        .where(eq(products.id, productId));
      return true;
    });

    return ok(deleted);
  }

  async restoreProductAndCourse(productId: string, now: Date): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const existing = await tx
        .select({ id: products.id })
        .from(products)
        .where(eq(products.id, productId))
        .limit(1);
      if (existing.length === 0) return false;

      const trs = await tx
        .select({
          id: productTranslations.id,
          locale: productTranslations.locale,
          slug: productTranslations.slug,
        })
        .from(productTranslations)
        .where(eq(productTranslations.productId, productId));

      for (const tr of trs) {
        const baseSlug = restoreSlugCandidate(tr.slug, productId, false);
        const conflict = await tx
          .select({ id: productTranslations.id })
          .from(productTranslations)
          .where(
            and(
              eq(productTranslations.locale, tr.locale),
              eq(productTranslations.slug, baseSlug),
              ne(productTranslations.productId, productId),
            ),
          )
          .limit(1);
        const finalSlug = restoreSlugCandidate(tr.slug, productId, conflict.length > 0);
        await tx
          .update(productTranslations)
          .set({ slug: finalSlug, updatedAt: now })
          .where(eq(productTranslations.id, tr.id));
      }

      await tx
        .update(products)
        .set({ deletedAt: null, updatedAt: now })
        .where(eq(products.id, productId));
      return true;
    });
  }

  async createModule(input: {
    readonly id: string;
    readonly courseId: string;
    readonly titlePt: string;
    readonly titleIt: string;
    readonly position: number;
    readonly now: Date;
  }): Promise<Result<void, AppError>> {
    const courseExists = await this.db()
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.id, input.courseId))
      .limit(1);
    if (courseExists.length === 0) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.courseNotFound"));
    }

    await this.db().insert(modules).values({
      id: input.id,
      courseId: input.courseId,
      titlePt: input.titlePt,
      titleIt: input.titleIt,
      position: input.position,
      createdAt: input.now,
    });
    return ok(undefined);
  }

  async upsertLesson(input: {
    readonly id: string;
    readonly moduleId: string | null;
    readonly position: number;
    readonly videoProvider: "YOUTUBE" | "BUNNY_STREAM" | "CLOUDFLARE_STREAM" | null;
    readonly videoExternalId: string | null;
    readonly durationSeconds: number;
    readonly isFreePreview: boolean;
    readonly titlePt: string;
    readonly titleIt: string;
    readonly summaryPt: string;
    readonly summaryIt: string;
    readonly contentNotesPt: string;
    readonly contentNotesIt: string;
    readonly indexInTutor: boolean;
    /** Taxonomia N-N da aula (`entity_categories`/`entity_tags`/`entity_disciplines` — M2, #115). */
    readonly categoryIds: readonly string[];
    readonly tagIds: readonly string[];
    readonly disciplineIds: readonly string[];
    readonly now: Date;
  }): Promise<Result<void, AppError>> {
    const modMeta = input.moduleId
      ? await this.db()
          .select({
            moduleId: modules.id,
            productId: courses.productId,
            discipline: products.discipline,
          })
          .from(modules)
          .innerJoin(courses, eq(modules.courseId, courses.id))
          .innerJoin(products, eq(courses.productId, products.id))
          .where(eq(modules.id, input.moduleId))
          .limit(1)
      : [];

    const owner = modMeta[0] ?? null;
    if (input.moduleId && !owner) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.lessonNotFound"));
    }

    const failure = await this.db().transaction(async (tx): Promise<AppError | null> => {
      const exLesson = await tx
        .select({ id: lessons.id })
        .from(lessons)
        .where(eq(lessons.id, input.id))
        .limit(1);

      if (exLesson.length === 0) {
        await tx.insert(lessons).values({
          id: input.id,
          // Aula da biblioteca: o vínculo canônico é `module_items` (ADR-0013); coluna legada fica nula.
          moduleId: null,
          position: 1,
          videoProvider: input.videoProvider,
          videoExternalId: input.videoExternalId,
          durationSeconds: input.durationSeconds,
          isFreePreview: input.isFreePreview,
          createdAt: input.now,
        });
      } else {
        await tx
          .update(lessons)
          .set({
            videoProvider: input.videoProvider,
            videoExternalId: input.videoExternalId,
            durationSeconds: input.durationSeconds,
            isFreePreview: input.isFreePreview,
          })
          .where(eq(lessons.id, input.id));
      }

      if (input.moduleId) {
        // Garante o vínculo canônico aula↔módulo (idempotente pelo unique parcial module+lesson).
        await tx
          .insert(moduleItems)
          .values({
            id: generateUuidV7(input.now.getTime() + 1),
            moduleId: input.moduleId,
            position: input.position,
            itemType: "LESSON",
            lessonId: input.id,
          })
          .onConflictDoNothing();
      }

      for (const tr of [
        {
          locale: "pt" as const,
          title: input.titlePt,
          summary: input.summaryPt,
          contentNotes: input.contentNotesPt,
        },
        {
          locale: "it" as const,
          title: input.titleIt,
          summary: input.summaryIt,
          contentNotes: input.contentNotesIt,
        },
      ]) {
        const exTr = await tx
          .select({ id: lessonTranslations.id })
          .from(lessonTranslations)
          .where(
            and(
              eq(lessonTranslations.lessonId, input.id),
              eq(lessonTranslations.locale, tr.locale),
            ),
          )
          .limit(1);

        if (exTr.length === 0) {
          await tx.insert(lessonTranslations).values({
            id: generateUuidV7(input.now.getTime()),
            lessonId: input.id,
            locale: tr.locale,
            title: tr.title,
            summary: tr.summary,
            contentNotes: tr.contentNotes,
          });
        } else {
          await tx
            .update(lessonTranslations)
            .set({
              title: tr.title,
              summary: tr.summary,
              contentNotes: tr.contentNotes,
            })
            .where(eq(lessonTranslations.id, exTr[0]!.id));
        }
      }

      // Dono do documento RAG (escopo `PRODUCT_SPECIFIC`): módulo informado ou primeiro vínculo
      // atual da aula (aula da biblioteca ainda sem vínculo não é indexada no Tutor).
      let ragOwner = owner;
      if (!ragOwner) {
        const linkOwner = await tx
          .select({
            moduleId: modules.id,
            productId: courses.productId,
            discipline: products.discipline,
          })
          .from(moduleItems)
          .innerJoin(modules, eq(moduleItems.moduleId, modules.id))
          .innerJoin(courses, eq(modules.courseId, courses.id))
          .innerJoin(products, eq(courses.productId, products.id))
          .where(and(eq(moduleItems.lessonId, input.id), eq(moduleItems.itemType, "LESSON")))
          .orderBy(asc(courses.createdAt), asc(courses.id), asc(moduleItems.position))
          .limit(1);
        ragOwner = linkOwner[0] ?? null;
      }

      const exRag = await tx
        .select({ id: ragDocuments.id })
        .from(ragDocuments)
        .where(
          and(
            eq(ragDocuments.sourceType, "LESSON_CONTENT"),
            eq(ragDocuments.sourceRefId, input.id),
          ),
        )
        .limit(1);

      if (input.indexInTutor && ragOwner) {
        const rawContent = `## ${input.titlePt}\n${input.summaryPt}\n\n${input.contentNotesPt}`;
        const contentHash = computeDocumentContentHash(rawContent);
        if (exRag.length === 0) {
          await tx.insert(ragDocuments).values({
            id: generateUuidV7(input.now.getTime()),
            title: `Aula · ${input.titlePt}`,
            discipline: ragOwner.discipline,
            locale: "pt",
            scopeType: "PRODUCT_SPECIFIC",
            productId: ragOwner.productId,
            sourceType: "LESSON_CONTENT",
            sourceRefId: input.id,
            rawContent,
            indexStatus: "PENDING",
            contentHash,
            isEnabled: true,
            createdAt: input.now,
            updatedAt: input.now,
          });
        } else {
          await tx
            .update(ragDocuments)
            .set({
              title: `Aula · ${input.titlePt}`,
              discipline: ragOwner.discipline,
              productId: ragOwner.productId,
              rawContent,
              contentHash,
              indexStatus: "PENDING",
              isEnabled: true,
              updatedAt: input.now,
            })
            .where(eq(ragDocuments.id, exRag[0]!.id));
        }
      } else if (!input.indexInTutor && exRag.length > 0) {
        await tx
          .update(ragDocuments)
          .set({ isEnabled: false, updatedAt: input.now })
          .where(eq(ragDocuments.id, exRag[0]!.id));
      }

      // Taxonomia N-N da aula (M2, #115): categorias, palavras-chave e disciplinas.
      await tx
        .delete(entityCategories)
        .where(
          and(eq(entityCategories.entityType, "LESSON"), eq(entityCategories.entityId, input.id)),
        );
      const uniqueCats = [...new Set(input.categoryIds)];
      if (uniqueCats.length > 0) {
        await tx
          .insert(entityCategories)
          .values(
            uniqueCats.map((categoryId) => ({
              entityType: "LESSON" as const,
              entityId: input.id,
              categoryId,
            })),
          )
          .onConflictDoNothing();
      }

      await tx
        .delete(entityTags)
        .where(and(eq(entityTags.entityType, "LESSON"), eq(entityTags.entityId, input.id)));
      const uniqueTags = [...new Set(input.tagIds)];
      if (uniqueTags.length > 0) {
        await tx
          .insert(entityTags)
          .values(
            uniqueTags.map((tagId) => ({
              entityType: "LESSON" as const,
              entityId: input.id,
              tagId,
            })),
          )
          .onConflictDoNothing();
      }

      const uniqueDisc = [...new Set(input.disciplineIds)];
      if (uniqueDisc.length > 0) {
        const foundDisc = await tx
          .select({ id: disciplines.id })
          .from(disciplines)
          .where(and(inArray(disciplines.id, uniqueDisc), isNull(disciplines.deletedAt)));
        if (foundDisc.length !== uniqueDisc.length) {
          return createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.disciplineNotFound");
        }
      }
      await tx
        .delete(entityDisciplines)
        .where(
          and(
            eq(entityDisciplines.entityType, "LESSON"),
            eq(entityDisciplines.entityId, input.id),
          ),
        );
      if (uniqueDisc.length > 0) {
        await tx
          .insert(entityDisciplines)
          .values(
            uniqueDisc.map((disciplineId) => ({
              entityType: "LESSON" as const,
              entityId: input.id,
              disciplineId,
            })),
          )
          .onConflictDoNothing();
      }

      return null;
    });
    if (failure) return err(failure);

    return ok(undefined);
  }

  async listLibraryLessons(
    query: AdminLibraryLessonsQuery = {},
  ): Promise<AdminPagedResult<AdminLibraryLessonRecord>> {
    const pagination = normalizeAdminPagination(query);
    const search = normalizeSearchTerm(query.q);
    const pattern = search ? buildContainsPattern(search) : null;

    const where = pattern
      ? sql`EXISTS (
          SELECT 1 FROM lesson_translations lt
          WHERE lt.lesson_id = ${lessons.id}
            AND (lt.title ILIKE ${pattern} OR lt.summary ILIKE ${pattern})
        )`
      : undefined;

    const [countRows, rows] = await Promise.all([
      this.db().select({ count: sql<number>`COUNT(*)::int` }).from(lessons).where(where),
      this.db()
        .select()
        .from(lessons)
        .where(where)
        .orderBy(desc(lessons.createdAt), desc(lessons.id))
        .limit(pagination.pageSize)
        .offset(pagination.offset),
    ]);

    const total = Number(countRows[0]?.count ?? 0);
    if (rows.length === 0) {
      return Object.freeze({
        items: [] as readonly AdminLibraryLessonRecord[],
        total,
        page: pagination.page,
        pageSize: pagination.pageSize,
      });
    }

    const lessonIds = rows.map((l) => l.id);
    const [trRows, linkRows, ragRows, catRows, tagRows, discRows] = await Promise.all([
      this.db()
        .select()
        .from(lessonTranslations)
        .where(inArray(lessonTranslations.lessonId, lessonIds)),
      this.db()
        .select({
          lessonId: moduleItems.lessonId,
          courseId: courses.id,
          productId: courses.productId,
        })
        .from(moduleItems)
        .innerJoin(modules, eq(moduleItems.moduleId, modules.id))
        .innerJoin(courses, eq(modules.courseId, courses.id))
        .where(
          and(inArray(moduleItems.lessonId, lessonIds), eq(moduleItems.itemType, "LESSON")),
        )
        .orderBy(asc(moduleItems.position), asc(moduleItems.createdAt)),
      this.db()
        .select({ sourceRefId: ragDocuments.sourceRefId })
        .from(ragDocuments)
        .where(
          and(
            eq(ragDocuments.sourceType, "LESSON_CONTENT"),
            inArray(ragDocuments.sourceRefId, lessonIds),
            eq(ragDocuments.isEnabled, true),
          ),
        ),
      this.db()
        .select()
        .from(entityCategories)
        .where(
          and(eq(entityCategories.entityType, "LESSON"), inArray(entityCategories.entityId, lessonIds)),
        ),
      this.db()
        .select()
        .from(entityTags)
        .where(and(eq(entityTags.entityType, "LESSON"), inArray(entityTags.entityId, lessonIds))),
      this.db()
        .select()
        .from(entityDisciplines)
        .where(
          and(
            eq(entityDisciplines.entityType, "LESSON"),
            inArray(entityDisciplines.entityId, lessonIds),
          ),
        ),
    ]);

    const catsByLesson = new Map<string, string[]>();
    for (const c of catRows) {
      const list = catsByLesson.get(c.entityId) ?? [];
      list.push(c.categoryId);
      catsByLesson.set(c.entityId, list);
    }
    const tagsByLesson = new Map<string, string[]>();
    for (const t of tagRows) {
      const list = tagsByLesson.get(t.entityId) ?? [];
      list.push(t.tagId);
      tagsByLesson.set(t.entityId, list);
    }
    const discsByLesson = new Map<string, string[]>();
    for (const d of discRows) {
      const list = discsByLesson.get(d.entityId) ?? [];
      list.push(d.disciplineId);
      discsByLesson.set(d.entityId, list);
    }

    const productIds = [...new Set(linkRows.map((l) => l.productId))];
    const prodTrs =
      productIds.length > 0
        ? await this.db()
            .select({
              productId: productTranslations.productId,
              locale: productTranslations.locale,
              title: productTranslations.title,
            })
            .from(productTranslations)
            .where(inArray(productTranslations.productId, productIds))
        : [];

    const trByLesson = new Map<string, { pt?: (typeof trRows)[number]; it?: (typeof trRows)[number] }>();
    for (const tr of trRows) {
      const entry = trByLesson.get(tr.lessonId) ?? {};
      if (tr.locale === "pt") entry.pt = tr;
      else entry.it = tr;
      trByLesson.set(tr.lessonId, entry);
    }

    const titleByProduct = new Map<string, { pt?: string; it?: string }>();
    for (const tr of prodTrs) {
      const entry = titleByProduct.get(tr.productId) ?? {};
      if (tr.locale === "pt") entry.pt = tr.title;
      else entry.it = tr.title;
      titleByProduct.set(tr.productId, entry);
    }

    const usageByLesson = new Map<string, number>();
    const coursesByLesson = new Map<string, AdminLibraryLessonCourseRef[]>();
    const seenLessonCourse = new Set<string>();
    for (const link of linkRows) {
      if (!link.lessonId) continue;
      usageByLesson.set(link.lessonId, (usageByLesson.get(link.lessonId) ?? 0) + 1);
      const pairKey = `${link.lessonId}:${link.courseId}`;
      if (seenLessonCourse.has(pairKey)) continue;
      seenLessonCourse.add(pairKey);
      const titles = titleByProduct.get(link.productId);
      const list = coursesByLesson.get(link.lessonId) ?? [];
      list.push(
        Object.freeze({
          courseId: link.courseId,
          productId: link.productId,
          titlePt: titles?.pt ?? titles?.it ?? "",
          titleIt: titles?.it ?? titles?.pt ?? "",
        }),
      );
      coursesByLesson.set(link.lessonId, list);
    }

    const ragEnabled = new Set(
      ragRows.map((r) => r.sourceRefId).filter((id): id is string => Boolean(id)),
    );

    const items = rows.map((row) => {
      const tr = trByLesson.get(row.id);
      const pt = tr?.pt;
      const it = tr?.it;
      return Object.freeze({
        id: row.id,
        titlePt: pt?.title ?? it?.title ?? "",
        titleIt: it?.title ?? pt?.title ?? "",
        summaryPt: pt?.summary ?? it?.summary ?? "",
        summaryIt: it?.summary ?? pt?.summary ?? "",
        contentNotesPt: pt?.contentNotes ?? it?.contentNotes ?? "",
        contentNotesIt: it?.contentNotes ?? pt?.contentNotes ?? "",
        videoProvider: row.videoProvider,
        videoExternalId: row.videoExternalId,
        durationSeconds: row.durationSeconds,
        isFreePreview: row.isFreePreview,
        indexInTutor: ragEnabled.has(row.id),
        usageCount: usageByLesson.get(row.id) ?? 0,
        courses: Object.freeze(coursesByLesson.get(row.id) ?? []),
        categoryIds: Object.freeze(catsByLesson.get(row.id) ?? []),
        tagIds: Object.freeze(tagsByLesson.get(row.id) ?? []),
        disciplineIds: Object.freeze(discsByLesson.get(row.id) ?? []),
      });
    });

    return Object.freeze({
      items,
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  }

  async libraryLessonExists(lessonId: string): Promise<boolean> {
    const rows = await this.db()
      .select({ id: lessons.id })
      .from(lessons)
      .where(eq(lessons.id, lessonId))
      .limit(1);
    return rows.length > 0;
  }

  async deleteLibraryLesson(lessonId: string): Promise<"DELETED" | "NOT_FOUND" | "IN_USE"> {
    return this.db().transaction(async (tx) => {
      // Trava a linha da aula: impede que um progresso concorrente seja apagado pelo cascade.
      const existing = await tx
        .select({ id: lessons.id })
        .from(lessons)
        .where(eq(lessons.id, lessonId))
        .limit(1)
        .for("update");
      if (existing.length === 0) return "NOT_FOUND";

      const progressRows = await tx
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(lessonProgress)
        .where(eq(lessonProgress.lessonId, lessonId));
      if (Number(progressRows[0]?.count ?? 0) > 0) return "IN_USE";

      // `rag_documents.source_ref_id` não tem FK: remove o documento do Tutor junto (sem órfãos).
      await tx
        .delete(ragDocuments)
        .where(
          and(
            eq(ragDocuments.sourceType, "LESSON_CONTENT"),
            eq(ragDocuments.sourceRefId, lessonId),
          ),
        );
      await tx.delete(lessons).where(eq(lessons.id, lessonId));
      return "DELETED";
    });
  }

  async upsertCohort(input: {
    readonly id: string;
    readonly productId: string;
    readonly name: string;
    readonly maxSeats: number;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly meetingProvider: "ZOOM" | "GOOGLE_MEET";
    readonly meetingUrl: string | null;
    readonly scheduleDescriptionPt: string;
    readonly scheduleDescriptionIt: string;
    readonly now: Date;
  }): Promise<Result<AdminCohortSummary, AppError>> {
    if (input.endsAt.getTime() <= input.startsAt.getTime()) {
      return err(createAppError("VALIDATION_ERROR", 400, "booking.errors.invalidDateRange"));
    }

    const ex = await this.db().select().from(cohorts).where(eq(cohorts.id, input.id)).limit(1);
    if (ex.length === 0) {
      const [inserted] = await this.db()
        .insert(cohorts)
        .values({
          id: input.id,
          productId: input.productId,
          name: input.name,
          maxSeats: input.maxSeats,
          enrolledCount: 0,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          meetingProvider: input.meetingProvider,
          meetingUrl: input.meetingUrl,
          scheduleDescriptionPt: input.scheduleDescriptionPt,
          scheduleDescriptionIt: input.scheduleDescriptionIt,
          createdAt: input.now,
          updatedAt: input.now,
        })
        .returning();

      return ok({
        id: inserted!.id,
        productId: inserted!.productId,
        name: inserted!.name,
        maxSeats: inserted!.maxSeats,
        enrolledCount: inserted!.enrolledCount,
        startsAt: inserted!.startsAt.toISOString(),
        endsAt: inserted!.endsAt.toISOString(),
        meetingProvider: inserted!.meetingProvider,
        meetingUrl: inserted!.meetingUrl,
        scheduleDescriptionPt: inserted!.scheduleDescriptionPt,
        scheduleDescriptionIt: inserted!.scheduleDescriptionIt,
      });
    }

    const current = ex[0]!;
    if (input.maxSeats < current.enrolledCount) {
      return err(createAppError("CONFLICT_COHORT_FULL", 409, "adminStudio.errors.cohortSeatsBelowEnrolled"));
    }

    const [updated] = await this.db()
      .update(cohorts)
      .set({
        name: input.name,
        maxSeats: input.maxSeats,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        meetingProvider: input.meetingProvider,
        meetingUrl: input.meetingUrl,
        scheduleDescriptionPt: input.scheduleDescriptionPt,
        scheduleDescriptionIt: input.scheduleDescriptionIt,
        updatedAt: input.now,
      })
      .where(eq(cohorts.id, input.id))
      .returning();

    return ok({
      id: updated!.id,
      productId: updated!.productId,
      name: updated!.name,
      maxSeats: updated!.maxSeats,
      enrolledCount: updated!.enrolledCount,
      startsAt: updated!.startsAt.toISOString(),
      endsAt: updated!.endsAt.toISOString(),
      meetingProvider: updated!.meetingProvider,
      meetingUrl: updated!.meetingUrl,
      scheduleDescriptionPt: updated!.scheduleDescriptionPt,
      scheduleDescriptionIt: updated!.scheduleDescriptionIt,
    });
  }

  // ==========================================================================
  // Fila de Correções & Moderação de Comentários (`FLAGGED`)
  // ==========================================================================

  async listSubmissionsQueue(locale: SupportedLocale): Promise<readonly AdminSubmissionQueueItem[]> {
    const rows = await this.db()
      .select({
        sub: assignmentSubmissions,
        assignment: assignments,
        studentName: users.name,
        studentEmail: users.email,
        productId: firstCourseProductIdForLesson(assignments.lessonId),
      })
      .from(assignmentSubmissions)
      .innerJoin(assignments, eq(assignmentSubmissions.assignmentId, assignments.id))
      .innerJoin(users, eq(assignmentSubmissions.userId, users.id))
      .orderBy(desc(assignmentSubmissions.submittedAt))
      .limit(80);

    const productIds = [
      ...new Set(
        rows.map((r) => r.productId).filter((id): id is string => Boolean(id)),
      ),
    ];
    const prodTrs =
      productIds.length > 0
        ? await this.db()
            .select({
              productId: productTranslations.productId,
              locale: productTranslations.locale,
              title: productTranslations.title,
            })
            .from(productTranslations)
            .where(inArray(productTranslations.productId, productIds))
        : [];

    return rows.map((r) => {
      const courseTr =
        prodTrs.find((t) => t.productId === r.productId && t.locale === locale) ??
        prodTrs.find((t) => t.productId === r.productId);
      return Object.freeze({
        id: r.sub.id,
        assignmentId: r.assignment.id,
        assignmentTitle: locale === "it" ? r.assignment.titleIt : r.assignment.titlePt,
        courseTitle: courseTr?.title ?? "Curso",
        studentName: r.studentName,
        studentEmail: r.studentEmail,
        submissionText: r.sub.submissionText,
        attachmentFileName: r.sub.attachmentFileName,
        status: r.sub.status,
        teacherFeedbackText: r.sub.teacherFeedbackText,
        grade: r.sub.grade,
        submittedAt: r.sub.submittedAt.toISOString(),
        gradedAt: r.sub.gradedAt ? r.sub.gradedAt.toISOString() : null,
      });
    });
  }

  async listCommentsForModeration(
    locale: SupportedLocale,
  ): Promise<readonly AdminCommentModerationItem[]> {
    const rows = await this.db()
      .select({
        comment: lessonComments,
        authorName: users.name,
        authorRole: users.role,
        lessonId: lessonComments.lessonId,
        productId: firstCourseProductIdForLesson(lessonComments.lessonId),
      })
      .from(lessonComments)
      .innerJoin(users, eq(lessonComments.userId, users.id))
      .orderBy(
        sql`CASE WHEN ${lessonComments.status} = 'FLAGGED' THEN 0 ELSE 1 END`,
        desc(lessonComments.createdAt),
      )
      .limit(100);

    const lessonIds = [...new Set(rows.map((r) => r.lessonId))];
    const productIds = [
      ...new Set(
        rows.map((r) => r.productId).filter((id): id is string => Boolean(id)),
      ),
    ];

    const [lessonTrs, prodTrs] = await Promise.all([
      lessonIds.length > 0
        ? this.db()
            .select()
            .from(lessonTranslations)
            .where(inArray(lessonTranslations.lessonId, lessonIds))
        : Promise.resolve([]),
      productIds.length > 0
        ? this.db()
            .select()
            .from(productTranslations)
            .where(inArray(productTranslations.productId, productIds))
        : Promise.resolve([]),
    ]);

    return rows.map((r) => {
      const lTr =
        lessonTrs.find((t) => t.lessonId === r.lessonId && t.locale === locale) ??
        lessonTrs.find((t) => t.lessonId === r.lessonId);
      const pTr =
        prodTrs.find((t) => t.productId === r.productId && t.locale === locale) ??
        prodTrs.find((t) => t.productId === r.productId);

      return Object.freeze({
        id: r.comment.id,
        lessonId: r.lessonId,
        lessonTitle: lTr?.title ?? "Aula",
        courseTitle: pTr?.title ?? "Curso",
        authorName: r.authorName,
        authorRole: r.authorRole,
        body: r.comment.body,
        status: r.comment.status,
        answeredByTeacherAt: r.comment.answeredByTeacherAt
          ? r.comment.answeredByTeacherAt.toISOString()
          : null,
        createdAt: r.comment.createdAt.toISOString(),
      });
    });
  }

  async moderateComment(input: {
    readonly commentId: string;
    readonly status: CommentModerationStatus;
    readonly replyBody?: string | null;
    readonly teacherUserId: string;
    readonly replyId: string;
    readonly now: Date;
  }): Promise<Result<void, AppError>> {
    const existing = await this.db()
      .select()
      .from(lessonComments)
      .where(eq(lessonComments.id, input.commentId))
      .limit(1);

    const target = existing[0];
    if (!target) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.commentNotFound"));
    }

    await this.db().transaction(async (tx) => {
      const reply = input.replyBody?.trim();
      await tx
        .update(lessonComments)
        .set({
          status: input.status,
          ...(reply ? { answeredByTeacherAt: input.now } : {}),
        })
        .where(eq(lessonComments.id, target.id));

      if (reply && target.parentCommentId === null) {
        await tx.insert(lessonComments).values({
          id: input.replyId,
          lessonId: target.lessonId,
          userId: input.teacherUserId,
          parentCommentId: target.id,
          body: reply,
          status: "VISIBLE",
          answeredByTeacherAt: input.now,
          createdAt: input.now,
        });
      }
    });

    return ok(undefined);
  }

  // ==========================================================================
  // Condições Comerciais, Campanhas, Cupons, Alunos, Matrículas Manuais, Pedidos e Contatos
  // ==========================================================================

  async listCommercialRules(
    includeDeleted = false,
  ): Promise<readonly AdminCommercialRuleRecord[]> {
    const [ruleRows, prodRows] = await Promise.all([
      includeDeleted
        ? this.db()
            .select()
            .from(commercialRules)
            .orderBy(desc(commercialRules.isDefault), asc(commercialRules.name))
        : this.db()
            .select()
            .from(commercialRules)
            .where(isNull(commercialRules.deletedAt))
            .orderBy(desc(commercialRules.isDefault), asc(commercialRules.name)),
      this.db()
        .select({ id: products.id, commercialRuleId: products.commercialRuleId })
        .from(products)
        .where(isNull(products.deletedAt)),
    ]);

    const linkedCountMap = new Map<string, number>();
    let inheritedCount = 0;
    for (const p of prodRows) {
      if (p.commercialRuleId) {
        linkedCountMap.set(p.commercialRuleId, (linkedCountMap.get(p.commercialRuleId) ?? 0) + 1);
      } else {
        inheritedCount += 1;
      }
    }

    return ruleRows.map((r) =>
      Object.freeze({
        id: r.id,
        name: r.name,
        description: r.description,
        acceptedPaymentMethods: Object.freeze([...(r.acceptedPaymentMethodsJson ?? ["PIX", "CREDIT_CARD", "BOLETO"])]),
        maxInstallments: r.maxInstallments,
        minInstallmentCents: r.minInstallmentCents,
        pixDiscountPct: r.pixDiscountPct,
        isDefault: r.isDefault,
        isActive: r.isActive,
        linkedProductsCount:
          (linkedCountMap.get(r.id) ?? 0) + (r.isDefault && !r.deletedAt ? inheritedCount : 0),
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
      }),
    );
  }

  async upsertCommercialRule(
    input: UpsertCommercialRuleRepoInput,
  ): Promise<Result<AdminCommercialRuleRecord, AppError>> {
    await this.db().transaction(async (tx) => {
      if (input.isDefault) {
        await tx
          .update(commercialRules)
          .set({ isDefault: false, updatedAt: input.now })
          .where(and(eq(commercialRules.isDefault, true), ne(commercialRules.id, input.id)));
      }

      const existing = await tx
        .select({ id: commercialRules.id })
        .from(commercialRules)
        .where(eq(commercialRules.id, input.id))
        .limit(1);

      if (existing.length === 0) {
        await tx.insert(commercialRules).values({
          id: input.id,
          name: input.name,
          description: input.description,
          acceptedPaymentMethodsJson: [...input.acceptedPaymentMethods],
          maxInstallments: input.maxInstallments,
          minInstallmentCents: input.minInstallmentCents,
          pixDiscountPct: input.pixDiscountPct,
          isDefault: input.isDefault,
          isActive: input.isActive,
          createdAt: input.now,
          updatedAt: input.now,
        });
      } else {
        await tx
          .update(commercialRules)
          .set({
            name: input.name,
            description: input.description,
            acceptedPaymentMethodsJson: [...input.acceptedPaymentMethods],
            maxInstallments: input.maxInstallments,
            minInstallmentCents: input.minInstallmentCents,
            pixDiscountPct: input.pixDiscountPct,
            isDefault: input.isDefault,
            isActive: input.isActive,
            updatedAt: input.now,
          })
          .where(eq(commercialRules.id, input.id));
      }
    });

    const list = await this.listCommercialRules(true);
    const saved = list.find((r) => r.id === input.id);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  async deleteCommercialRule(ruleId: string, now: Date): Promise<boolean> {
    const rows = await this.db()
      .update(commercialRules)
      .set({ deletedAt: now, isActive: false, isDefault: false, updatedAt: now })
      .where(and(eq(commercialRules.id, ruleId), isNull(commercialRules.deletedAt)))
      .returning({ id: commercialRules.id });
    return rows.length > 0;
  }

  async restoreCommercialRule(ruleId: string, now: Date): Promise<boolean> {
    const rows = await this.db()
      .update(commercialRules)
      .set({ deletedAt: null, isActive: true, updatedAt: now })
      .where(eq(commercialRules.id, ruleId))
      .returning({ id: commercialRules.id });
    return rows.length > 0;
  }

  async listOfferCampaigns(
    includeDeleted = false,
  ): Promise<readonly AdminOfferCampaignRecord[]> {
    const rows = includeDeleted
      ? await this.db().select().from(offerCampaigns).orderBy(desc(offerCampaigns.startsAt))
      : await this.db()
          .select()
          .from(offerCampaigns)
          .where(isNull(offerCampaigns.deletedAt))
          .orderBy(desc(offerCampaigns.startsAt));

    return rows.map((c) =>
      Object.freeze({
        id: c.id,
        name: c.name,
        badgePt: c.badgePt,
        badgeIt: c.badgeIt,
        discountType: c.discountType,
        discountValue: c.discountValue,
        overrideCommercialRuleId: c.overrideCommercialRuleId,
        applicableProductIds: c.applicableProductIds ? Object.freeze([...c.applicableProductIds]) : null,
        startsAt: c.startsAt.toISOString(),
        endsAt: c.endsAt.toISOString(),
        isActive: c.isActive,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        deletedAt: c.deletedAt ? c.deletedAt.toISOString() : null,
      }),
    );
  }

  async upsertOfferCampaign(
    input: UpsertOfferCampaignRepoInput,
  ): Promise<Result<AdminOfferCampaignRecord, AppError>> {
    await this.db().transaction(async (tx) => {
      const existing = await tx
        .select({ id: offerCampaigns.id })
        .from(offerCampaigns)
        .where(eq(offerCampaigns.id, input.id))
        .limit(1);

      const productIds =
        input.applicableProductIds && input.applicableProductIds.length > 0
          ? [...input.applicableProductIds]
          : null;

      if (existing.length === 0) {
        await tx.insert(offerCampaigns).values({
          id: input.id,
          name: input.name,
          badgePt: input.badgePt,
          badgeIt: input.badgeIt,
          discountType: input.discountType,
          discountValue: input.discountValue,
          overrideCommercialRuleId: input.overrideCommercialRuleId,
          applicableProductIds: productIds,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          isActive: input.isActive,
          createdAt: input.now,
          updatedAt: input.now,
        });
      } else {
        await tx
          .update(offerCampaigns)
          .set({
            name: input.name,
            badgePt: input.badgePt,
            badgeIt: input.badgeIt,
            discountType: input.discountType,
            discountValue: input.discountValue,
            overrideCommercialRuleId: input.overrideCommercialRuleId,
            applicableProductIds: productIds,
            startsAt: input.startsAt,
            endsAt: input.endsAt,
            isActive: input.isActive,
            updatedAt: input.now,
          })
          .where(eq(offerCampaigns.id, input.id));
      }
    });

    const list = await this.listOfferCampaigns(true);
    const saved = list.find((c) => c.id === input.id);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  async setOfferCampaignActive(
    campaignId: string,
    isActive: boolean,
    now: Date,
  ): Promise<boolean> {
    const rows = await this.db()
      .update(offerCampaigns)
      .set({ isActive, updatedAt: now })
      .where(and(eq(offerCampaigns.id, campaignId), isNull(offerCampaigns.deletedAt)))
      .returning({ id: offerCampaigns.id });
    return rows.length > 0;
  }

  async deleteOfferCampaign(campaignId: string, now: Date): Promise<boolean> {
    const rows = await this.db()
      .update(offerCampaigns)
      .set({ deletedAt: now, isActive: false, updatedAt: now })
      .where(and(eq(offerCampaigns.id, campaignId), isNull(offerCampaigns.deletedAt)))
      .returning({ id: offerCampaigns.id });
    return rows.length > 0;
  }

  async restoreOfferCampaign(campaignId: string, now: Date): Promise<boolean> {
    const rows = await this.db()
      .update(offerCampaigns)
      .set({ deletedAt: null, updatedAt: now })
      .where(eq(offerCampaigns.id, campaignId))
      .returning({ id: offerCampaigns.id });
    return rows.length > 0;
  }

  async listCoupons(includeDeleted = false): Promise<readonly AdminCouponRecord[]> {
    const rows = includeDeleted
      ? await this.db().select().from(coupons).orderBy(desc(coupons.createdAt))
      : await this.db()
          .select()
          .from(coupons)
          .where(isNull(coupons.deletedAt))
          .orderBy(desc(coupons.createdAt));
    return rows.map((c) =>
      Object.freeze({
        id: c.id,
        code: c.code,
        discountType: c.discountType,
        discountValue: c.discountValue,
        maxUses: c.maxUses,
        currentUses: c.currentUses,
        validUntil: c.validUntil ? c.validUntil.toISOString() : null,
        stackableWithCampaign: c.stackableWithCampaign,
        singleUsePerPerson: c.singleUsePerPerson,
        isActive: c.isActive,
        createdAt: c.createdAt.toISOString(),
        deletedAt: c.deletedAt ? c.deletedAt.toISOString() : null,
      }),
    );
  }

  async createCoupon(input: {
    readonly id: string;
    readonly code: string;
    readonly discountType: CouponDiscountType;
    readonly discountValue: number;
    readonly maxUses: number | null;
    readonly validUntil: Date | null;
    readonly stackableWithCampaign: boolean;
    readonly singleUsePerPerson: boolean;
    readonly now: Date;
  }): Promise<Result<AdminCouponRecord, AppError>> {
    try {
      const [inserted] = await this.db()
        .insert(coupons)
        .values({
          id: input.id,
          code: input.code,
          discountType: input.discountType,
          discountValue: input.discountValue,
          maxUses: input.maxUses,
          validUntil: input.validUntil,
          stackableWithCampaign: input.stackableWithCampaign,
          singleUsePerPerson: input.singleUsePerPerson,
          currentUses: 0,
          isActive: true,
          createdAt: input.now,
        })
        .returning();

      return ok({
        id: inserted!.id,
        code: inserted!.code,
        discountType: inserted!.discountType,
        discountValue: inserted!.discountValue,
        maxUses: inserted!.maxUses,
        currentUses: inserted!.currentUses,
        validUntil: inserted!.validUntil ? inserted!.validUntil.toISOString() : null,
        stackableWithCampaign: inserted!.stackableWithCampaign,
        singleUsePerPerson: inserted!.singleUsePerPerson,
        isActive: inserted!.isActive,
        createdAt: inserted!.createdAt.toISOString(),
        deletedAt: null,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.couponAlreadyExists"));
      }
      throw error;
    }
  }

  async updateCoupon(input: {
    readonly id: string;
    readonly code: string;
    readonly discountType: CouponDiscountType;
    readonly discountValue: number;
    readonly maxUses: number | null;
    readonly validUntil: Date | null;
    readonly stackableWithCampaign: boolean;
    readonly singleUsePerPerson: boolean;
  }): Promise<Result<AdminCouponRecord, AppError>> {
    try {
      const [updated] = await this.db()
        .update(coupons)
        .set({
          code: input.code,
          discountType: input.discountType,
          discountValue: input.discountValue,
          maxUses: input.maxUses,
          validUntil: input.validUntil,
          stackableWithCampaign: input.stackableWithCampaign,
          singleUsePerPerson: input.singleUsePerPerson,
        })
        .where(and(eq(coupons.id, input.id), isNull(coupons.deletedAt)))
        .returning();

      if (!updated) {
        return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
      }

      return ok({
        id: updated.id,
        code: updated.code,
        discountType: updated.discountType,
        discountValue: updated.discountValue,
        maxUses: updated.maxUses,
        currentUses: updated.currentUses,
        validUntil: updated.validUntil ? updated.validUntil.toISOString() : null,
        stackableWithCampaign: updated.stackableWithCampaign,
        singleUsePerPerson: updated.singleUsePerPerson,
        isActive: updated.isActive,
        createdAt: updated.createdAt.toISOString(),
        deletedAt: null,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.couponAlreadyExists"));
      }
      throw error;
    }
  }

  async setCouponActive(couponId: string, isActive: boolean): Promise<boolean> {
    const rows = await this.db()
      .update(coupons)
      .set({ isActive })
      .where(and(eq(coupons.id, couponId), isNull(coupons.deletedAt)))
      .returning({ id: coupons.id });
    return rows.length > 0;
  }

  async deleteCoupon(couponId: string, now: Date): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const existing = await tx
        .select({ id: coupons.id, code: coupons.code })
        .from(coupons)
        .where(and(eq(coupons.id, couponId), isNull(coupons.deletedAt)))
        .limit(1);
      if (existing.length === 0) return false;
      await tx
        .update(coupons)
        .set({
          code: tombstoneCouponCode(existing[0]!.code, couponId),
          isActive: false,
          deletedAt: now,
        })
        .where(eq(coupons.id, couponId));
      return true;
    });
  }

  async restoreCoupon(couponId: string): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const existing = await tx
        .select({ id: coupons.id, code: coupons.code })
        .from(coupons)
        .where(eq(coupons.id, couponId))
        .limit(1);
      if (existing.length === 0) return false;
      const baseCode = restoreCouponCodeCandidate(existing[0]!.code, couponId, false);
      const conflict = await tx
        .select({ id: coupons.id })
        .from(coupons)
        .where(and(eq(coupons.code, baseCode), ne(coupons.id, couponId)))
        .limit(1);
      const finalCode = restoreCouponCodeCandidate(existing[0]!.code, couponId, conflict.length > 0);
      await tx
        .update(coupons)
        .set({ code: finalCode, deletedAt: null })
        .where(eq(coupons.id, couponId));
      return true;
    });
  }

  /**
   * Lista alunos paginados no PostgreSQL: busca `ILIKE` por nome/e-mail e ordenação
   * determinística (`created_at DESC, id DESC`) com `COUNT(*)` para o total da paginação.
   * Carrega entitlements, saldo de créditos e traduções de produto apenas da página retornada.
   */
  async listStudents(
    locale: SupportedLocale,
    query: AdminStudentsQuery = {},
  ): Promise<AdminPagedResult<AdminStudentRecord>> {
    const pagination = normalizeAdminPagination(query);
    const search = normalizeSearchTerm(query.search);
    const pattern = search ? buildContainsPattern(search) : null;
    const where = pattern
      ? and(
          isNull(users.anonymizedAt),
          or(ilike(users.name, pattern), ilike(users.email, pattern)),
        )
      : isNull(users.anonymizedAt);

    const [countRows, userRows] = await Promise.all([
      this.db().select({ count: sql<number>`COUNT(*)::int` }).from(users).where(where),
      this.db()
        .select()
        .from(users)
        .where(where)
        .orderBy(desc(users.createdAt), desc(users.id))
        .limit(pagination.pageSize)
        .offset(pagination.offset),
    ]);

    const total = Number(countRows[0]?.count ?? 0);
    if (userRows.length === 0) {
      return Object.freeze({
        items: [] as readonly AdminStudentRecord[],
        total,
        page: pagination.page,
        pageSize: pagination.pageSize,
      });
    }

    const userIds = userRows.map((u) => u.id);
    const entRows = await this.db()
      .select()
      .from(entitlements)
      .where(inArray(entitlements.userId, userIds));
    const productIds = Array.from(new Set(entRows.map((e) => e.productId)));

    const [ledgerRows, prodTrs] = await Promise.all([
      this.db()
        .select({
          userId: lessonCreditLedger.userId,
          balance: sql<number>`COALESCE(SUM(${lessonCreditLedger.delta}), 0)::int`,
        })
        .from(lessonCreditLedger)
        .where(inArray(lessonCreditLedger.userId, userIds))
        .groupBy(lessonCreditLedger.userId),
      productIds.length > 0
        ? this.db()
            .select()
            .from(productTranslations)
            .where(inArray(productTranslations.productId, productIds))
        : Promise.resolve([] as (typeof productTranslations.$inferSelect)[]),
    ]);

    const balanceMap = new Map(ledgerRows.map((l) => [l.userId, Number(l.balance)]));
    const entByUser = new Map<string, Array<(typeof entRows)[number]>>();
    for (const ent of entRows) {
      const bucket = entByUser.get(ent.userId);
      if (bucket) bucket.push(ent);
      else entByUser.set(ent.userId, [ent]);
    }
    const trByProductLocale = new Map(prodTrs.map((t) => [`${t.productId}:${t.locale}`, t] as const));
    const trByProductFallback = new Map<string, (typeof prodTrs)[number]>();
    for (const tr of prodTrs) {
      if (!trByProductFallback.has(tr.productId)) trByProductFallback.set(tr.productId, tr);
    }

    const items = userRows.map((u) => {
      const userEnts = (entByUser.get(u.id) ?? []).map((e) => {
        const tr =
          trByProductLocale.get(`${e.productId}:${locale}`) ?? trByProductFallback.get(e.productId);
        return Object.freeze({
          id: e.id,
          productId: e.productId,
          productTitle: tr?.title ?? "Produto",
          sourceType: e.sourceType,
          status: e.status,
        });
      });

      return Object.freeze({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        preferredLocale: u.preferredLocale,
        creditBalance: balanceMap.get(u.id) ?? 0,
        activeEntitlements: userEnts,
        createdAt: u.createdAt.toISOString(),
      });
    });

    return Object.freeze({
      items,
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  }

  /**
   * Lista pedidos paginados no PostgreSQL: filtros de status e busca (`ILIKE` em aluno/e-mail ou
   * `EXISTS` no título do produto) rodam antes do `LIMIT/OFFSET`, com `COUNT(*)` para o total.
   */
  async listOrders(query: AdminOrdersQuery = {}): Promise<AdminPagedResult<AdminOrderSummary>> {
    const pagination = normalizeAdminPagination(query);
    const search = normalizeSearchTerm(query.search);
    const conditions: SQL[] = [];
    if (query.status) conditions.push(eq(orders.status, query.status));
    if (search) {
      const pattern = buildContainsPattern(search);
      const searchCondition = or(
        ilike(users.name, pattern),
        ilike(users.email, pattern),
        exists(
          this.db()
            .select({ found: sql`1` })
            .from(orderItems)
            .innerJoin(productTranslations, eq(productTranslations.productId, orderItems.productId))
            .where(
              and(eq(orderItems.orderId, orders.id), ilike(productTranslations.title, pattern)),
            ),
        ),
      );
      if (searchCondition) conditions.push(searchCondition);
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRows, orderRows] = await Promise.all([
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(orders)
        .innerJoin(users, eq(orders.userId, users.id))
        .where(where),
      this.db()
        .select({
          order: orders,
          studentName: users.name,
          studentEmail: users.email,
        })
        .from(orders)
        .innerJoin(users, eq(orders.userId, users.id))
        .where(where)
        .orderBy(desc(orders.createdAt), desc(orders.id))
        .limit(pagination.pageSize)
        .offset(pagination.offset),
    ]);

    const total = Number(countRows[0]?.count ?? 0);
    if (orderRows.length === 0) {
      return Object.freeze({
        items: [] as readonly AdminOrderSummary[],
        total,
        page: pagination.page,
        pageSize: pagination.pageSize,
      });
    }

    const orderIds = orderRows.map((row) => row.order.id);
    const itemRows = await this.db()
      .select()
      .from(orderItems)
      .where(inArray(orderItems.orderId, orderIds));
    const productIds = Array.from(new Set(itemRows.map((i) => i.productId)));
    const prodTrs: readonly (typeof productTranslations.$inferSelect)[] =
      productIds.length > 0
        ? await this.db()
            .select()
            .from(productTranslations)
            .where(inArray(productTranslations.productId, productIds))
        : [];

    const itemsByOrder = new Map<string, Array<(typeof itemRows)[number]>>();
    for (const item of itemRows) {
      const bucket = itemsByOrder.get(item.orderId);
      if (bucket) bucket.push(item);
      else itemsByOrder.set(item.orderId, [item]);
    }
    const trByProductLocale = new Map(prodTrs.map((t) => [`${t.productId}:${t.locale}`, t] as const));
    const trByProductFallback = new Map<string, (typeof prodTrs)[number]>();
    for (const tr of prodTrs) {
      if (!trByProductFallback.has(tr.productId)) trByProductFallback.set(tr.productId, tr);
    }

    const items = orderRows.map((row) => {
      const titles = (itemsByOrder.get(row.order.id) ?? []).map((i) => {
        const tr = trByProductLocale.get(`${i.productId}:pt`) ?? trByProductFallback.get(i.productId);
        return tr?.title ?? "Produto";
      });
      return Object.freeze({
        id: row.order.id,
        studentName: row.studentName,
        studentEmail: row.studentEmail,
        productTitles: titles.join(", ") || "—",
        status: row.order.status,
        totalCents: row.order.totalCents,
        paymentMethod: row.order.paymentMethod,
        createdAt: row.order.createdAt.toISOString(),
      });
    });

    return Object.freeze({
      items,
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  }

  /**
   * Lista mensagens de contato paginadas no PostgreSQL com busca `ILIKE` em nome, e-mail,
   * assunto e texto antes do `LIMIT/OFFSET`, devolvendo `total` para a paginação da API.
   */
  async listContactMessages(
    query: AdminContactMessagesQuery = {},
  ): Promise<AdminPagedResult<AdminContactMessageRecord>> {
    const pagination = normalizeAdminPagination(query);
    const search = normalizeSearchTerm(query.search);
    const pattern = search ? buildContainsPattern(search) : null;
    const where = pattern
      ? or(
          ilike(contactMessages.name, pattern),
          ilike(contactMessages.email, pattern),
          ilike(contactMessages.subject, pattern),
          ilike(contactMessages.message, pattern),
        )
      : undefined;

    const [countRows, rows] = await Promise.all([
      this.db().select({ count: sql<number>`COUNT(*)::int` }).from(contactMessages).where(where),
      this.db()
        .select()
        .from(contactMessages)
        .where(where)
        .orderBy(desc(contactMessages.createdAt), desc(contactMessages.id))
        .limit(pagination.pageSize)
        .offset(pagination.offset),
    ]);

    return Object.freeze({
      items: rows.map((m) =>
        Object.freeze({
          id: m.id,
          name: m.name,
          email: m.email,
          locale: m.locale,
          subject: m.subject,
          message: m.message,
          readAt: m.readAt ? m.readAt.toISOString() : null,
          readByUserId: m.readByUserId,
          createdAt: m.createdAt.toISOString(),
        }),
      ),
      total: Number(countRows[0]?.count ?? 0),
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  }

  /**
   * Conta as mensagens de contato ainda não lidas (`read_at IS NULL`) — alimenta o chip
   * numérico do item Mensagens na sidebar do Estúdio.
   *
   * @returns Total de mensagens não lidas (0 quando todas foram lidas).
   * @throws Propaga erros de consulta do PostgreSQL.
   * @example
   * const unread = await repo.countUnreadContactMessages(); // => 3
   */
  async countUnreadContactMessages(): Promise<number> {
    const rows = await this.db()
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(contactMessages)
      .where(isNull(contactMessages.readAt));
    return Number(rows[0]?.count ?? 0);
  }

  /**
   * Marca/desmarca uma mensagem de contato como lida.
   *
   * @param messageId Id da mensagem.
   * @param read `true` grava `read_at` + `read_by_user_id`; `false` limpa os dois.
   * @param adminUserId Ator que marcou como lida.
   * @param now Instante da marcação.
   * @returns `true` se a mensagem existia e foi atualizada.
   */
  async markContactMessageRead(
    messageId: string,
    read: boolean,
    adminUserId: string,
    now: Date,
  ): Promise<boolean> {
    const rows = await this.db()
      .update(contactMessages)
      .set({ readAt: read ? now : null, readByUserId: read ? adminUserId : null })
      .where(eq(contactMessages.id, messageId))
      .returning({ id: contactMessages.id });
    return rows.length > 0;
  }

  async grantManualEnrollment(input: {
    readonly id: string;
    readonly userId: string;
    readonly productId: string;
    readonly cohortId: string | null;
    readonly grantCredits: number;
    readonly adminUserId: string;
    readonly now: Date;
  }): Promise<Result<void, AppError>> {
    const [userExists, prodExists] = await Promise.all([
      this.db().select({ id: users.id }).from(users).where(eq(users.id, input.userId)).limit(1),
      this.db()
        .select({ id: products.id, creditsGranted: products.creditsGranted })
        .from(products)
        .where(eq(products.id, input.productId))
        .limit(1),
    ]);

    if (userExists.length === 0 || prodExists.length === 0) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.studentOrProductNotFound"));
    }

    await this.db().transaction(async (tx) => {
      await tx.insert(entitlements).values({
        id: input.id,
        userId: input.userId,
        productId: input.productId,
        cohortId: input.cohortId,
        sourceType: "MANUAL_GRANT",
        sourceId: input.id,
        status: "ACTIVE",
        grantedAt: input.now,
        grantedByAdminId: input.adminUserId,
      });

      const creditsToAdd =
        input.grantCredits > 0 ? input.grantCredits : prodExists[0]!.creditsGranted;
      if (creditsToAdd > 0) {
        await tx.insert(lessonCreditLedger).values({
          id: generateUuidV7(input.now.getTime()),
          userId: input.userId,
          delta: creditsToAdd,
          reason: "ADMIN_MANUAL_GRANT",
          referenceId: input.id,
          createdAt: input.now,
        });
      }
    });

    return ok(undefined);
  }

  async updateEntitlementStatus(
    entitlementId: string,
    status: "ACTIVE" | "REVOKED",
  ): Promise<boolean> {
    const rows = await this.db()
      .update(entitlements)
      .set({ status })
      .where(eq(entitlements.id, entitlementId))
      .returning({ id: entitlements.id });
    return rows.length > 0;
  }

  async updateUserRole(userId: string, role: UserRole): Promise<boolean> {
    const rows = await this.db()
      .update(users)
      .set({ role, updatedAt: new Date() })
      .where(and(eq(users.id, userId), isNull(users.anonymizedAt)))
      .returning({ id: users.id });
    return rows.length > 0;
  }

  // ==========================================================================
  // Configurações & Auditoria
  // ==========================================================================

  async getSiteSettings(): Promise<PublicSiteSettings> {
    const rows = await this.db()
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, "public_site_settings"))
      .limit(1);

    const raw = (rows[0]?.valueJson ?? {}) as Partial<PublicSiteSettings>;
    return Object.freeze({
      whatsappEnabled:
        typeof raw.whatsappEnabled === "boolean"
          ? raw.whatsappEnabled
          : DEFAULT_SETTINGS.whatsappEnabled,
      whatsappNumber:
        typeof raw.whatsappNumber === "string" || raw.whatsappNumber === null
          ? raw.whatsappNumber
          : DEFAULT_SETTINGS.whatsappNumber,
      whatsappMessagePt:
        typeof raw.whatsappMessagePt === "string" && raw.whatsappMessagePt.trim()
          ? raw.whatsappMessagePt
          : DEFAULT_SETTINGS.whatsappMessagePt,
      whatsappMessageIt:
        typeof raw.whatsappMessageIt === "string" && raw.whatsappMessageIt.trim()
          ? raw.whatsappMessageIt
          : DEFAULT_SETTINGS.whatsappMessageIt,
      contactEmail:
        typeof raw.contactEmail === "string" && raw.contactEmail.trim()
          ? raw.contactEmail
          : DEFAULT_SETTINGS.contactEmail,
    });
  }

  async saveSiteSettings(
    settings: PublicSiteSettings,
    adminUserId: string,
    now: Date,
  ): Promise<void> {
    await this.db()
      .insert(siteSettings)
      .values({
        key: "public_site_settings",
        valueJson: settings,
        updatedByUserId: adminUserId,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: {
          valueJson: settings,
          updatedByUserId: adminUserId,
          updatedAt: now,
        },
      });
  }

  /** Lê o valor bruto do tema configurável (`site_settings.ui_theme`) ou `undefined` se ausente. */
  async getUiThemeValue(): Promise<unknown> {
    const rows = await this.db()
      .select({ valueJson: siteSettings.valueJson })
      .from(siteSettings)
      .where(eq(siteSettings.key, UI_THEME_SETTING_KEY))
      .limit(1);
    return rows[0]?.valueJson;
  }

  /** Grava o tema configurável (`site_settings.ui_theme`) com upsert por chave. */
  async saveUiThemeValue(theme: UiThemeConfig, adminUserId: string, now: Date): Promise<void> {
    await this.db()
      .insert(siteSettings)
      .values({
        key: UI_THEME_SETTING_KEY,
        valueJson: theme,
        updatedByUserId: adminUserId,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { valueJson: theme, updatedByUserId: adminUserId, updatedAt: now },
      });
  }

  /** Lê o valor bruto do setting "Gerais" (`site_settings.general`) ou `undefined` se ausente. */
  async getGeneralSettingsValue(): Promise<unknown> {
    const rows = await this.db()
      .select({ valueJson: siteSettings.valueJson })
      .from(siteSettings)
      .where(eq(siteSettings.key, GENERAL_SETTINGS_KEY))
      .limit(1);
    return rows[0]?.valueJson;
  }

  /** Grava o setting "Gerais" (`site_settings.general`) com upsert por chave. */
  async saveGeneralSettingsValue(
    settings: GeneralSettings,
    adminUserId: string,
    now: Date,
  ): Promise<void> {
    await this.db()
      .insert(siteSettings)
      .values({
        key: GENERAL_SETTINGS_KEY,
        valueJson: settings,
        updatedByUserId: adminUserId,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { valueJson: settings, updatedByUserId: adminUserId, updatedAt: now },
      });
  }

  /**
   * Lista a trilha de auditoria paginada no PostgreSQL: busca `ILIKE` em ação, tipo de recurso
   * ou e-mail do ator antes do `LIMIT/OFFSET`, com `COUNT(*)` para o total da paginação.
   */
  async listAuditLogs(
    query: AdminAuditLogsQuery = {},
  ): Promise<AdminPagedResult<AdminAuditLogRecord>> {
    const pagination = normalizeAdminPagination(query);
    const search = normalizeSearchTerm(query.search);
    const pattern = search ? buildContainsPattern(search) : null;
    const where = pattern
      ? or(
          ilike(auditLogs.action, pattern),
          ilike(auditLogs.resourceType, pattern),
          ilike(users.email, pattern),
        )
      : undefined;

    const [countRows, rows] = await Promise.all([
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(where),
      this.db()
        .select({
          log: auditLogs,
          actorEmail: users.email,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(where)
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(pagination.pageSize)
        .offset(pagination.offset),
    ]);

    return Object.freeze({
      items: rows.map((r) =>
        Object.freeze({
          id: r.log.id,
          actorEmail: r.actorEmail,
          action: r.log.action,
          resourceType: r.log.resourceType,
          resourceId: r.log.resourceId,
          metadataSafe: r.log.metadataSafe,
          createdAt: r.log.createdAt.toISOString(),
        }),
      ),
      total: Number(countRows[0]?.count ?? 0),
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  }

  // ==========================================================================
  // Chaves de Bancos de Mídia em `integration_secrets`
  // ==========================================================================

  async listMediaIntegrationSecrets(): Promise<
    readonly { readonly provider: string; readonly apiKeyEncrypted: string | null; readonly keyHint: string | null }[]
  > {
    const rows = await this.db()
      .select({
        provider: integrationSecrets.provider,
        apiKeyEncrypted: integrationSecrets.apiKeyEncrypted,
        keyHint: integrationSecrets.keyHint,
      })
      .from(integrationSecrets)
      .where(inArray(integrationSecrets.provider, ["UNSPLASH", "PEXELS", "PIXABAY"]));
    return rows;
  }

  async upsertMediaIntegrationSecret(input: {
    readonly provider: StockMediaProvider;
    readonly apiKeyEncrypted: string;
    readonly keyHint: string;
    readonly adminUserId: string;
    readonly now: Date;
  }): Promise<void> {
    await this.db()
      .insert(integrationSecrets)
      .values({
        provider: input.provider,
        apiKeyEncrypted: input.apiKeyEncrypted,
        keyHint: input.keyHint,
        configJson: {},
        updatedByUserId: input.adminUserId,
        updatedAt: input.now,
      })
      .onConflictDoUpdate({
        target: integrationSecrets.provider,
        set: {
          apiKeyEncrypted: input.apiKeyEncrypted,
          keyHint: input.keyHint,
          updatedByUserId: input.adminUserId,
          updatedAt: input.now,
        },
      });
  }

  async deleteMediaIntegrationSecret(provider: StockMediaProvider): Promise<void> {
    await this.db()
      .delete(integrationSecrets)
      .where(eq(integrationSecrets.provider, provider));
  }

  async appendAuditLog(entry: {
    readonly id: string;
    readonly actorUserId: string;
    readonly action: string;
    readonly resourceType: string;
    readonly resourceId: string | null;
    readonly metadataSafe: Readonly<Record<string, unknown>>;
    readonly ipHash: string | null;
  }): Promise<void> {
    await this.db().insert(auditLogs).values({
      id: entry.id,
      actorUserId: entry.actorUserId,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      metadataSafe: entry.metadataSafe,
      ipHash: entry.ipHash,
    });
  }

  // Equipe interna do Estúdio (ADMIN/EDITOR) — item 5 do PO

  async listAdminUsers(query: AdminTeamQuery = {}): Promise<AdminPagedResult<AdminTeamMemberRecord>> {
    const pagination = normalizeAdminPagination(query);
    const search = normalizeSearchTerm(query.search);
    const pattern = search ? buildContainsPattern(search) : null;
    const baseWhere = and(inArray(users.role, ["ADMIN", "EDITOR"]), isNull(users.anonymizedAt));
    const where = pattern
      ? and(baseWhere, or(ilike(users.name, pattern), ilike(users.email, pattern)))
      : baseWhere;

    const [countRows, rows] = await Promise.all([
      this.db().select({ count: sql<number>`COUNT(*)::int` }).from(users).where(where),
      this.db()
        .select()
        .from(users)
        .where(where)
        .orderBy(desc(users.createdAt), desc(users.id))
        .limit(pagination.pageSize)
        .offset(pagination.offset),
    ]);

    return Object.freeze({
      items: rows.map(mapAdminTeamMember),
      total: Number(countRows[0]?.count ?? 0),
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  }

  async findAdminUserById(userId: string): Promise<AdminTeamMemberRecord | null> {
    const rows = await this.db()
      .select()
      .from(users)
      .where(
        and(
          eq(users.id, userId),
          inArray(users.role, ["ADMIN", "EDITOR"]),
          isNull(users.anonymizedAt),
        ),
      )
      .limit(1);
    return rows[0] ? mapAdminTeamMember(rows[0]) : null;
  }

  async findUserIdByEmail(email: string): Promise<string | null> {
    const rows = await this.db()
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    return rows[0]?.id ?? null;
  }

  async insertAdminUser(input: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly role: "ADMIN" | "EDITOR";
    readonly preferredLocale: SupportedLocale;
    readonly now: Date;
  }): Promise<AdminTeamMemberRecord> {
    const inserted = await this.db()
      .insert(users)
      .values({
        id: input.id,
        name: input.name,
        email: input.email,
        role: input.role,
        preferredLocale: input.preferredLocale,
        passwordHash: null,
        emailVerifiedAt: null,
        createdAt: input.now,
        updatedAt: input.now,
      })
      .returning();
    return mapAdminTeamMember(inserted[0]!);
  }

  async updateAdminUser(input: {
    readonly id: string;
    readonly name?: string;
    readonly role?: "ADMIN" | "EDITOR";
    readonly disabledAt?: Date | null;
    readonly now: Date;
  }): Promise<AdminTeamMemberRecord | null> {
    const updated = await this.db()
      .update(users)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.disabledAt !== undefined ? { disabledAt: input.disabledAt } : {}),
        updatedAt: input.now,
      })
      .where(
        and(
          eq(users.id, input.id),
          inArray(users.role, ["ADMIN", "EDITOR"]),
          isNull(users.anonymizedAt),
        ),
      )
      .returning();
    return updated[0] ? mapAdminTeamMember(updated[0]) : null;
  }

  async countActiveAdmins(): Promise<number> {
    const rows = await this.db()
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(users)
      .where(
        and(
          eq(users.role, "ADMIN"),
          isNull(users.disabledAt),
          isNull(users.anonymizedAt),
        ),
      );
    return Number(rows[0]?.count ?? 0);
  }

  async createPasswordResetToken(input: {
    readonly id: string;
    readonly userId: string;
    readonly tokenHash: string;
    readonly expiresAt: Date;
    readonly now: Date;
  }): Promise<void> {
    await this.db().insert(passwordResetTokens).values({
      id: input.id,
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      createdAt: input.now,
    });
  }

  async revokeAllSessionsForUser(userId: string, revokedAt: Date): Promise<void> {
    await this.db()
      .update(sessions)
      .set({ revokedAt })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  }

  // Clientes — alunos e gratuitos (item 6 do PO)

  /**
   * Lista clientes (`STUDENT` não anonimizados) paginados no SQL. `kind` é derivado por
   * `EXISTS` de entitlement ativo (`STUDENT`) ou ausência dele (`FREE`); contagem de acessos
   * ativos e saldo de créditos vêm de agregações apenas da página retornada (sem 1+N).
   *
   * @param query Busca `ILIKE` (nome/e-mail/telefone), filtro `type` e paginação.
   * @returns Página determinística (`created_at DESC, id DESC`) com `total`.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * await repo.listClients({ search: "maria", type: "FREE", page: 1, pageSize: 20 });
   */
  async listClients(query: AdminClientsQuery = {}): Promise<AdminPagedResult<AdminClientRecord>> {
    const pagination = normalizeAdminPagination(query);
    const search = normalizeSearchTerm(query.search);
    const pattern = search ? buildContainsPattern(search) : null;
    const activeEntitlementExists = sql`EXISTS (SELECT 1 FROM ${entitlements} e WHERE e.user_id = ${users.id} AND e.status = 'ACTIVE')`;
    const type = query.type ?? "ALL";
    const where = and(
      eq(users.role, "STUDENT"),
      isNull(users.anonymizedAt),
      type === "STUDENT"
        ? activeEntitlementExists
        : type === "FREE"
          ? sql`NOT (${activeEntitlementExists})`
          : undefined,
      pattern
        ? or(ilike(users.name, pattern), ilike(users.email, pattern), ilike(users.phone, pattern))
        : undefined,
    );

    const [countRows, rows] = await Promise.all([
      this.db().select({ count: sql<number>`COUNT(*)::int` }).from(users).where(where),
      this.db()
        .select()
        .from(users)
        .where(where)
        .orderBy(desc(users.createdAt), desc(users.id))
        .limit(pagination.pageSize)
        .offset(pagination.offset),
    ]);

    const total = Number(countRows[0]?.count ?? 0);
    if (rows.length === 0) {
      return Object.freeze({
        items: [] as readonly AdminClientRecord[],
        total,
        page: pagination.page,
        pageSize: pagination.pageSize,
      });
    }

    const userIds = rows.map((u) => u.id);
    const [entCounts, ledgerRows] = await Promise.all([
      this.db()
        .select({ userId: entitlements.userId, count: sql<number>`COUNT(*)::int` })
        .from(entitlements)
        .where(and(inArray(entitlements.userId, userIds), eq(entitlements.status, "ACTIVE")))
        .groupBy(entitlements.userId),
      this.db()
        .select({
          userId: lessonCreditLedger.userId,
          balance: sql<number>`COALESCE(SUM(${lessonCreditLedger.delta}), 0)::int`,
        })
        .from(lessonCreditLedger)
        .where(inArray(lessonCreditLedger.userId, userIds))
        .groupBy(lessonCreditLedger.userId),
    ]);

    const countByUser = new Map(entCounts.map((r) => [r.userId, Number(r.count)] as const));
    const balanceByUser = new Map(ledgerRows.map((r) => [r.userId, Number(r.balance)] as const));
    const items = rows.map((row) =>
      mapAdminClient(row, countByUser.get(row.id) ?? 0, balanceByUser.get(row.id) ?? 0),
    );

    return Object.freeze({
      items,
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  }

  /**
   * Lista assinaturas recorrentes paginadas no servidor (T11.2 — ADR-0015): busca `ILIKE`
   * (curingas escapados) em nome/e-mail do assinante ou título PT/IT do produto, filtro por
   * status, ordenação `created_at DESC, id DESC` e títulos carregados em lote (sem 1+N).
   *
   * @param query Busca, status e paginação (`page`/`pageSize`).
   * @returns Página de assinaturas com dados do assinante e do plano.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const page = await repo.listSubscriptions({ status: "ACTIVE", search: "maria", page: 1, pageSize: 20 });
   */
  async listSubscriptions(
    query: AdminSubscriptionsQuery = {},
  ): Promise<AdminPagedResult<AdminSubscriptionRecord>> {
    const pagination = normalizeAdminPagination(query);
    const search = normalizeSearchTerm(query.search);
    const conditions: SQL[] = [];
    if (query.status) conditions.push(eq(subscriptions.status, query.status));
    if (search) {
      const pattern = buildContainsPattern(search);
      const searchCondition = or(
        ilike(users.name, pattern),
        ilike(users.email, pattern),
        exists(
          this.db()
            .select({ found: sql`1` })
            .from(productTranslations)
            .where(
              and(
                eq(productTranslations.productId, subscriptions.productId),
                ilike(productTranslations.title, pattern),
              ),
            ),
        ),
      );
      if (searchCondition) conditions.push(searchCondition);
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRows, rows] = await Promise.all([
      this.db()
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(subscriptions)
        .innerJoin(users, eq(users.id, subscriptions.userId))
        .where(where),
      this.db()
        .select({
          subscription: subscriptions,
          userName: users.name,
          userEmail: users.email,
          priceCents: products.priceCents,
          billingInterval: products.billingInterval,
        })
        .from(subscriptions)
        .innerJoin(users, eq(users.id, subscriptions.userId))
        .innerJoin(products, eq(products.id, subscriptions.productId))
        .where(where)
        .orderBy(desc(subscriptions.createdAt), desc(subscriptions.id))
        .limit(pagination.pageSize)
        .offset(pagination.offset),
    ]);

    const total = Number(countRows[0]?.count ?? 0);
    if (rows.length === 0) {
      return Object.freeze({
        items: [] as readonly AdminSubscriptionRecord[],
        total,
        page: pagination.page,
        pageSize: pagination.pageSize,
      });
    }

    const productIds = Array.from(new Set(rows.map((row) => row.subscription.productId)));
    const translationRows = await this.db()
      .select({
        productId: productTranslations.productId,
        locale: productTranslations.locale,
        title: productTranslations.title,
      })
      .from(productTranslations)
      .where(inArray(productTranslations.productId, productIds));
    const titles = new Map<string, string>(
      translationRows.map((tr) => [`${tr.productId}:${tr.locale}`, tr.title] as const),
    );

    const items = rows.map((row) =>
      Object.freeze({
        id: row.subscription.id,
        userId: row.subscription.userId,
        userName: row.userName,
        userEmail: row.userEmail,
        productId: row.subscription.productId,
        productTitlePt: titles.get(`${row.subscription.productId}:pt`) ?? null,
        productTitleIt: titles.get(`${row.subscription.productId}:it`) ?? null,
        status: row.subscription.status,
        priceCents: Number(row.priceCents),
        billingInterval: row.billingInterval,
        currentPeriodStart: row.subscription.currentPeriodStart
          ? row.subscription.currentPeriodStart.toISOString()
          : null,
        currentPeriodEnd: row.subscription.currentPeriodEnd
          ? row.subscription.currentPeriodEnd.toISOString()
          : null,
        cancelAtPeriodEnd: row.subscription.cancelAtPeriodEnd,
        createdAt: row.subscription.createdAt.toISOString(),
        updatedAt: row.subscription.updatedAt.toISOString(),
      }),
    );

    return Object.freeze({
      items: Object.freeze(items),
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  }

  /**
   * Detalhe do cliente (`STUDENT` não anonimizado): entitlements com título do produto/turma
   * e os 10 pedidos mais recentes com títulos dos itens — consultas em lote, sem 1+N.
   *
   * @param userId Id do cliente.
   * @param locale Locale preferido dos títulos de produto (fallback para a outra tradução).
   * @returns Detalhe completo ou `null` quando não é cliente/inexistente.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * const detail = await repo.getClientDetail(userId, "pt");
   */
  async getClientDetail(
    userId: string,
    locale: SupportedLocale,
  ): Promise<AdminClientDetailRecord | null> {
    const userRows = await this.db()
      .select()
      .from(users)
      .where(and(eq(users.id, userId), eq(users.role, "STUDENT"), isNull(users.anonymizedAt)))
      .limit(1);
    const userRow = userRows[0];
    if (!userRow) return null;

    const [entRows, orderRows, ledgerRows] = await Promise.all([
      this.db()
        .select()
        .from(entitlements)
        .where(eq(entitlements.userId, userId))
        .orderBy(desc(entitlements.grantedAt), desc(entitlements.id)),
      this.db()
        .select()
        .from(orders)
        .where(eq(orders.userId, userId))
        .orderBy(desc(orders.createdAt), desc(orders.id))
        .limit(10),
      this.db()
        .select({ balance: sql<number>`COALESCE(SUM(${lessonCreditLedger.delta}), 0)::int` })
        .from(lessonCreditLedger)
        .where(eq(lessonCreditLedger.userId, userId)),
    ]);

    const orderIds = orderRows.map((o) => o.id);
    const orderItemRows =
      orderIds.length > 0
        ? await this.db().select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
        : [];

    const productIds = Array.from(
      new Set([...entRows.map((e) => e.productId), ...orderItemRows.map((i) => i.productId)]),
    );
    const cohortIds = Array.from(
      new Set(entRows.map((e) => e.cohortId).filter((id): id is string => id !== null)),
    );
    const [trRows, cohortRows] = await Promise.all([
      productIds.length > 0
        ? this.db().select().from(productTranslations).where(inArray(productTranslations.productId, productIds))
        : Promise.resolve([] as (typeof productTranslations.$inferSelect)[]),
      cohortIds.length > 0
        ? this.db().select({ id: cohorts.id, name: cohorts.name }).from(cohorts).where(inArray(cohorts.id, cohortIds))
        : Promise.resolve([] as Array<{ readonly id: string; readonly name: string }>),
    ]);

    const trByProductLocale = new Map(trRows.map((t) => [`${t.productId}:${t.locale}`, t] as const));
    const trByProductFallback = new Map<string, (typeof trRows)[number]>();
    for (const tr of trRows) {
      if (!trByProductFallback.has(tr.productId)) trByProductFallback.set(tr.productId, tr);
    }
    const titleFor = (productId: string): string =>
      (trByProductLocale.get(`${productId}:${locale}`) ?? trByProductFallback.get(productId))?.title ??
      "Produto";
    const cohortNameById = new Map(cohortRows.map((c) => [c.id, c.name] as const));

    const entitlementsList: AdminClientEntitlementRecord[] = entRows.map((e) =>
      Object.freeze({
        id: e.id,
        productId: e.productId,
        productTitle: titleFor(e.productId),
        cohortId: e.cohortId,
        cohortName: e.cohortId ? (cohortNameById.get(e.cohortId) ?? null) : null,
        sourceType: e.sourceType,
        status: e.status,
        grantedAt: e.grantedAt.toISOString(),
        expiresAt: e.expiresAt ? e.expiresAt.toISOString() : null,
      }),
    );

    const titlesByOrder = new Map<string, string[]>();
    for (const item of orderItemRows) {
      const bucket = titlesByOrder.get(item.orderId);
      if (bucket) bucket.push(titleFor(item.productId));
      else titlesByOrder.set(item.orderId, [titleFor(item.productId)]);
    }
    const orderSummaries: AdminClientOrderSummary[] = orderRows.map((o) =>
      Object.freeze({
        id: o.id,
        status: o.status,
        totalCents: o.totalCents,
        paymentMethod: o.paymentMethod,
        productTitles: (titlesByOrder.get(o.id) ?? []).join(", "),
        createdAt: o.createdAt.toISOString(),
      }),
    );

    const activeCount = entRows.filter((e) => e.status === "ACTIVE").length;
    return Object.freeze({
      ...mapAdminClient(userRow, activeCount, Number(ledgerRows[0]?.balance ?? 0)),
      contactEmail: userRow.contactEmail,
      entitlements: entitlementsList,
      orders: orderSummaries,
    });
  }

  /**
   * Insere um cliente manualmente (`role = STUDENT`, sem senha e sem e-mail verificado).
   *
   * @param input Id, nome, e-mail normalizado, telefone, CPF cifrado, locale e instante.
   * @returns Registro do cliente criado (`kind = FREE`, sem acessos nem créditos).
   * @throws Propaga erro do PostgreSQL (ex.: e-mail duplicado).
   * @example
   * await repo.insertClient({ id, name: "Maria", email: "maria@x.test", phone: null, cpfCnpjEncrypted: "…", preferredLocale: "pt", now });
   */
  async insertClient(input: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly phone: string | null;
    readonly cpfCnpjEncrypted: string;
    readonly preferredLocale: SupportedLocale;
    readonly now: Date;
  }): Promise<AdminClientRecord> {
    const inserted = await this.db()
      .insert(users)
      .values({
        id: input.id,
        name: input.name,
        email: input.email,
        role: "STUDENT",
        preferredLocale: input.preferredLocale,
        passwordHash: null,
        emailVerifiedAt: null,
        phone: input.phone,
        cpfCnpjEncrypted: input.cpfCnpjEncrypted,
        createdAt: input.now,
        updatedAt: input.now,
      })
      .returning();
    return mapAdminClient(inserted[0]!, 0, 0);
  }
}
