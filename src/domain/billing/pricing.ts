import type {
  BillingInterval,
  CouponRecord,
  PaymentMethod,
} from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

export interface PricingCalculation {
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly installments: number;
  readonly installmentAmountCents: number;
  readonly couponCode: string | null;
}

/**
 * Normaliza código de cupom para maiúsculas sem espaços laterais.
 */
export function normalizeCouponCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/**
 * Valida elegibilidade de cupom e calcula subtotal/desconto/total estritamente em inteiros (centavos BRL).
 * Jamais usa aritmética de ponto flutuante em valores monetários.
 */
export function calculateOrderPricing(input: {
  readonly unitPriceCents: number;
  readonly productId: string;
  readonly billingInterval: BillingInterval;
  readonly maxInstallments: number;
  readonly paymentMethod: PaymentMethod;
  readonly requestedInstallments: number;
  readonly coupon: CouponRecord | null;
  readonly now: Date;
}): Result<PricingCalculation, AppError> {
  if (!Number.isInteger(input.unitPriceCents) || input.unitPriceCents < 0) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
  }

  const effectiveMaxInstallments =
    input.paymentMethod === "CREDIT_CARD" && input.billingInterval === "ONE_TIME"
      ? Math.max(1, Math.min(input.maxInstallments, 12))
      : 1;

  if (
    !Number.isInteger(input.requestedInstallments) ||
    input.requestedInstallments < 1 ||
    input.requestedInstallments > effectiveMaxInstallments
  ) {
    return err(
      createAppError("VALIDATION_ERROR", 400, "billing.errors.invalidInstallments", {
        maxInstallments: effectiveMaxInstallments,
      }),
    );
  }

  let discountCents = 0;
  let appliedCouponCode: string | null = null;

  if (input.coupon) {
    const c = input.coupon;
    if (!c.isActive) {
      return err(createAppError("COUPON_INVALID", 422, "billing.errors.couponInvalid"));
    }
    if (c.validFrom && input.now < c.validFrom) {
      return err(createAppError("COUPON_INVALID", 422, "billing.errors.couponInvalid"));
    }
    if (c.validUntil && input.now > c.validUntil) {
      return err(createAppError("COUPON_INVALID", 422, "billing.errors.couponInvalid"));
    }
    if (c.maxUses !== null && c.currentUses >= c.maxUses) {
      return err(createAppError("COUPON_INVALID", 422, "billing.errors.couponInvalid"));
    }
    if (
      c.applicableProductIds &&
      c.applicableProductIds.length > 0 &&
      !c.applicableProductIds.includes(input.productId)
    ) {
      return err(createAppError("COUPON_INVALID", 422, "billing.errors.couponNotApplicable"));
    }

    if (c.discountType === "PERCENTAGE") {
      const clampedPct = Math.max(0, Math.min(c.discountValue, 100));
      discountCents = Math.floor((input.unitPriceCents * clampedPct) / 100);
    } else {
      discountCents = Math.max(0, Math.min(c.discountValue, input.unitPriceCents));
    }

    appliedCouponCode = c.code;
  }

  const totalCents = Math.max(0, input.unitPriceCents - discountCents);
  const installmentAmountCents = Math.ceil(totalCents / input.requestedInstallments);

  return ok(
    Object.freeze({
      subtotalCents: input.unitPriceCents,
      discountCents,
      totalCents,
      installments: input.requestedInstallments,
      installmentAmountCents,
      couponCode: appliedCouponCode,
    }),
  );
}

/**
 * Formata valor inteiro em centavos BRL para exibição tabular (`R$ 297,00`).
 */
export function formatBrlCents(cents: number, locale: SupportedLocale = "pt"): string {
  return new Intl.NumberFormat(locale === "it" ? "it-IT" : "pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}
