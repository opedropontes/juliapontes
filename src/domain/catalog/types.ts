import type { SupportedLocale } from "@/domain/identity/types";
import type { CefrLevel } from "@/domain/taxonomy/types";

export type ProductType =
  | "RECORDED_COURSE"
  | "DIGITAL_MATERIAL"
  | "LIVE_COHORT"
  | "SUBSCRIPTION_PLAN"
  | "PRIVATE_LESSON_PACK";

export type ProductDiscipline = "ITALIAN" | "PORTUGUESE" | "BOTH";

/**
 * Entidade vendável encapsulada por um produto (Estúdio IA v2, M3 — `juliapontes#111`).
 * `SUBSCRIPTION_PLAN` e `LESSON_PACK_101` são configurados no próprio produto (sem entidade alvo).
 */
export type ProductSellableType =
  | "MATERIAL"
  | "LESSON"
  | "COURSE"
  | "FORMATION"
  | "LIVE_CLASS"
  | "SUBSCRIPTION_PLAN"
  | "LESSON_PACK_101";
export type LanguageLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "ALL";
export type BillingInterval = "ONE_TIME" | "MONTHLY" | "ANNUAL";
export type CouponDiscountType = "PERCENTAGE" | "FIXED_CENTS";
export type OrderStatus = "PENDING" | "PAID" | "FAILED" | "REFUNDED" | "CHARGEBACK" | "CANCELED";
export type PaymentMethod = "PIX" | "CREDIT_CARD" | "BOLETO";
export type SubscriptionStatus = "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "EXPIRED";
export type EntitlementSource = "ORDER" | "SUBSCRIPTION" | "MANUAL_GRANT";
export type EntitlementStatus = "ACTIVE" | "REVOKED" | "EXPIRED";

export interface CohortSummary {
  readonly id: string;
  readonly productId: string;
  readonly name: string;
  readonly maxSeats: number;
  readonly enrolledCount: number;
  readonly remainingSeats: number;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly meetingProvider: "ZOOM" | "GOOGLE_MEET";
  readonly scheduleDescription: string;
}

export interface CommercialRuleRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly acceptedPaymentMethods: readonly PaymentMethod[];
  readonly maxInstallments: number;
  readonly minInstallmentCents: number;
  readonly pixDiscountPct: number;
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly deletedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OfferCampaignRecord {
  readonly id: string;
  readonly name: string;
  readonly badgePt: string | null;
  readonly badgeIt: string | null;
  readonly discountType: CouponDiscountType;
  readonly discountValue: number;
  readonly overrideCommercialRuleId: string | null;
  readonly applicableProductIds: readonly string[] | null;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly isActive: boolean;
  readonly deletedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface EffectiveCommercialConditions {
  readonly ruleId: string | null;
  readonly ruleName: string | null;
  readonly acceptedPaymentMethods: readonly PaymentMethod[];
  readonly maxInstallments: number;
  readonly minInstallmentCents: number;
  readonly pixDiscountPct: number;
  readonly overriddenByCampaign: boolean;
}

export interface ActiveCampaignSummary {
  readonly id: string;
  readonly name: string;
  readonly badge: string | null;
  readonly discountType: CouponDiscountType;
  readonly discountValue: number;
  readonly promotionalPriceCents: number;
  readonly discountCents: number;
  readonly endsAt: Date;
}

export interface CatalogProductSummary {
  readonly id: string;
  readonly productType: ProductType;
  readonly discipline: ProductDiscipline;
  readonly level: LanguageLevel;
  readonly cefrLevels: readonly CefrLevel[];
  readonly commercialRuleId: string | null;
  readonly effectiveConditions?: EffectiveCommercialConditions;
  readonly activeCampaign?: ActiveCampaignSummary | null;
  readonly priceCents: number;
  readonly currency: string;
  readonly billingInterval: BillingInterval;
  readonly maxInstallments: number;
  readonly creditsGranted: number;
  readonly includesAiTutor: boolean;
  readonly coverImagePath: string | null;
  readonly slug: string;
  readonly title: string;
  readonly subtitle: string;
  readonly resolvedLocale: SupportedLocale;
  readonly isFallback: boolean;
  readonly activeCohorts: readonly CohortSummary[];
}

export interface CatalogProductDetail extends CatalogProductSummary {
  readonly description: string;
  readonly highlights: readonly string[];
  readonly alternateSlugs: Readonly<Partial<Record<SupportedLocale, string>>>;
}

export interface CouponRecord {
  readonly id: string;
  readonly code: string;
  readonly discountType: CouponDiscountType;
  readonly discountValue: number;
  readonly maxUses: number | null;
  readonly currentUses: number;
  readonly validFrom: Date | null;
  readonly validUntil: Date | null;
  readonly applicableProductIds: readonly string[] | null;
  readonly stackableWithCampaign?: boolean;
  readonly isActive: boolean;
}

export interface OrderRecord {
  readonly id: string;
  readonly userId: string;
  readonly couponId: string | null;
  readonly campaignId?: string | null;
  readonly status: OrderStatus;
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly currency: string;
  readonly paymentMethod: PaymentMethod;
  readonly installments: number;
  readonly provider: string;
  readonly providerPaymentId: string | null;
  readonly providerCheckoutUrl: string | null;
  readonly pixCopyPaste: string | null;
  readonly idempotencyKey: string;
  readonly paidAt: Date | null;
  readonly createdAt: Date;
}

export interface EntitlementView {
  readonly id: string;
  readonly productId: string;
  readonly productSlug: string;
  readonly productTitle: string;
  readonly productType: ProductType;
  readonly includesAiTutor: boolean;
  readonly cohortName: string | null;
  readonly sourceType: EntitlementSource;
  readonly status: EntitlementStatus;
  readonly grantedAt: Date;
  readonly expiresAt: Date | null;
}

export interface OrderHistoryView {
  readonly id: string;
  readonly status: OrderStatus;
  readonly totalCents: number;
  readonly paymentMethod: PaymentMethod;
  readonly installments: number;
  readonly productTitle: string;
  readonly providerCheckoutUrl: string | null;
  readonly createdAt: Date;
}

export interface UserBillingSummary {
  readonly entitlements: readonly EntitlementView[];
  readonly recentOrders: readonly OrderHistoryView[];
  readonly availableLessonCredits: number;
}
