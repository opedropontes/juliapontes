import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import {
  buildOrderPaidEmailDedupeKey,
  buildOrderPaidEmailPayload,
} from "@/domain/billing/order-paid-email";
import {
  canTransitionOrder,
  mapAsaasEventToDirective,
} from "@/domain/billing/order-state-machine";
import { resolveEffectiveCommercialConditions } from "@/domain/billing/pricing";
import type {
  CatalogProductDetail,
  CatalogProductSummary,
  CohortSummary,
  CommercialRuleRecord,
  CouponRecord,
  OfferCampaignRecord,
  OrderRecord,
  OrderStatus,
  ProductDiscipline,
  ProductType,
  UserBillingSummary,
} from "@/domain/catalog/types";
import { selectTranslationWithFallback } from "@/domain/content/locale-fallback";
import type { SupportedLocale } from "@/domain/identity/types";
import type {
  CatalogBillingRepositoryPort,
  OrderPaidNotificationContext,
  OrderPaidNotificationPort,
  ReserveOrderTransactionInput,
  StalePendingOrderRecord,
  WebhookApplyResult,
} from "@/domain/ports/billing.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { normalizeCefrLevels } from "@/domain/shared/soft-delete";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  cohorts,
  commercialRules,
  couponRedemptions,
  coupons,
  entitlements,
  lessonCreditLedger,
  offerCampaigns,
  orderItems,
  orders,
  outboxJobs,
  paymentWebhookEvents,
  products,
  productTranslations,
  subscriptions,
  users,
} from "@/infrastructure/db/schema";

function mapCohort(row: typeof cohorts.$inferSelect, locale: SupportedLocale): CohortSummary {
  return Object.freeze({
    id: row.id,
    productId: row.productId,
    name: row.name,
    maxSeats: row.maxSeats,
    enrolledCount: row.enrolledCount,
    remainingSeats: Math.max(0, row.maxSeats - row.enrolledCount),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    meetingProvider: row.meetingProvider,
    scheduleDescription:
      locale === "it" ? row.scheduleDescriptionIt : row.scheduleDescriptionPt,
  });
}

function mapCommercialRule(row: typeof commercialRules.$inferSelect): CommercialRuleRecord {
  return Object.freeze({
    id: row.id,
    name: row.name,
    description: row.description,
    acceptedPaymentMethods: Object.freeze([...(row.acceptedPaymentMethodsJson ?? ["PIX", "CREDIT_CARD", "BOLETO"])]),
    maxInstallments: row.maxInstallments,
    minInstallmentCents: row.minInstallmentCents,
    pixDiscountPct: row.pixDiscountPct,
    isDefault: row.isDefault,
    isActive: row.isActive,
    deletedAt: row.deletedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

function mapOfferCampaign(row: typeof offerCampaigns.$inferSelect): OfferCampaignRecord {
  return Object.freeze({
    id: row.id,
    name: row.name,
    badgePt: row.badgePt,
    badgeIt: row.badgeIt,
    discountType: row.discountType,
    discountValue: row.discountValue,
    overrideCommercialRuleId: row.overrideCommercialRuleId,
    applicableProductIds: row.applicableProductIds ? Object.freeze([...row.applicableProductIds]) : null,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    isActive: row.isActive,
    deletedAt: row.deletedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

function mapOrder(row: typeof orders.$inferSelect): OrderRecord {
  return Object.freeze({
    id: row.id,
    userId: row.userId,
    couponId: row.couponId,
    campaignId: row.campaignId,
    status: row.status,
    subtotalCents: row.subtotalCents,
    discountCents: row.discountCents,
    totalCents: row.totalCents,
    currency: row.currency,
    paymentMethod: row.paymentMethod,
    installments: row.installments,
    provider: row.provider,
    providerPaymentId: row.providerPaymentId,
    providerCheckoutUrl: row.providerCheckoutUrl,
    pixCopyPaste: row.pixCopyPaste,
    idempotencyKey: row.idempotencyKey,
    paidAt: row.paidAt,
    createdAt: row.createdAt,
  });
}

/**
 * Adaptador Drizzle/PostgreSQL para `catalog` e `billing`.
 * Garante locks transacionais (`SELECT ... FOR UPDATE`) contra overbooking de turmas
 * e idempotência absoluta no processamento de webhooks, inclusive no enfileiramento
 * do e-mail pós-pagamento em `outbox_jobs` (`dedupe_key` única por pedido).
 */
export class PgCatalogBillingRepository
  implements CatalogBillingRepositoryPort, OrderPaidNotificationPort
{
  constructor(private readonly databaseUrl: string) {}

  private db() {
    return getDb(this.databaseUrl).db;
  }

  async listActiveCommercialRules(): Promise<readonly CommercialRuleRecord[]> {
    const rows = await this.db()
      .select()
      .from(commercialRules)
      .where(and(eq(commercialRules.isActive, true), isNull(commercialRules.deletedAt)))
      .orderBy(desc(commercialRules.isDefault), asc(commercialRules.name));
    return Object.freeze(rows.map(mapCommercialRule));
  }

  async listActiveOfferCampaigns(now: Date): Promise<readonly OfferCampaignRecord[]> {
    const rows = await this.db()
      .select()
      .from(offerCampaigns)
      .where(
        and(
          eq(offerCampaigns.isActive, true),
          isNull(offerCampaigns.deletedAt),
          lte(offerCampaigns.startsAt, now),
          gte(offerCampaigns.endsAt, now),
        ),
      )
      .orderBy(asc(offerCampaigns.endsAt));
    return Object.freeze(rows.map(mapOfferCampaign));
  }

  async listPublishedProducts(input: {
    readonly locale: SupportedLocale;
    readonly productType?: ProductType;
    readonly discipline?: ProductDiscipline;
  }): Promise<readonly CatalogProductSummary[]> {
    const conditions = [eq(products.status, "PUBLISHED"), isNull(products.deletedAt)];
    if (input.productType) conditions.push(eq(products.productType, input.productType));
    if (input.discipline) conditions.push(eq(products.discipline, input.discipline));

    const now = new Date();
    const [productRows, activeRules, activeCampaigns] = await Promise.all([
      this.db()
        .select()
        .from(products)
        .where(and(...conditions))
        .orderBy(asc(products.position), asc(products.createdAt)),
      this.listActiveCommercialRules(),
      this.listActiveOfferCampaigns(now),
    ]);

    if (productRows.length === 0) {
      return [];
    }

    const rulesById = new Map(activeRules.map((r) => [r.id, r]));
    const defaultRule = activeRules.find((r) => r.isDefault) ?? null;

    const ids = productRows.map((p) => p.id);
    const [translations, cohortRows] = await Promise.all([
      this.db()
        .select()
        .from(productTranslations)
        .where(inArray(productTranslations.productId, ids)),
      this.db()
        .select()
        .from(cohorts)
        .where(inArray(cohorts.productId, ids))
        .orderBy(asc(cohorts.startsAt)),
    ]);

    const translationsByProd = new Map<string, (typeof translations)[number][]>();
    for (const tr of translations) {
      const list = translationsByProd.get(tr.productId) ?? [];
      list.push(tr);
      translationsByProd.set(tr.productId, list);
    }

    const cohortsByProd = new Map<string, CohortSummary[]>();
    for (const row of cohortRows) {
      const list = cohortsByProd.get(row.productId) ?? [];
      list.push(mapCohort(row, input.locale));
      cohortsByProd.set(row.productId, list);
    }

    const result: CatalogProductSummary[] = [];
    for (const p of productRows) {
      const selected = selectTranslationWithFallback(
        translationsByProd.get(p.id) ?? [],
        input.locale,
      );
      if (!selected) continue;

      const resolved = resolveEffectiveCommercialConditions({
        productId: p.id,
        unitPriceCents: p.priceCents,
        fallbackMaxInstallments: p.maxInstallments,
        productRule: p.commercialRuleId ? rulesById.get(p.commercialRuleId) ?? null : null,
        defaultRule,
        allRulesById: rulesById,
        activeCampaigns,
        locale: input.locale,
        now,
      });

      const cefrLevels =
        p.cefrLevelsJson && p.cefrLevelsJson.length > 0
          ? normalizeCefrLevels(p.cefrLevelsJson)
          : p.level !== "ALL"
            ? normalizeCefrLevels([p.level])
            : [];

      result.push(
        Object.freeze({
          id: p.id,
          productType: p.productType,
          discipline: p.discipline,
          level: p.level,
          cefrLevels,
          commercialRuleId: p.commercialRuleId,
          effectiveConditions: resolved.conditions,
          activeCampaign: resolved.campaignSummary,
          priceCents: p.priceCents,
          currency: p.currency,
          billingInterval: p.billingInterval,
          maxInstallments: resolved.conditions.maxInstallments,
          creditsGranted: p.creditsGranted,
          includesAiTutor: p.includesAiTutor,
          coverImagePath: p.coverImagePath,
          slug: selected.translation.slug,
          title: selected.translation.title,
          subtitle: selected.translation.subtitle,
          resolvedLocale: selected.resolvedLocale,
          isFallback: selected.isFallback,
          activeCohorts: Object.freeze(cohortsByProd.get(p.id) ?? []),
        }),
      );
    }

    return Object.freeze(result);
  }

  private async hydrateProductDetail(
    productRow: typeof products.$inferSelect,
    locale: SupportedLocale,
  ): Promise<CatalogProductDetail | null> {
    const now = new Date();
    const [allTranslations, cohortRows, activeRules, activeCampaigns] = await Promise.all([
      this.db()
        .select()
        .from(productTranslations)
        .where(eq(productTranslations.productId, productRow.id)),
      this.db()
        .select()
        .from(cohorts)
        .where(eq(cohorts.productId, productRow.id))
        .orderBy(asc(cohorts.startsAt)),
      this.listActiveCommercialRules(),
      this.listActiveOfferCampaigns(now),
    ]);

    const selected = selectTranslationWithFallback(allTranslations, locale);
    if (!selected) return null;

    const rulesById = new Map(activeRules.map((r) => [r.id, r]));
    const defaultRule = activeRules.find((r) => r.isDefault) ?? null;
    const resolved = resolveEffectiveCommercialConditions({
      productId: productRow.id,
      unitPriceCents: productRow.priceCents,
      fallbackMaxInstallments: productRow.maxInstallments,
      productRule: productRow.commercialRuleId
        ? rulesById.get(productRow.commercialRuleId) ?? null
        : null,
      defaultRule,
      allRulesById: rulesById,
      activeCampaigns,
      locale,
      now,
    });

    const cefrLevels =
      productRow.cefrLevelsJson && productRow.cefrLevelsJson.length > 0
        ? normalizeCefrLevels(productRow.cefrLevelsJson)
        : productRow.level !== "ALL"
          ? normalizeCefrLevels([productRow.level])
          : [];

    const alternateSlugs: Partial<Record<SupportedLocale, string>> = {};
    for (const tr of allTranslations) {
      alternateSlugs[tr.locale] = tr.slug;
    }

    return Object.freeze({
      id: productRow.id,
      productType: productRow.productType,
      discipline: productRow.discipline,
      level: productRow.level,
      cefrLevels,
      commercialRuleId: productRow.commercialRuleId,
      effectiveConditions: resolved.conditions,
      activeCampaign: resolved.campaignSummary,
      priceCents: productRow.priceCents,
      currency: productRow.currency,
      billingInterval: productRow.billingInterval,
      maxInstallments: resolved.conditions.maxInstallments,
      creditsGranted: productRow.creditsGranted,
      includesAiTutor: productRow.includesAiTutor,
      coverImagePath: productRow.coverImagePath,
      slug: selected.translation.slug,
      title: selected.translation.title,
      subtitle: selected.translation.subtitle,
      description: selected.translation.description,
      highlights: selected.translation.highlightsJson,
      resolvedLocale: selected.resolvedLocale,
      isFallback: selected.isFallback,
      activeCohorts: Object.freeze(cohortRows.map((c) => mapCohort(c, locale))),
      alternateSlugs: Object.freeze(alternateSlugs),
    });
  }

  async findPublishedProductBySlug(
    slug: string,
    locale: SupportedLocale,
  ): Promise<CatalogProductDetail | null> {
    const matched = await this.db()
      .select({ product: products, translation: productTranslations })
      .from(productTranslations)
      .innerJoin(products, eq(productTranslations.productId, products.id))
      .where(
        and(
          eq(productTranslations.slug, slug),
          eq(products.status, "PUBLISHED"),
          isNull(products.deletedAt),
        ),
      )
      .limit(2);

    const first = matched.find((r) => r.translation.locale === locale) ?? matched[0];
    if (!first) return null;

    return this.hydrateProductDetail(first.product, locale);
  }

  async findPublishedProductById(
    productId: string,
    locale: SupportedLocale,
  ): Promise<CatalogProductDetail | null> {
    const rows = await this.db()
      .select()
      .from(products)
      .where(
        and(
          eq(products.id, productId),
          eq(products.status, "PUBLISHED"),
          isNull(products.deletedAt),
        ),
      )
      .limit(1);

    return rows[0] ? this.hydrateProductDetail(rows[0], locale) : null;
  }

  async findCouponByCode(normalizedCode: string): Promise<CouponRecord | null> {
    const rows = await this.db()
      .select()
      .from(coupons)
      .where(and(eq(coupons.code, normalizedCode), isNull(coupons.deletedAt)))
      .limit(1);
    return rows[0] ? Object.freeze(rows[0]) : null;
  }

  async findOrderByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<OrderRecord | null> {
    const rows = await this.db()
      .select()
      .from(orders)
      .where(and(eq(orders.userId, userId), eq(orders.idempotencyKey, idempotencyKey)))
      .limit(1);
    return rows[0] ? mapOrder(rows[0]) : null;
  }

  async reserveOrderAtomically(
    input: ReserveOrderTransactionInput,
  ): Promise<Result<OrderRecord, AppError>> {
    return this.db().transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.userId, input.userId),
            eq(orders.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);

      if (existing[0]) {
        return ok(mapOrder(existing[0]));
      }

      // Lock transacional de vaga na turma ao vivo (STRIDE §1.2 — zero overbooking)
      if (input.cohortId) {
        const lockedCohorts = await tx
          .select()
          .from(cohorts)
          .where(and(eq(cohorts.id, input.cohortId), eq(cohorts.productId, input.productId)))
          .for("update")
          .limit(1);

        const cohort = lockedCohorts[0];
        if (!cohort) {
          return err(createAppError("NOT_FOUND", 404, "billing.errors.cohortNotFound"));
        }

        if (cohort.enrolledCount >= cohort.maxSeats) {
          return err(createAppError("CONFLICT_COHORT_FULL", 409, "billing.errors.cohortFull"));
        }

        await tx
          .update(cohorts)
          .set({
            enrolledCount: cohort.enrolledCount + 1,
            updatedAt: input.now,
          })
          .where(eq(cohorts.id, cohort.id));
      }

      let singleUseCouponId: string | null = null;
      if (input.couponId) {
        const lockedCoupons = await tx
          .select()
          .from(coupons)
          .where(eq(coupons.id, input.couponId))
          .for("update")
          .limit(1);

        const coupon = lockedCoupons[0];
        if (
          !coupon ||
          !coupon.isActive ||
          (coupon.maxUses !== null && coupon.currentUses >= coupon.maxUses)
        ) {
          return err(createAppError("COUPON_INVALID", 422, "billing.errors.couponInvalid"));
        }

        if (coupon.singleUsePerPerson) {
          const cpfHash = input.cpfHash ?? null;
          const clash = await tx
            .select({ id: couponRedemptions.id })
            .from(couponRedemptions)
            .where(
              and(
                eq(couponRedemptions.couponId, coupon.id),
                cpfHash
                  ? or(
                      eq(couponRedemptions.userId, input.userId),
                      eq(couponRedemptions.cpfHash, cpfHash),
                    )
                  : eq(couponRedemptions.userId, input.userId),
              ),
            )
            .limit(1);
          if (clash.length > 0) {
            return err(
              createAppError("COUPON_INVALID", 422, "billing.errors.couponAlreadyUsedByCustomer"),
            );
          }
          singleUseCouponId = coupon.id;
        }

        await tx
          .update(coupons)
          .set({ currentUses: coupon.currentUses + 1 })
          .where(eq(coupons.id, coupon.id));
      }

      await tx
        .update(users)
        .set({
          cpfCnpjEncrypted: input.cpfCnpjEncrypted,
          phone: input.phone,
          updatedAt: input.now,
        })
        .where(eq(users.id, input.userId));

      const createdOrders = await tx
        .insert(orders)
        .values({
          id: input.orderId,
          userId: input.userId,
          couponId: input.couponId,
          campaignId: input.campaignId ?? null,
          status: "PENDING",
          subtotalCents: input.subtotalCents,
          discountCents: input.discountCents,
          totalCents: input.totalCents,
          currency: "BRL",
          paymentMethod: input.paymentMethod,
          installments: input.installments,
          provider: "ASAAS",
          idempotencyKey: input.idempotencyKey,
          createdAt: input.now,
          updatedAt: input.now,
        })
        .returning();

      const createdOrder = createdOrders[0];
      if (!createdOrder) {
        return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
      }

      await tx.insert(orderItems).values({
        id: input.orderItemId,
        orderId: createdOrder.id,
        productId: input.productId,
        cohortId: input.cohortId,
        unitPriceCents: input.subtotalCents,
        quantity: 1,
      });

      if (singleUseCouponId) {
        await tx.insert(couponRedemptions).values({
          id: generateUuidV7(input.now.getTime()),
          couponId: singleUseCouponId,
          userId: input.userId,
          orderId: createdOrder.id,
          cpfHash: input.cpfHash ?? null,
          createdAt: input.now,
        });
      }

      return ok(mapOrder(createdOrder));
    });
  }

  async attachGatewayPaymentToOrder(input: {
    readonly orderId: string;
    readonly userId: string;
    readonly productId: string;
    readonly provider: string;
    readonly providerPaymentId: string;
    readonly providerSubscriptionId: string | null;
    readonly checkoutUrl: string;
    readonly pixCopyPaste: string | null;
    readonly now: Date;
  }): Promise<OrderRecord> {
    return this.db().transaction(async (tx) => {
      const updated = await tx
        .update(orders)
        .set({
          provider: input.provider,
          providerPaymentId: input.providerPaymentId,
          providerCheckoutUrl: input.checkoutUrl,
          pixCopyPaste: input.pixCopyPaste,
          updatedAt: input.now,
        })
        .where(eq(orders.id, input.orderId))
        .returning();

      if (input.providerSubscriptionId) {
        await tx
          .insert(subscriptions)
          .values({
            id: generateUuidV7(input.now.getTime()),
            userId: input.userId,
            productId: input.productId,
            provider: input.provider,
            providerSubscriptionId: input.providerSubscriptionId,
            status: "TRIALING",
            createdAt: input.now,
            updatedAt: input.now,
          })
          .onConflictDoNothing();
      }

      const row = updated[0];
      if (!row) {
        throw new Error("Pedido não encontrado ao vincular pagamento.");
      }
      return mapOrder(row);
    });
  }

  async markOrderFailedAndReleaseResources(orderId: string, now: Date): Promise<void> {
    await this.db().transaction(async (tx) => {
      const lockedOrders = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .for("update")
        .limit(1);

      const order = lockedOrders[0];
      if (!order || order.status !== "PENDING") return;

      await tx
        .update(orders)
        .set({ status: "FAILED", updatedAt: now })
        .where(eq(orders.id, orderId));

      const items = await tx
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, orderId));

      for (const item of items) {
        if (item.cohortId) {
          await tx
            .update(cohorts)
            .set({
              enrolledCount: sql`GREATEST(0, ${cohorts.enrolledCount} - 1)`,
              updatedAt: now,
            })
            .where(eq(cohorts.id, item.cohortId));
        }
      }

      if (order.couponId) {
        await tx
          .update(coupons)
          .set({ currentUses: sql`GREATEST(0, ${coupons.currentUses} - 1)` })
          .where(eq(coupons.id, order.couponId));
        await tx.delete(couponRedemptions).where(eq(couponRedemptions.orderId, orderId));
      }
    });
  }

  async applyPaymentWebhookAtomically(input: {
    readonly provider: string;
    readonly providerEventId: string;
    readonly eventType: string;
    readonly providerPaymentId: string;
    readonly providerSubscriptionId: string | null;
    readonly expectedUserId?: string;
    readonly rawPayload: Readonly<Record<string, unknown>>;
    readonly now: Date;
  }): Promise<Result<WebhookApplyResult, AppError>> {
    return this.db().transaction(async (tx) => {
      if (input.expectedUserId) {
        const ownerRows = await tx
          .select({ userId: orders.userId })
          .from(orders)
          .where(eq(orders.providerPaymentId, input.providerPaymentId))
          .limit(1);
        if (!ownerRows[0] || ownerRows[0].userId !== input.expectedUserId) {
          return err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden"));
        }
      }

      // Idempotência absoluta por (provider, providerEventId)
      const inserted = await tx
        .insert(paymentWebhookEvents)
        .values({
          id: generateUuidV7(input.now.getTime()),
          provider: input.provider,
          providerEventId: input.providerEventId,
          eventType: input.eventType,
          payloadJson: input.rawPayload,
          processedAt: input.now,
        })
        .onConflictDoNothing()
        .returning({ id: paymentWebhookEvents.id });

      if (inserted.length === 0) {
        return ok({
          duplicate: true,
          orderId: null,
          nextStatus: null,
          grantedEntitlement: false,
          creditsAdded: 0,
        });
      }

      const directive = mapAsaasEventToDirective(input.eventType);
      if (directive === "IGNORE") {
        return ok({
          duplicate: false,
          orderId: null,
          nextStatus: null,
          grantedEntitlement: false,
          creditsAdded: 0,
        });
      }

      const orderRows = await tx
        .select()
        .from(orders)
        .where(eq(orders.providerPaymentId, input.providerPaymentId))
        .for("update")
        .limit(1);

      const order = orderRows[0];
      if (!order) {
        return ok({
          duplicate: false,
          orderId: null,
          nextStatus: null,
          grantedEntitlement: false,
          creditsAdded: 0,
        });
      }

      const targetStatus: OrderStatus =
        directive === "MARK_PAID"
          ? "PAID"
          : directive === "MARK_REFUNDED"
            ? "REFUNDED"
            : directive === "MARK_CHARGEBACK"
              ? "CHARGEBACK"
              : directive === "MARK_CANCELED"
                ? "CANCELED"
                : "FAILED";

      if (!canTransitionOrder(order.status, targetStatus)) {
        return ok({
          duplicate: false,
          orderId: order.id,
          nextStatus: order.status,
          grantedEntitlement: false,
          creditsAdded: 0,
        });
      }

      await tx
        .update(orders)
        .set({
          status: targetStatus,
          ...(targetStatus === "PAID" ? { paidAt: input.now } : {}),
          updatedAt: input.now,
        })
        .where(eq(orders.id, order.id));

      const items = await tx
        .select({
          item: orderItems,
          product: products,
        })
        .from(orderItems)
        .innerJoin(products, eq(orderItems.productId, products.id))
        .where(eq(orderItems.orderId, order.id));

      let grantedEntitlement = false;
      let creditsAdded = 0;

      if (targetStatus === "PAID") {
        for (const { item, product } of items) {
          let sourceType: "ORDER" | "SUBSCRIPTION" = "ORDER";
          let sourceId = order.id;
          let expiresAt: Date | null = null;

          if (input.providerSubscriptionId || product.billingInterval !== "ONE_TIME") {
            const subRows = input.providerSubscriptionId
              ? await tx
                  .select()
                  .from(subscriptions)
                  .where(eq(subscriptions.providerSubscriptionId, input.providerSubscriptionId))
                  .limit(1)
              : await tx
                  .select()
                  .from(subscriptions)
                  .where(
                    and(
                      eq(subscriptions.userId, order.userId),
                      eq(subscriptions.productId, product.id),
                    ),
                  )
                  .orderBy(desc(subscriptions.createdAt))
                  .limit(1);

            const sub = subRows[0];
            const periodDays = product.billingInterval === "ANNUAL" ? 365 : 31;
            expiresAt = new Date(input.now.getTime() + periodDays * 24 * 60 * 60 * 1000);
            if (sub) {
              sourceType = "SUBSCRIPTION";
              sourceId = sub.id;
              await tx
                .update(subscriptions)
                .set({
                  status: "ACTIVE",
                  currentPeriodStart: input.now,
                  currentPeriodEnd: expiresAt,
                  updatedAt: input.now,
                })
                .where(eq(subscriptions.id, sub.id));
            }
          }

          await tx
            .insert(entitlements)
            .values({
              id: generateUuidV7(input.now.getTime()),
              userId: order.userId,
              productId: product.id,
              cohortId: item.cohortId,
              sourceType,
              sourceId,
              status: "ACTIVE",
              grantedAt: input.now,
              expiresAt,
            })
            .onConflictDoUpdate({
              target: [
                entitlements.userId,
                entitlements.productId,
                entitlements.sourceType,
                entitlements.sourceId,
              ],
              set: { status: "ACTIVE", expiresAt },
            });
          grantedEntitlement = true;

          if (product.creditsGranted > 0) {
            const creditInserted = await tx
              .insert(lessonCreditLedger)
              .values({
                id: generateUuidV7(input.now.getTime()),
                userId: order.userId,
                delta: product.creditsGranted,
                reason: "ORDER_PACKAGE_GRANT",
                referenceId: order.id,
                createdAt: input.now,
              })
              .onConflictDoNothing()
              .returning({ id: lessonCreditLedger.id });

            if (creditInserted.length > 0) {
              creditsAdded += product.creditsGranted;
            }
          }
        }

        // Contrato §2.3 / fluxo crítico §2: enfileira o e-mail pós-pagamento na MESMA transação
        // da transição PENDING→PAID. A `dedupe_key` única por pedido garante no máximo um e-mail
        // mesmo sob replay do webhook ou concorrência de eventos distintos do provedor.
        const payerRows = await tx
          .select({ preferredLocale: users.preferredLocale })
          .from(users)
          .where(eq(users.id, order.userId))
          .limit(1);
        const payerLocale: SupportedLocale = payerRows[0]?.preferredLocale ?? "pt";

        await tx
          .insert(outboxJobs)
          .values({
            id: generateUuidV7(input.now.getTime()),
            jobType: "SEND_EMAIL",
            dedupeKey: buildOrderPaidEmailDedupeKey(order.id),
            payloadJson: buildOrderPaidEmailPayload({ orderId: order.id, locale: payerLocale }),
            nextRunAt: input.now,
            createdAt: input.now,
            updatedAt: input.now,
          })
          .onConflictDoNothing();
      } else {
        // Estorno, chargeback, falha ou cancelamento: revoga acessos e libera vaga na turma
        await tx
          .update(entitlements)
          .set({ status: "REVOKED" })
          .where(and(eq(entitlements.userId, order.userId), eq(entitlements.sourceId, order.id)));
        // Libera o resgate do cupom de uso único por pessoa (pode ser reutilizado)
        await tx.delete(couponRedemptions).where(eq(couponRedemptions.orderId, order.id));

        for (const { item, product } of items) {
          if (item.cohortId) {
            await tx
              .update(cohorts)
              .set({
                enrolledCount: sql`GREATEST(0, ${cohorts.enrolledCount} - 1)`,
                updatedAt: input.now,
              })
              .where(eq(cohorts.id, item.cohortId));
          }

          if (
            (targetStatus === "REFUNDED" || targetStatus === "CHARGEBACK") &&
            product.creditsGranted > 0
          ) {
            await tx
              .insert(lessonCreditLedger)
              .values({
                id: generateUuidV7(input.now.getTime()),
                userId: order.userId,
                delta: -product.creditsGranted,
                reason: "ORDER_REFUND_REVERSAL",
                referenceId: order.id,
                createdAt: input.now,
              })
              .onConflictDoNothing();
          }

          if (product.billingInterval !== "ONE_TIME") {
            const nextSubStatus =
              targetStatus === "FAILED"
                ? "PAST_DUE"
                : targetStatus === "CANCELED"
                  ? "CANCELED"
                  : "EXPIRED";
            const updatedSubs = await tx
              .update(subscriptions)
              .set({ status: nextSubStatus, updatedAt: input.now })
              .where(
                and(
                  eq(subscriptions.userId, order.userId),
                  eq(subscriptions.productId, product.id),
                ),
              )
              .returning({ id: subscriptions.id });

            const subIds = updatedSubs.map((s) => s.id);
            if (subIds.length > 0) {
              await tx
                .update(entitlements)
                .set({ status: "REVOKED" })
                .where(
                  and(
                    eq(entitlements.userId, order.userId),
                    eq(entitlements.sourceType, "SUBSCRIPTION"),
                    inArray(entitlements.sourceId, subIds),
                  ),
                );
            }
          }
        }
      }

      await tx.insert(auditLogs).values({
        id: generateUuidV7(input.now.getTime()),
        actorUserId: order.userId,
        action: `BILLING_ORDER_${targetStatus}`,
        resourceType: "order",
        resourceId: order.id,
        metadataSafe: {
          provider: input.provider,
          eventType: input.eventType,
          creditsAdded,
        },
        ipHash: null,
        createdAt: input.now,
      });

      return ok({
        duplicate: false,
        orderId: order.id,
        nextStatus: targetStatus,
        grantedEntitlement,
        creditsAdded,
      });
    });
  }

  async listStalePendingOrders(
    olderThan: Date,
    limit: number = 25,
  ): Promise<readonly StalePendingOrderRecord[]> {
    const rows = await this.db()
      .select({
        orderId: orders.id,
        providerPaymentId: orders.providerPaymentId,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(and(eq(orders.status, "PENDING"), lt(orders.createdAt, olderThan)))
      .orderBy(asc(orders.createdAt))
      .limit(limit);

    return Object.freeze(
      rows
        .filter((r): r is { orderId: string; providerPaymentId: string; createdAt: Date } =>
          Boolean(r.providerPaymentId),
        )
        .map((r) => Object.freeze(r)),
    );
  }

  /**
   * Lê o contexto do e-mail de pagamento confirmado (pedido + comprador + produto) somente
   * enquanto o pedido estiver `PAID`; pedidos estornados/contestados não recebem o e-mail.
   *
   * @param orderId - Identificador do pedido (`orders.id`).
   * @returns Contexto congelado ou `null` se o pedido não existir, não tiver itens ou não estiver `PAID`.
   * @throws Propaga erros de banco (o processador do outbox reaplica com backoff).
   * @example
   * const ctx = await repo.findOrderPaidNotificationContext("01950500-0000-7000-8000-0000000000bb");
   * // => { orderId, toEmail: "aluno@exemplo.com", productTitle: "Pacote 4 Aulas...", totalCents: 56000, ... }
   */
  async findOrderPaidNotificationContext(
    orderId: string,
  ): Promise<OrderPaidNotificationContext | null> {
    const rows = await this.db()
      .select({ order: orders, user: users })
      .from(orders)
      .innerJoin(users, eq(orders.userId, users.id))
      .where(and(eq(orders.id, orderId), eq(orders.status, "PAID")))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    const itemRows = await this.db()
      .select({ product: products })
      .from(orderItems)
      .innerJoin(products, eq(orderItems.productId, products.id))
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.id))
      .limit(1);

    const product = itemRows[0]?.product;
    if (!product) return null;

    const locale: SupportedLocale = row.user.preferredLocale === "it" ? "it" : "pt";
    const translations = await this.db()
      .select()
      .from(productTranslations)
      .where(eq(productTranslations.productId, product.id));
    const selected = selectTranslationWithFallback(translations, locale);

    return Object.freeze({
      orderId: row.order.id,
      userId: row.user.id,
      toEmail: row.user.email,
      recipientName: row.user.name,
      locale,
      productTitle: selected?.translation.title ?? "Produto",
      productType: product.productType,
      totalCents: row.order.totalCents,
      paymentMethod: row.order.paymentMethod,
      installments: row.order.installments,
      paidAt: row.order.paidAt,
    });
  }

  async getUserBillingSummary(
    userId: string,
    locale: SupportedLocale,
  ): Promise<UserBillingSummary> {
    const [entRows, ordRows, creditSumRows] = await Promise.all([
      this.db()
        .select({
          entitlement: entitlements,
          product: products,
          cohort: cohorts,
        })
        .from(entitlements)
        .innerJoin(products, eq(entitlements.productId, products.id))
        .leftJoin(cohorts, eq(entitlements.cohortId, cohorts.id))
        .where(and(eq(entitlements.userId, userId), eq(entitlements.status, "ACTIVE")))
        .orderBy(desc(entitlements.grantedAt)),
      this.db()
        .select({
          order: orders,
          item: orderItems,
        })
        .from(orders)
        .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
        .where(eq(orders.userId, userId))
        .orderBy(desc(orders.createdAt))
        .limit(10),
      this.db()
        .select({
          balance: sql<number>`COALESCE(SUM(${lessonCreditLedger.delta}), 0)::int`,
        })
        .from(lessonCreditLedger)
        .where(eq(lessonCreditLedger.userId, userId)),
    ]);

    const productIds = [
      ...new Set([
        ...entRows.map((r) => r.product.id),
        ...ordRows.map((r) => r.item.productId),
      ]),
    ];

    const translations =
      productIds.length > 0
        ? await this.db()
            .select()
            .from(productTranslations)
            .where(inArray(productTranslations.productId, productIds))
        : [];

    const trByProd = new Map<string, (typeof translations)[number][]>();
    for (const tr of translations) {
      const list = trByProd.get(tr.productId) ?? [];
      list.push(tr);
      trByProd.set(tr.productId, list);
    }

    const mappedEntitlements = entRows.map(({ entitlement, product, cohort }) => {
      const selected = selectTranslationWithFallback(trByProd.get(product.id) ?? [], locale);
      return Object.freeze({
        id: entitlement.id,
        productId: product.id,
        productSlug: selected?.translation.slug ?? "",
        productTitle: selected?.translation.title ?? "Produto",
        productType: product.productType,
        includesAiTutor: product.includesAiTutor,
        cohortName: cohort?.name ?? null,
        sourceType: entitlement.sourceType,
        status: entitlement.status,
        grantedAt: entitlement.grantedAt,
        expiresAt: entitlement.expiresAt,
      });
    });

    const mappedOrders = ordRows.map(({ order, item }) => {
      const selected = selectTranslationWithFallback(trByProd.get(item.productId) ?? [], locale);
      return Object.freeze({
        id: order.id,
        status: order.status,
        totalCents: order.totalCents,
        paymentMethod: order.paymentMethod,
        installments: order.installments,
        productTitle: selected?.translation.title ?? "Produto",
        providerCheckoutUrl: order.providerCheckoutUrl,
        createdAt: order.createdAt,
      });
    });

    const availableLessonCredits = Math.max(0, Number(creditSumRows[0]?.balance ?? 0));

    return Object.freeze({
      entitlements: Object.freeze(mappedEntitlements),
      recentOrders: Object.freeze(mappedOrders),
      availableLessonCredits,
    });
  }
}
