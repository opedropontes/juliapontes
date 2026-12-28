import type {
  AsaasWebhookPayload,
  CheckoutPreviewInput,
  CreateCheckoutSessionInput,
} from "@/application/contracts/billing.contracts";
import { isValidCpfOrCnpj, stripDocumentDigits } from "@/domain/billing/cpf-cnpj";
import {
  calculateOrderPricing,
  normalizeCouponCode,
  resolveEffectiveCommercialConditions,
  type PricingCalculation,
} from "@/domain/billing/pricing";
import type {
  CatalogProductDetail,
  CatalogProductSummary,
  CohortSummary,
  CouponRecord,
  OrderRecord,
  ProductDiscipline,
  ProductType,
  UserBillingSummary,
} from "@/domain/catalog/types";
import type { AuthenticatedActor, SupportedLocale } from "@/domain/identity/types";
import type {
  CatalogBillingRepositoryPort,
  PaymentGatewayPort,
  WebhookApplyResult,
} from "@/domain/ports/billing.ports";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { SecretCipherPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";

export interface CheckoutPreviewResult {
  readonly product: CatalogProductDetail;
  readonly cohort: CohortSummary | null;
  readonly pricing: PricingCalculation;
  readonly coupon: CouponRecord | null;
}

export interface CheckoutSessionResult {
  readonly order: OrderRecord;
  readonly pricing: PricingCalculation;
  readonly product: CatalogProductDetail;
}

export interface ReconciliationSummary {
  readonly checked: number;
  readonly updated: number;
}

export interface CatalogBillingServiceDeps {
  readonly repo: CatalogBillingRepositoryPort;
  readonly paymentGateway: PaymentGatewayPort;
  readonly cipher: SecretCipherPort;
  readonly clock: ClockPort;
}

function formatDueDateIso(now: Date, daysAhead: number): string {
  const due = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  return due.toISOString().slice(0, 10);
}

/**
 * Casos de uso dos módulos `catalog` e `billing` (Clean/Hexagonal).
 * - Recalcula 100% dos preços e descontos no servidor em inteiros (centavos BRL);
 * - Exige autenticação em checkout, valida CPF/CNPJ e cifra antes de persistir;
 * - Executa reserva de turma sob lock `SELECT ... FOR UPDATE` e libera em caso de erro no gateway;
 * - Valida assinatura do webhook em tempo constante e processa de forma estritamente idempotente.
 */
export class CatalogBillingService {
  constructor(private readonly deps: CatalogBillingServiceDeps) {}

  async listCatalogProducts(input: {
    readonly locale: SupportedLocale;
    readonly productType?: ProductType;
    readonly discipline?: ProductDiscipline;
  }): Promise<readonly CatalogProductSummary[]> {
    return this.deps.repo.listPublishedProducts(input);
  }

  async getProductBySlug(
    slug: string,
    locale: SupportedLocale,
  ): Promise<CatalogProductDetail | null> {
    return this.deps.repo.findPublishedProductBySlug(slug, locale);
  }

  async getProductById(
    productId: string,
    locale: SupportedLocale,
  ): Promise<CatalogProductDetail | null> {
    return this.deps.repo.findPublishedProductById(productId, locale);
  }

  async previewCheckout(
    input: CheckoutPreviewInput,
    locale: SupportedLocale,
  ): Promise<Result<CheckoutPreviewResult, AppError>> {
    const product = await this.deps.repo.findPublishedProductById(input.productId, locale);
    if (!product) {
      return err(createAppError("NOT_FOUND", 404, "billing.errors.productNotFound"));
    }

    let cohort: CohortSummary | null = null;
    if (product.productType === "LIVE_COHORT") {
      if (!input.cohortId) {
        return err(createAppError("VALIDATION_ERROR", 400, "billing.errors.cohortRequired"));
      }
      const matched = product.activeCohorts.find((c) => c.id === input.cohortId) ?? null;
      if (!matched) {
        return err(createAppError("NOT_FOUND", 404, "billing.errors.cohortNotFound"));
      }
      if (matched.remainingSeats <= 0) {
        return err(createAppError("CONFLICT_COHORT_FULL", 409, "billing.errors.cohortFull"));
      }
      cohort = matched;
    } else if (input.cohortId) {
      return err(createAppError("VALIDATION_ERROR", 400, "billing.errors.cohortNotApplicable"));
    }

    let coupon: CouponRecord | null = null;
    if (input.couponCode && input.couponCode.trim().length > 0) {
      const normalized = normalizeCouponCode(input.couponCode);
      coupon = await this.deps.repo.findCouponByCode(normalized);
      if (!coupon) {
        return err(createAppError("COUPON_INVALID", 422, "billing.errors.couponInvalid"));
      }
    }

    const now = this.deps.clock.now();
    const [activeRules, activeCampaigns] = await Promise.all([
      this.deps.repo.listActiveCommercialRules
        ? this.deps.repo.listActiveCommercialRules()
        : Promise.resolve([]),
      this.deps.repo.listActiveOfferCampaigns
        ? this.deps.repo.listActiveOfferCampaigns(now)
        : Promise.resolve([]),
    ]);

    const rulesById = new Map(activeRules.map((r) => [r.id, r]));
    const defaultRule = activeRules.find((r) => r.isDefault) ?? null;
    const resolvedCommercial =
      activeRules.length > 0 || activeCampaigns.length > 0
        ? resolveEffectiveCommercialConditions({
            productId: product.id,
            unitPriceCents: product.priceCents,
            fallbackMaxInstallments: product.maxInstallments,
            productRule: product.commercialRuleId
              ? rulesById.get(product.commercialRuleId) ?? null
              : null,
            defaultRule,
            allRulesById: rulesById,
            activeCampaigns,
            locale,
            now,
          })
        : null;

    const pricingResult = calculateOrderPricing({
      unitPriceCents: product.priceCents,
      productId: product.id,
      billingInterval: product.billingInterval,
      maxInstallments: resolvedCommercial?.conditions.maxInstallments ?? product.maxInstallments,
      paymentMethod: input.paymentMethod,
      requestedInstallments: input.installments,
      coupon,
      commercialRule: resolvedCommercial?.conditions ?? product.effectiveConditions ?? null,
      campaign: resolvedCommercial?.campaign ?? null,
      now,
    });

    if (!pricingResult.ok) {
      return pricingResult;
    }

    return ok(
      Object.freeze({
        product,
        cohort,
        pricing: pricingResult.data,
        coupon,
      }),
    );
  }

  async createCheckoutSession(
    actor: AuthenticatedActor | null,
    input: CreateCheckoutSessionInput,
    locale: SupportedLocale,
  ): Promise<Result<CheckoutSessionResult, AppError>> {
    if (!actor) {
      return err(createAppError("UNAUTHORIZED", 401, "auth.errors.unauthenticated"));
    }

    if (!isValidCpfOrCnpj(input.billingCustomer.cpfCnpj)) {
      return err(createAppError("VALIDATION_ERROR", 400, "billing.errors.invalidCpfCnpj"));
    }

    const cleanPhone = stripDocumentDigits(input.billingCustomer.phone);
    if (cleanPhone.length < 10 || cleanPhone.length > 15) {
      return err(createAppError("VALIDATION_ERROR", 400, "billing.errors.invalidPhone"));
    }

    const previewResult = await this.previewCheckout(
      {
        productId: input.productId,
        cohortId: input.cohortId,
        couponCode: input.couponCode,
        paymentMethod: input.paymentMethod,
        installments: input.installments,
      },
      locale,
    );
    if (!previewResult.ok) {
      return previewResult;
    }

    const { product, cohort, pricing, coupon } = previewResult.data;

    // Idempotência explícita por (userId, idempotencyKey)
    const existingOrder = await this.deps.repo.findOrderByIdempotencyKey(
      actor.user.id,
      input.idempotencyKey,
    );
    if (existingOrder && existingOrder.providerPaymentId) {
      return ok(
        Object.freeze({
          order: existingOrder,
          pricing,
          product,
        }),
      );
    }

    const now = this.deps.clock.now();
    const cleanCpfCnpj = stripDocumentDigits(input.billingCustomer.cpfCnpj);
    const cleanPostalCode = input.billingCustomer.postalCode
      ? stripDocumentDigits(input.billingCustomer.postalCode)
      : undefined;

    const reserveResult = await this.deps.repo.reserveOrderAtomically({
      orderId: generateUuidV7(now.getTime()),
      orderItemId: generateUuidV7(now.getTime()),
      userId: actor.user.id,
      productId: product.id,
      cohortId: cohort?.id ?? null,
      couponId: pricing.couponCode ? coupon?.id ?? null : null,
      campaignId: pricing.campaignId,
      subtotalCents: pricing.subtotalCents,
      discountCents: pricing.discountCents,
      totalCents: pricing.totalCents,
      paymentMethod: input.paymentMethod,
      installments: pricing.installments,
      idempotencyKey: input.idempotencyKey,
      cpfCnpjEncrypted: this.deps.cipher.encrypt(cleanCpfCnpj),
      cpfHash: this.deps.cipher.sha256Hex(cleanCpfCnpj),
      phone: cleanPhone,
      now,
    });

    if (!reserveResult.ok) {
      return reserveResult;
    }

    const reservedOrder = reserveResult.data;
    if (reservedOrder.providerPaymentId) {
      return ok(
        Object.freeze({
          order: reservedOrder,
          pricing,
          product,
        }),
      );
    }

    const gatewayResult = await this.deps.paymentGateway.createPaymentOrSubscription({
      orderId: reservedOrder.id,
      customerName: actor.user.name,
      customerEmail: actor.user.email,
      customerCpfCnpj: cleanCpfCnpj,
      customerPhone: cleanPhone,
      ...(cleanPostalCode ? { customerPostalCode: cleanPostalCode } : {}),
      description: product.title,
      amountCents: pricing.totalCents,
      paymentMethod: input.paymentMethod,
      installments: pricing.installments,
      billingInterval: product.billingInterval,
      dueDateIso: formatDueDateIso(now, input.paymentMethod === "BOLETO" ? 3 : 2),
    });

    if (!gatewayResult.ok) {
      await this.deps.repo.markOrderFailedAndReleaseResources(reservedOrder.id, this.deps.clock.now());
      return gatewayResult;
    }

    const finalizedOrder = await this.deps.repo.attachGatewayPaymentToOrder({
      orderId: reservedOrder.id,
      userId: actor.user.id,
      productId: product.id,
      provider: gatewayResult.data.provider,
      providerPaymentId: gatewayResult.data.providerPaymentId,
      providerSubscriptionId: gatewayResult.data.providerSubscriptionId,
      checkoutUrl: gatewayResult.data.checkoutUrl,
      pixCopyPaste: gatewayResult.data.pixCopyPaste,
      now: this.deps.clock.now(),
    });

    return ok(
      Object.freeze({
        order: finalizedOrder,
        pricing,
        product,
      }),
    );
  }

  async handleAsaasWebhook(input: {
    readonly providedToken: string | null;
    readonly payload: AsaasWebhookPayload;
    readonly rawPayload: Readonly<Record<string, unknown>>;
  }): Promise<Result<WebhookApplyResult, AppError>> {
    if (!this.deps.paymentGateway.verifyWebhookToken(input.providedToken)) {
      return err(createAppError("UNAUTHORIZED", 401, "billing.errors.invalidWebhookToken"));
    }

    const providerEventId = input.payload.id ?? `${input.payload.event}:${input.payload.payment.id}`;

    return this.deps.repo.applyPaymentWebhookAtomically({
      provider: this.deps.paymentGateway.providerName,
      providerEventId,
      eventType: input.payload.event,
      providerPaymentId: input.payload.payment.id,
      providerSubscriptionId: input.payload.payment.subscription ?? null,
      rawPayload: input.rawPayload,
      now: this.deps.clock.now(),
    });
  }

  /**
   * Simulação controlada exclusivamente no sandbox local HTTP sem `ASAAS_API_KEY`.
   * Reaproveita exatamente a mesma trilha transacional atômica do webhook real.
   */
  async applyLocalSandboxConfirmation(input: {
    readonly actorUserId: string;
    readonly providerPaymentId: string;
    readonly event: "PAYMENT_CONFIRMED" | "PAYMENT_REFUNDED";
  }): Promise<Result<WebhookApplyResult, AppError>> {
    if (!input.providerPaymentId.startsWith("pay_sandbox_")) {
      return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
    }

    const now = this.deps.clock.now();
    return this.deps.repo.applyPaymentWebhookAtomically({
      provider: "ASAAS",
      providerEventId: `sandbox:${input.event}:${input.providerPaymentId}`,
      eventType: input.event,
      providerPaymentId: input.providerPaymentId,
      providerSubscriptionId: null,
      expectedUserId: input.actorUserId,
      rawPayload: {
        sandbox: true,
        event: input.event,
        payment: { id: input.providerPaymentId },
      },
      now,
    });
  }

  /**
   * Job de reconciliação ativa contra o Asaas (`docs/architecture/fluxos-criticos.md` §1):
   * consulta pedidos `PENDING` antigos e aplica transições faltantes de forma idempotente.
   */
  async reconcilePendingOrders(olderThanMinutes = 15): Promise<ReconciliationSummary> {
    const now = this.deps.clock.now();
    const cutoff = new Date(now.getTime() - olderThanMinutes * 60 * 1000);
    const staleOrders = await this.deps.repo.listStalePendingOrders(cutoff, 25);

    let updated = 0;
    for (const stale of staleOrders) {
      const snapshot = await this.deps.paymentGateway.fetchPaymentStatus(stale.providerPaymentId);
      if (!snapshot.ok || snapshot.data.normalizedStatus === "PENDING") {
        continue;
      }

      const syntheticEvent =
        snapshot.data.normalizedStatus === "PAID"
          ? "PAYMENT_CONFIRMED"
          : snapshot.data.normalizedStatus === "REFUNDED"
            ? "PAYMENT_REFUNDED"
            : snapshot.data.normalizedStatus === "CHARGEBACK"
              ? "PAYMENT_CHARGEBACK_REQUESTED"
              : snapshot.data.normalizedStatus === "CANCELED"
                ? "PAYMENT_DELETED"
                : "PAYMENT_OVERDUE";

      const applied = await this.deps.repo.applyPaymentWebhookAtomically({
        provider: this.deps.paymentGateway.providerName,
        providerEventId: `reconcile:${stale.providerPaymentId}:${snapshot.data.normalizedStatus}`,
        eventType: syntheticEvent,
        providerPaymentId: stale.providerPaymentId,
        providerSubscriptionId: null,
        rawPayload: {
          reconciled: true,
          rawStatus: snapshot.data.rawStatus,
          providerPaymentId: stale.providerPaymentId,
        },
        now: this.deps.clock.now(),
      });

      if (applied.ok && !applied.data.duplicate && applied.data.orderId) {
        updated += 1;
      }
    }

    return Object.freeze({
      checked: staleOrders.length,
      updated,
    });
  }

  async getUserAccountBilling(
    actor: AuthenticatedActor,
    locale: SupportedLocale,
  ): Promise<UserBillingSummary> {
    return this.deps.repo.getUserBillingSummary(actor.user.id, locale);
  }
}
