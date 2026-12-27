import type {
  ActiveCampaignSummary,
  BillingInterval,
  CommercialRuleRecord,
  CouponRecord,
  EffectiveCommercialConditions,
  OfferCampaignRecord,
  PaymentMethod,
} from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const ALL_PAYMENT_METHODS: readonly PaymentMethod[] = ["PIX", "CREDIT_CARD", "BOLETO"];

export interface PricingCalculation {
  readonly subtotalCents: number;
  readonly campaignDiscountCents: number;
  readonly couponDiscountCents: number;
  readonly pixDiscountCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly maxInstallments: number;
  readonly installments: number;
  readonly installmentAmountCents: number;
  readonly acceptedPaymentMethods: readonly PaymentMethod[];
  readonly pixDiscountPct: number;
  readonly couponCode: string | null;
  readonly campaignId: string | null;
  readonly campaignName: string | null;
}

/**
 * Normaliza código de cupom para maiúsculas sem espaços laterais.
 */
export function normalizeCouponCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/**
 * Calcula o desconto de uma campanha ou cupom em centavos inteiros.
 */
export function computeDiscountCents(
  baseCents: number,
  discountType: "PERCENTAGE" | "FIXED_CENTS",
  discountValue: number,
): number {
  if (baseCents <= 0 || discountValue <= 0) return 0;
  if (discountType === "PERCENTAGE") {
    const clampedPct = Math.max(0, Math.min(discountValue, 100));
    return Math.floor((baseCents * clampedPct) / 100);
  }
  return Math.max(0, Math.min(discountValue, baseCents));
}

/**
 * Calcula o máximo de parcelas permitido respeitando `maxInstallments` e `minInstallmentCents`.
 */
export function computeMaxInstallmentsForPrice(
  totalCents: number,
  maxInstallments: number,
  minInstallmentCents: number,
): number {
  const clampedMax = Math.max(1, Math.min(Math.trunc(maxInstallments), 12));
  if (minInstallmentCents <= 0 || totalCents <= 0) return clampedMax;
  const byMinValue = Math.floor(totalCents / minInstallmentCents);
  return Math.max(1, Math.min(clampedMax, byMinValue));
}

/**
 * Resolve as condições comerciais efetivas e eventual campanha ativa aplicável a um produto
 * em um instante `now` (ADR-0010):
 * 1. Seleciona a campanha ativa vigente de maior vantagem para o aluno;
 * 2. Se a campanha sobrepuser a regra comercial, aplica a regra da campanha;
 *    senão usa a regra vinculada ao produto; senão a regra padrão global.
 */
export function resolveEffectiveCommercialConditions(input: {
  readonly productId: string;
  readonly unitPriceCents: number;
  readonly fallbackMaxInstallments: number;
  readonly productRule: CommercialRuleRecord | null;
  readonly defaultRule: CommercialRuleRecord | null;
  readonly allRulesById: ReadonlyMap<string, CommercialRuleRecord>;
  readonly activeCampaigns: readonly OfferCampaignRecord[];
  readonly locale: SupportedLocale;
  readonly now: Date;
}): {
  readonly conditions: EffectiveCommercialConditions;
  readonly campaign: OfferCampaignRecord | null;
  readonly campaignSummary: ActiveCampaignSummary | null;
} {
  let bestCampaign: OfferCampaignRecord | null = null;
  let bestDiscountCents = -1;

  for (const camp of input.activeCampaigns) {
    if (!camp.isActive || camp.deletedAt !== null) continue;
    if (input.now < camp.startsAt || input.now > camp.endsAt) continue;
    if (
      camp.applicableProductIds &&
      camp.applicableProductIds.length > 0 &&
      !camp.applicableProductIds.includes(input.productId)
    ) {
      continue;
    }
    const disc = computeDiscountCents(input.unitPriceCents, camp.discountType, camp.discountValue);
    if (disc > bestDiscountCents) {
      bestDiscountCents = disc;
      bestCampaign = camp;
    }
  }

  const campaignOverrideRule =
    bestCampaign?.overrideCommercialRuleId
      ? input.allRulesById.get(bestCampaign.overrideCommercialRuleId) ?? null
      : null;

  const activeOverrideRule =
    campaignOverrideRule && campaignOverrideRule.isActive && !campaignOverrideRule.deletedAt
      ? campaignOverrideRule
      : null;

  const activeProductRule =
    input.productRule && input.productRule.isActive && !input.productRule.deletedAt
      ? input.productRule
      : null;

  const activeDefaultRule =
    input.defaultRule && input.defaultRule.isActive && !input.defaultRule.deletedAt
      ? input.defaultRule
      : null;

  const chosenRule = activeOverrideRule ?? activeProductRule ?? activeDefaultRule;

  const acceptedPaymentMethods =
    chosenRule && chosenRule.acceptedPaymentMethods.length > 0
      ? chosenRule.acceptedPaymentMethods
      : ALL_PAYMENT_METHODS;
  const maxInstallments = chosenRule
    ? Math.max(1, Math.min(chosenRule.maxInstallments, 12))
    : Math.max(1, Math.min(input.fallbackMaxInstallments, 12));
  const minInstallmentCents = chosenRule ? Math.max(0, chosenRule.minInstallmentCents) : 0;
  const pixDiscountPct = chosenRule ? Math.max(0, Math.min(chosenRule.pixDiscountPct, 50)) : 0;

  const conditions: EffectiveCommercialConditions = Object.freeze({
    ruleId: chosenRule?.id ?? null,
    ruleName: chosenRule?.name ?? null,
    acceptedPaymentMethods,
    maxInstallments,
    minInstallmentCents,
    pixDiscountPct,
    overriddenByCampaign: Boolean(activeOverrideRule),
  });

  const campaignSummary: ActiveCampaignSummary | null = bestCampaign
    ? Object.freeze({
        id: bestCampaign.id,
        name: bestCampaign.name,
        badge:
          (input.locale === "it"
            ? bestCampaign.badgeIt ?? bestCampaign.badgePt
            : bestCampaign.badgePt ?? bestCampaign.badgeIt) ?? null,
        discountType: bestCampaign.discountType,
        discountValue: bestCampaign.discountValue,
        discountCents: Math.max(0, bestDiscountCents),
        promotionalPriceCents: Math.max(0, input.unitPriceCents - Math.max(0, bestDiscountCents)),
        endsAt: bestCampaign.endsAt,
      })
    : null;

  return { conditions, campaign: bestCampaign, campaignSummary };
}

/**
 * Valida elegibilidade de campanha, regra comercial e cupom e calcula subtotal/descontos/total
 * estritamente em inteiros (centavos BRL). Jamais usa aritmética de ponto flutuante.
 */
export function calculateOrderPricing(input: {
  readonly unitPriceCents: number;
  readonly productId: string;
  readonly billingInterval: BillingInterval;
  readonly maxInstallments: number;
  readonly paymentMethod: PaymentMethod;
  readonly requestedInstallments: number;
  readonly coupon: CouponRecord | null;
  readonly commercialRule?: EffectiveCommercialConditions | null;
  readonly campaign?: OfferCampaignRecord | null;
  readonly now: Date;
}): Result<PricingCalculation, AppError> {
  if (!Number.isInteger(input.unitPriceCents) || input.unitPriceCents < 0) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
  }

  const acceptedPaymentMethods =
    input.commercialRule && input.commercialRule.acceptedPaymentMethods.length > 0
      ? input.commercialRule.acceptedPaymentMethods
      : ALL_PAYMENT_METHODS;

  if (!acceptedPaymentMethods.includes(input.paymentMethod)) {
    return err(createAppError("VALIDATION_ERROR", 422, "billing.errors.paymentMethodNotAllowed"));
  }

  // 1. Campanha ativa vigente (se fornecida e válida para o produto)
  let rawCampaignDiscountCents = 0;
  let eligibleCampaign: OfferCampaignRecord | null = null;
  if (input.campaign) {
    const camp = input.campaign;
    const withinWindow = input.now >= camp.startsAt && input.now <= camp.endsAt;
    const matchesProduct =
      !camp.applicableProductIds ||
      camp.applicableProductIds.length === 0 ||
      camp.applicableProductIds.includes(input.productId);
    if (camp.isActive && camp.deletedAt === null && withinWindow && matchesProduct) {
      eligibleCampaign = camp;
      rawCampaignDiscountCents = computeDiscountCents(
        input.unitPriceCents,
        camp.discountType,
        camp.discountValue,
      );
    }
  }

  // 2. Cupom (valida elegibilidade)
  let rawCouponDiscountCents = 0;
  let validCoupon: CouponRecord | null = null;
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
    validCoupon = c;
    rawCouponDiscountCents = computeDiscountCents(
      input.unitPriceCents,
      c.discountType,
      c.discountValue,
    );
  }

  // 3. Precedência Campanha vs. Cupom (ADR-0010)
  let campaignDiscountCents = 0;
  let couponDiscountCents = 0;
  let appliedCouponCode: string | null = null;
  let appliedCampaignId: string | null = null;
  let appliedCampaignName: string | null = null;

  if (eligibleCampaign && validCoupon) {
    if (validCoupon.stackableWithCampaign) {
      campaignDiscountCents = rawCampaignDiscountCents;
      const afterCampaign = Math.max(0, input.unitPriceCents - campaignDiscountCents);
      couponDiscountCents = computeDiscountCents(
        afterCampaign,
        validCoupon.discountType,
        validCoupon.discountValue,
      );
      appliedCampaignId = eligibleCampaign.id;
      appliedCampaignName = eligibleCampaign.name;
      appliedCouponCode = validCoupon.code;
    } else if (rawCouponDiscountCents >= rawCampaignDiscountCents) {
      couponDiscountCents = rawCouponDiscountCents;
      appliedCouponCode = validCoupon.code;
    } else {
      campaignDiscountCents = rawCampaignDiscountCents;
      appliedCampaignId = eligibleCampaign.id;
      appliedCampaignName = eligibleCampaign.name;
    }
  } else if (eligibleCampaign) {
    campaignDiscountCents = rawCampaignDiscountCents;
    appliedCampaignId = eligibleCampaign.id;
    appliedCampaignName = eligibleCampaign.name;
  } else if (validCoupon) {
    couponDiscountCents = rawCouponDiscountCents;
    appliedCouponCode = validCoupon.code;
  }

  const afterPromoCents = Math.max(
    0,
    input.unitPriceCents - campaignDiscountCents - couponDiscountCents,
  );

  // 4. Desconto à vista no Pix (sobre valor pós-campanha/cupom)
  const pixDiscountPct = input.commercialRule
    ? Math.max(0, Math.min(input.commercialRule.pixDiscountPct, 50))
    : 0;
  const pixDiscountCents =
    input.paymentMethod === "PIX" && pixDiscountPct > 0
      ? Math.floor((afterPromoCents * pixDiscountPct) / 100)
      : 0;

  const discountCents = Math.min(
    input.unitPriceCents,
    campaignDiscountCents + couponDiscountCents + pixDiscountCents,
  );
  const totalCents = Math.max(0, input.unitPriceCents - discountCents);

  // 5. Parcelamento máximo efetivo (respeitando parcela mínima da regra)
  const ruleMaxInstallments = input.commercialRule
    ? input.commercialRule.maxInstallments
    : input.maxInstallments;
  const minInstallmentCents = input.commercialRule
    ? input.commercialRule.minInstallmentCents
    : 0;

  const effectiveMaxInstallments =
    input.paymentMethod === "CREDIT_CARD" && input.billingInterval === "ONE_TIME"
      ? computeMaxInstallmentsForPrice(totalCents, ruleMaxInstallments, minInstallmentCents)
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

  const installmentAmountCents = Math.ceil(totalCents / input.requestedInstallments);

  return ok(
    Object.freeze({
      subtotalCents: input.unitPriceCents,
      campaignDiscountCents,
      couponDiscountCents,
      pixDiscountCents,
      discountCents,
      totalCents,
      maxInstallments: effectiveMaxInstallments,
      installments: input.requestedInstallments,
      installmentAmountCents,
      acceptedPaymentMethods,
      pixDiscountPct,
      couponCode: appliedCouponCode,
      campaignId: appliedCampaignId,
      campaignName: appliedCampaignName,
    }),
  );
}

/**
 * Converte texto em reais digitado pelo usuário (ex.: `"297"`, `"297,00"`, `"1.297,50"`, `"49.90"`, `"R$ 89,00"`)
 * em inteiro exato de centavos BRL, sem aritmética de ponto flutuante.
 * Retorna `null` para entradas vazias, negativas, malformadas ou com mais de 2 casas decimais.
 */
export function parseBrlReaisToCents(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/^r\$\s*/iu, "")
    .replace(/[\s\u00A0]/gu, "");

  if (!cleaned || !/^[0-9.,]+$/u.test(cleaned)) {
    return null;
  }

  let intDigits = "";
  let fracDigits = "";

  const hasComma = cleaned.includes(",");
  const hasDot = cleaned.includes(".");

  if (hasComma && hasDot) {
    const lastComma = cleaned.lastIndexOf(",");
    const lastDot = cleaned.lastIndexOf(".");
    if (lastComma > lastDot) {
      if (!/^\d{1,3}(?:\.\d{3})*,\d{1,2}$/u.test(cleaned)) return null;
      const [intPart = "", fracPart = ""] = cleaned.split(",");
      intDigits = intPart.replaceAll(".", "");
      fracDigits = fracPart;
    } else {
      if (!/^\d{1,3}(?:,\d{3})*\.\d{1,2}$/u.test(cleaned)) return null;
      const [intPart = "", fracPart = ""] = cleaned.split(".");
      intDigits = intPart.replaceAll(",", "");
      fracDigits = fracPart;
    }
  } else if (hasComma) {
    if (!/^\d+,\d{1,2}$/u.test(cleaned)) return null;
    const [intPart = "", fracPart = ""] = cleaned.split(",");
    intDigits = intPart;
    fracDigits = fracPart;
  } else if (hasDot) {
    if (/^\d+\.\d{1,2}$/u.test(cleaned)) {
      const [intPart = "", fracPart = ""] = cleaned.split(".");
      intDigits = intPart;
      fracDigits = fracPart;
    } else if (/^\d{1,3}(?:\.\d{3})+$/u.test(cleaned)) {
      intDigits = cleaned.replaceAll(".", "");
    } else {
      return null;
    }
  } else {
    if (!/^\d+$/u.test(cleaned)) return null;
    intDigits = cleaned;
  }

  const wholeReais = Number.parseInt(intDigits, 10);
  const centsFraction = Number.parseInt((fracDigits + "00").slice(0, 2), 10);
  if (!Number.isSafeInteger(wholeReais) || !Number.isSafeInteger(centsFraction)) {
    return null;
  }

  const totalCents = wholeReais * 100 + centsFraction;
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) {
    return null;
  }
  return totalCents;
}

/**
 * Formata um inteiro não negativo em centavos para edição em campos numéricos PT/IT (`29700` → `"297,00"`).
 */
export function formatCentsForBrlInput(cents: number): string {
  const safe = Math.max(0, Math.trunc(cents));
  const whole = Math.trunc(safe / 100);
  const frac = String(safe % 100).padStart(2, "0");
  return `${whole},${frac}`;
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
