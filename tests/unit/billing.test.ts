import { describe, expect, it, vi } from "vitest";
import { CatalogBillingService } from "@/application/billing/catalog-billing.service";
import { OutboxProcessorService } from "@/application/notifications/outbox-processor.service";
import type { OutboxJobRecord } from "@/domain/booking/types";
import { isValidCpfOrCnpj, stripDocumentDigits } from "@/domain/billing/cpf-cnpj";
import {
  buildOrderPaidEmailDedupeKey,
  buildOrderPaidEmailPayload,
  ORDER_PAID_EMAIL_KIND,
} from "@/domain/billing/order-paid-email";
import {
  canTransitionOrder,
  canTransitionSubscription,
  mapAsaasEventToDirective,
} from "@/domain/billing/order-state-machine";
import {
  calculateOrderPricing,
  computeMaxInstallmentsForPrice,
  formatBrlCents,
  formatCentsForBrlInput,
  normalizeCouponCode,
  parseBrlReaisToCents,
  resolveEffectiveCommercialConditions,
} from "@/domain/billing/pricing";
import type {
  CatalogProductDetail,
  CommercialRuleRecord,
  CouponRecord,
  OfferCampaignRecord,
  OrderRecord,
} from "@/domain/catalog/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { BookingRepositoryPort, VideoMeetingPort } from "@/domain/ports/booking.ports";
import type {
  BillingNotificationEmailPort,
  CatalogBillingRepositoryPort,
  OrderPaidNotificationContext,
  OrderPaidNotificationPort,
  PaymentGatewayPort,
} from "@/domain/ports/billing.ports";
import { createAppError, err, ok } from "@/domain/shared/result";
import { AsaasPaymentAdapter } from "@/infrastructure/billing/asaas-payment.adapter";
import { ResendEmailAdapter } from "@/infrastructure/email/resend-email.adapter";
import { createLogger } from "@/infrastructure/logging/logger";

const BASE_NOW = new Date("2026-12-26T12:00:00.000Z");

/** Logger silencioso (sink descartado) para os serviços de aplicação nos testes de unidade. */
const TEST_LOGGER = createLogger({ level: "debug", sink: () => undefined });

const SAMPLE_COUPON: CouponRecord = {
  id: "01950330-0000-7000-8000-000000000001",
  code: "ITALIA10",
  discountType: "PERCENTAGE",
  discountValue: 10,
  maxUses: 100,
  currentUses: 5,
  validFrom: new Date("2026-01-01T00:00:00.000Z"),
  validUntil: new Date("2028-01-01T00:00:00.000Z"),
  applicableProductIds: null,
  isActive: true,
};

const SAMPLE_PRODUCT: CatalogProductDetail = {
  id: "01950300-0000-7000-8000-000000000001",
  productType: "RECORDED_COURSE",
  discipline: "ITALIAN",
  level: "A1",
  cefrLevels: ["A1"],
  commercialRuleId: null,
  priceCents: 49_700,
  currency: "BRL",
  billingInterval: "ONE_TIME",
  maxInstallments: 6,
  creditsGranted: 0,
  includesAiTutor: true,
  coverImagePath: null,
  slug: "italiano-essencial-a1-a2",
  title: "Italiano Essencial",
  subtitle: "Subtítulo",
  description: "Descrição",
  highlights: ["Item 1"],
  resolvedLocale: "pt",
  isFallback: false,
  activeCohorts: [],
  alternateSlugs: { pt: "italiano-essencial-a1-a2" },
};

const SAMPLE_ACTOR: AuthenticatedActor = {
  sessionId: "01950000-0000-7000-8000-000000000001",
  twoFactorEnabled: false,
  twoFactorVerifiedAt: null,
  user: {
    id: "01950000-0000-7000-8000-000000000002",
    name: "Estudante Teste",
    email: "estudante@juliapontes.test",
    passwordHash: "hashed",
    emailVerifiedAt: BASE_NOW,
    role: "STUDENT",
    preferredLocale: "pt",
    phone: null,
    birthDate: null,
    guardianName: null,
    guardianEmail: null,
    guardianConsentAt: null,
    acceptedTermsAt: BASE_NOW,
    marketingConsentAt: null,
    anonymizedAt: null,
    createdAt: BASE_NOW,
    updatedAt: BASE_NOW,
  },
};

describe("Domínio billing — preços em centavos, CPF/CNPJ e máquina de estados", () => {
  it("calcula desconto percentual e fixo em inteiros sem erro de ponto flutuante", () => {
    expect(normalizeCouponCode("  italia10 ")).toBe("ITALIA10");
    expect(formatBrlCents(49_700, "pt")).toContain("497,00");

    const pct = calculateOrderPricing({
      unitPriceCents: 49_700,
      productId: SAMPLE_PRODUCT.id,
      billingInterval: "ONE_TIME",
      maxInstallments: 6,
      paymentMethod: "CREDIT_CARD",
      requestedInstallments: 3,
      coupon: SAMPLE_COUPON,
      now: BASE_NOW,
    });
    expect(pct.ok).toBe(true);
    if (pct.ok) {
      expect(pct.data.discountCents).toBe(4_970);
      expect(pct.data.totalCents).toBe(44_730);
      expect(pct.data.installments).toBe(3);
      expect(pct.data.installmentAmountCents).toBe(14_910);
    }

    const fixed = calculateOrderPricing({
      unitPriceCents: 5_000,
      productId: SAMPLE_PRODUCT.id,
      billingInterval: "ONE_TIME",
      maxInstallments: 1,
      paymentMethod: "PIX",
      requestedInstallments: 1,
      coupon: { ...SAMPLE_COUPON, discountType: "FIXED_CENTS", discountValue: 9_999 },
      now: BASE_NOW,
    });
    expect(fixed.ok).toBe(true);
    if (fixed.ok) {
      expect(fixed.data.discountCents).toBe(5_000);
      expect(fixed.data.totalCents).toBe(0);
    }
  });

  it("rejeita cupom expirado/esgotado/inaplicável e parcelamento no Pix", () => {
    const expired = calculateOrderPricing({
      unitPriceCents: 10_000,
      productId: SAMPLE_PRODUCT.id,
      billingInterval: "ONE_TIME",
      maxInstallments: 6,
      paymentMethod: "PIX",
      requestedInstallments: 1,
      coupon: { ...SAMPLE_COUPON, validUntil: new Date("2025-01-01T00:00:00.000Z") },
      now: BASE_NOW,
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.error.code).toBe("COUPON_INVALID");

    const wrongProduct = calculateOrderPricing({
      unitPriceCents: 10_000,
      productId: SAMPLE_PRODUCT.id,
      billingInterval: "ONE_TIME",
      maxInstallments: 6,
      paymentMethod: "PIX",
      requestedInstallments: 1,
      coupon: {
        ...SAMPLE_COUPON,
        applicableProductIds: ["01950300-0000-7000-8000-000000000099"],
      },
      now: BASE_NOW,
    });
    expect(wrongProduct.ok).toBe(false);

    const pixInstallments = calculateOrderPricing({
      unitPriceCents: 10_000,
      productId: SAMPLE_PRODUCT.id,
      billingInterval: "ONE_TIME",
      maxInstallments: 6,
      paymentMethod: "PIX",
      requestedInstallments: 3,
      coupon: null,
      now: BASE_NOW,
    });
    expect(pixInstallments.ok).toBe(false);
    if (!pixInstallments.ok) expect(pixInstallments.error.code).toBe("VALIDATION_ERROR");
  });

  it("valida CPF e CNPJ com dígitos verificadores oficiais", () => {
    expect(stripDocumentDigits("529.982.247-25")).toBe("52998224725");
    expect(isValidCpfOrCnpj("529.982.247-25")).toBe(true);
    expect(isValidCpfOrCnpj("52998224726")).toBe(false);
    expect(isValidCpfOrCnpj("111.111.111-11")).toBe(false);
    expect(isValidCpfOrCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCpfOrCnpj("11.222.333/0001-82")).toBe(false);
  });

  it("impõe máquina de estados de pedidos, assinaturas e mapeamento de eventos Asaas", () => {
    expect(canTransitionOrder("PENDING", "PAID")).toBe(true);
    expect(canTransitionOrder("PAID", "REFUNDED")).toBe(true);
    expect(canTransitionOrder("PAID", "CHARGEBACK")).toBe(true);
    expect(canTransitionOrder("REFUNDED", "PAID")).toBe(false);
    expect(canTransitionOrder("FAILED", "PAID")).toBe(false);

    expect(canTransitionSubscription("TRIALING", "ACTIVE")).toBe(true);
    expect(canTransitionSubscription("ACTIVE", "PAST_DUE")).toBe(true);

    expect(mapAsaasEventToDirective("PAYMENT_CONFIRMED")).toBe("MARK_PAID");
    expect(mapAsaasEventToDirective("PAYMENT_REFUNDED")).toBe("MARK_REFUNDED");
    expect(mapAsaasEventToDirective("PAYMENT_CHARGEBACK_REQUESTED")).toBe("MARK_CHARGEBACK");
    expect(mapAsaasEventToDirective("PAYMENT_CREATED")).toBe("IGNORE");
  });

  it("verifica token de webhook Asaas em tempo constante", () => {
    const adapter = new AsaasPaymentAdapter({
      apiKey: undefined,
      apiBaseUrl: "https://api-sandbox.asaas.com/v3",
      webhookToken: "whsec_segredo_muito_forte_123",
      appUrl: "http://localhost:3000",
      isProductionHttps: false,
    });

    expect(adapter.verifyWebhookToken("whsec_segredo_muito_forte_123")).toBe(true);
    expect(adapter.verifyWebhookToken("whsec_segredo_muito_forte_124")).toBe(false);
    expect(adapter.verifyWebhookToken("curto")).toBe(false);
    expect(adapter.verifyWebhookToken(null)).toBe(false);
  });
});

describe("CatalogBillingService — rollback em falha de gateway e reconciliação", () => {
  function createMockRepo(): CatalogBillingRepositoryPort {
    const reservedOrder: OrderRecord = {
      id: "01950500-0000-7000-8000-000000000001",
      userId: SAMPLE_ACTOR.user.id,
      couponId: null,
      status: "PENDING",
      subtotalCents: 49_700,
      discountCents: 0,
      totalCents: 49_700,
      currency: "BRL",
      paymentMethod: "PIX",
      installments: 1,
      provider: "ASAAS",
      providerPaymentId: null,
      providerCheckoutUrl: null,
      pixCopyPaste: null,
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
      paidAt: null,
      createdAt: BASE_NOW,
    };

    return {
      listPublishedProducts: vi.fn().mockResolvedValue([]),
      findPublishedProductBySlug: vi.fn().mockResolvedValue(SAMPLE_PRODUCT),
      findPublishedProductById: vi.fn().mockResolvedValue(SAMPLE_PRODUCT),
      findCouponByCode: vi.fn().mockResolvedValue(null),
      findOrderByIdempotencyKey: vi.fn().mockResolvedValue(null),
      reserveOrderAtomically: vi.fn().mockResolvedValue(ok(reservedOrder)),
      attachGatewayPaymentToOrder: vi.fn(),
      markOrderFailedAndReleaseResources: vi.fn().mockResolvedValue(undefined),
      applyPaymentWebhookAtomically: vi.fn().mockResolvedValue(
        ok({
          duplicate: false,
          orderId: reservedOrder.id,
          nextStatus: "PAID",
          grantedEntitlement: true,
          creditsAdded: 0,
        }),
      ),
      listStalePendingOrders: vi.fn().mockResolvedValue([
        {
          orderId: reservedOrder.id,
          providerPaymentId: "pay_live_123",
          createdAt: new Date("2026-12-26T10:00:00.000Z"),
        },
      ]),
      getUserBillingSummary: vi.fn(),
    };
  }

  it("bloqueia checkout sem autenticação e libera recursos se o gateway falhar", async () => {
    const repo = createMockRepo();
    const gateway: PaymentGatewayPort = {
      providerName: "ASAAS",
      verifyWebhookToken: () => true,
      createPaymentOrSubscription: vi
        .fn()
        .mockResolvedValue(err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "billing.errors.gatewayFailed"))),
      fetchPaymentStatus: vi.fn(),
    };

    const service = new CatalogBillingService({
      repo,
      paymentGateway: gateway,
      cipher: {
        encrypt: (v: string) => `enc:${v}`,
        decrypt: (v: string) => ok(v.replace(/^enc:/u, "")),
        sha256Hex: (v: string) => v,
        hmacHex: (v: string) => v,
        generateOpaqueToken: () => "tok",
      },
      clock: { now: () => BASE_NOW },
    });

    const unauth = await service.createCheckoutSession(
      null,
      {
        productId: SAMPLE_PRODUCT.id,
        paymentMethod: "PIX",
        installments: 1,
        billingCustomer: { cpfCnpj: "52998224725", phone: "11988887777" },
        idempotencyKey: "11111111-1111-4111-8111-111111111111",
      },
      "pt",
    );
    expect(unauth.ok).toBe(false);
    if (!unauth.ok) expect(unauth.error.code).toBe("UNAUTHORIZED");

    const gwFail = await service.createCheckoutSession(
      SAMPLE_ACTOR,
      {
        productId: SAMPLE_PRODUCT.id,
        paymentMethod: "PIX",
        installments: 1,
        billingCustomer: { cpfCnpj: "52998224725", phone: "11988887777" },
        idempotencyKey: "11111111-1111-4111-8111-111111111111",
      },
      "pt",
    );
    expect(gwFail.ok).toBe(false);
    expect(repo.markOrderFailedAndReleaseResources).toHaveBeenCalledTimes(1);
  });

  it("reconcilia pedidos pendentes antigos com o gateway de forma idempotente", async () => {
    const repo = createMockRepo();
    const gateway: PaymentGatewayPort = {
      providerName: "ASAAS",
      verifyWebhookToken: () => true,
      createPaymentOrSubscription: vi.fn(),
      fetchPaymentStatus: vi.fn().mockResolvedValue(
        ok({
          providerPaymentId: "pay_live_123",
          normalizedStatus: "PAID",
          rawStatus: "CONFIRMED",
        }),
      ),
    };

    const service = new CatalogBillingService({
      repo,
      paymentGateway: gateway,
      cipher: {
        encrypt: (v: string) => v,
        decrypt: (v: string) => ok(v),
        sha256Hex: (v: string) => v,
        hmacHex: (v: string) => v,
        generateOpaqueToken: () => "tok",
      },
      clock: { now: () => BASE_NOW },
    });

    const summary = await service.reconcilePendingOrders(15);
    expect(summary).toEqual({ checked: 1, updated: 1 });
    expect(repo.applyPaymentWebhookAtomically).toHaveBeenCalledWith(
      expect.objectContaining({
        providerEventId: "reconcile:pay_live_123:PAID",
        eventType: "PAYMENT_CONFIRMED",
      }),
    );
  });

  it("converte valores em reais para centavos inteiros exatos sem erro de ponto flutuante", () => {
    expect(parseBrlReaisToCents("297")).toBe(29_700);
    expect(parseBrlReaisToCents("297,00")).toBe(29_700);
    expect(parseBrlReaisToCents("297,5")).toBe(29_750);
    expect(parseBrlReaisToCents("19.99")).toBe(1_999);
    expect(parseBrlReaisToCents("1.297,50")).toBe(129_750);
    expect(parseBrlReaisToCents("1.200")).toBe(120_000);
    expect(parseBrlReaisToCents("R$ 49,90")).toBe(4_990);
    expect(parseBrlReaisToCents("0,00")).toBe(0);

    expect(parseBrlReaisToCents("")).toBeNull();
    expect(parseBrlReaisToCents("-10,00")).toBeNull();
    expect(parseBrlReaisToCents("10,123")).toBeNull();
    expect(parseBrlReaisToCents("abc")).toBeNull();

    expect(formatCentsForBrlInput(29_700)).toBe("297,00");
    expect(formatCentsForBrlInput(1_999)).toBe("19,99");
    expect(formatCentsForBrlInput(0)).toBe("0,00");
  });

  it("aplica condições comerciais, parcela mínima, desconto Pix e precedência campanha vs cupom", () => {
    const defaultRule: CommercialRuleRecord = {
      id: "01950600-0000-7000-8000-000000000001",
      name: "Condição Padrão",
      description: null,
      acceptedPaymentMethods: ["PIX", "CREDIT_CARD"],
      maxInstallments: 6,
      minInstallmentCents: 5_000,
      pixDiscountPct: 5,
      isDefault: true,
      isActive: true,
      deletedAt: null,
      createdAt: BASE_NOW,
      updatedAt: BASE_NOW,
    };

    const promoRule: CommercialRuleRecord = {
      ...defaultRule,
      id: "01950600-0000-7000-8000-000000000002",
      name: "Black Friday 12x",
      maxInstallments: 12,
      minInstallmentCents: 3_000,
      pixDiscountPct: 10,
      isDefault: false,
    };

    const activeCampaign: OfferCampaignRecord = {
      id: "01950700-0000-7000-8000-000000000001",
      name: "Lançamento A1",
      badgePt: "Oferta de lançamento",
      badgeIt: "Offerta lancio",
      discountType: "PERCENTAGE",
      discountValue: 20,
      overrideCommercialRuleId: promoRule.id,
      applicableProductIds: [SAMPLE_PRODUCT.id],
      startsAt: new Date("2026-12-01T00:00:00.000Z"),
      endsAt: new Date("2027-01-01T00:00:00.000Z"),
      isActive: true,
      deletedAt: null,
      createdAt: BASE_NOW,
      updatedAt: BASE_NOW,
    };

    // Parcela mínima limita parcelamento (R$ 120,00 com parcela mínima R$ 50,00 => máx 2x)
    expect(computeMaxInstallmentsForPrice(12_000, 6, 5_000)).toBe(2);
    expect(computeMaxInstallmentsForPrice(2_000, 6, 5_000)).toBe(1);

    const resolved = resolveEffectiveCommercialConditions({
      productId: SAMPLE_PRODUCT.id,
      unitPriceCents: 10_000,
      fallbackMaxInstallments: 1,
      productRule: null,
      defaultRule,
      allRulesById: new Map([
        [defaultRule.id, defaultRule],
        [promoRule.id, promoRule],
      ]),
      activeCampaigns: [activeCampaign],
      locale: "pt",
      now: BASE_NOW,
    });

    expect(resolved.conditions.overriddenByCampaign).toBe(true);
    expect(resolved.conditions.pixDiscountPct).toBe(10);
    expect(resolved.campaignSummary?.promotionalPriceCents).toBe(8_000);

    // 1) Não acumulável: campanha (20% = 2000) vence cupom (10% = 1000) + Pix 10% sobre 8000 = 800 => total 7200
    const nonStackable = calculateOrderPricing({
      unitPriceCents: 10_000,
      productId: SAMPLE_PRODUCT.id,
      billingInterval: "ONE_TIME",
      maxInstallments: 12,
      paymentMethod: "PIX",
      requestedInstallments: 1,
      coupon: { ...SAMPLE_COUPON, stackableWithCampaign: false },
      commercialRule: resolved.conditions,
      campaign: resolved.campaign,
      now: BASE_NOW,
    });
    expect(nonStackable.ok).toBe(true);
    if (nonStackable.ok) {
      expect(nonStackable.data.campaignDiscountCents).toBe(2_000);
      expect(nonStackable.data.couponDiscountCents).toBe(0);
      expect(nonStackable.data.couponCode).toBeNull();
      expect(nonStackable.data.pixDiscountCents).toBe(800);
      expect(nonStackable.data.totalCents).toBe(7_200);
    }

    // 2) Acumulável: campanha 20% (2000 -> 8000), depois cupom 10% sobre 8000 (800 -> 7200), depois Pix 10% (720 -> 6480)
    const stackable = calculateOrderPricing({
      unitPriceCents: 10_000,
      productId: SAMPLE_PRODUCT.id,
      billingInterval: "ONE_TIME",
      maxInstallments: 12,
      paymentMethod: "PIX",
      requestedInstallments: 1,
      coupon: { ...SAMPLE_COUPON, stackableWithCampaign: true },
      commercialRule: resolved.conditions,
      campaign: resolved.campaign,
      now: BASE_NOW,
    });
    expect(stackable.ok).toBe(true);
    if (stackable.ok) {
      expect(stackable.data.campaignDiscountCents).toBe(2_000);
      expect(stackable.data.couponDiscountCents).toBe(800);
      expect(stackable.data.pixDiscountCents).toBe(720);
      expect(stackable.data.totalCents).toBe(6_480);
    }

    // 3) Método não aceito pela condição comercial (BOLETO bloqueado => 422)
    const blockedMethod = calculateOrderPricing({
      unitPriceCents: 10_000,
      productId: SAMPLE_PRODUCT.id,
      billingInterval: "ONE_TIME",
      maxInstallments: 6,
      paymentMethod: "BOLETO",
      requestedInstallments: 1,
      coupon: null,
      commercialRule: resolved.conditions,
      campaign: null,
      now: BASE_NOW,
    });
    expect(blockedMethod.ok).toBe(false);
    if (!blockedMethod.ok) {
      expect(blockedMethod.error.httpStatus).toBe(422);
      expect(blockedMethod.error.messageKey).toBe("billing.errors.paymentMethodNotAllowed");
    }
  });
});

describe("E-mail pós-pagamento no outbox (ORDER_PAID)", () => {
  const ORDER_ID = "01950500-0000-7000-8000-0000000000bb";
  const JOB_ID = "01950500-0000-7000-8000-0000000000aa";

  const CONTEXT: OrderPaidNotificationContext = {
    orderId: ORDER_ID,
    userId: SAMPLE_ACTOR.user.id,
    toEmail: SAMPLE_ACTOR.user.email,
    recipientName: SAMPLE_ACTOR.user.name,
    locale: "pt",
    productTitle: SAMPLE_PRODUCT.title,
    productType: SAMPLE_PRODUCT.productType,
    totalCents: 49_700,
    paymentMethod: "PIX",
    installments: 1,
    paidAt: BASE_NOW,
  };

  function createOutboxStack(
    options: {
      readonly context?: OrderPaidNotificationContext | null;
      readonly emailFails?: boolean;
      readonly payloadJson?: Readonly<Record<string, unknown>>;
    } = {},
  ) {
    const job: OutboxJobRecord = {
      id: JOB_ID,
      jobType: "SEND_EMAIL",
      dedupeKey: buildOrderPaidEmailDedupeKey(ORDER_ID),
      payloadJson:
        options.payloadJson ?? buildOrderPaidEmailPayload({ orderId: ORDER_ID, locale: "pt" }),
      status: "RUNNING",
      attempts: 1,
      maxAttempts: 5,
      nextRunAt: BASE_NOW,
      lastError: null,
      lockedAt: BASE_NOW,
      completedAt: null,
      createdAt: BASE_NOW,
      updatedAt: BASE_NOW,
    };
    const repo = {
      claimDueOutboxJobs: vi.fn().mockResolvedValue([job]),
      claimOutboxJobsByIds: vi.fn().mockResolvedValue([job]),
      markOutboxJobCompleted: vi.fn().mockResolvedValue(undefined),
      markOutboxJobFailed: vi.fn().mockResolvedValue(undefined),
    };
    const sendOrderPaidEmail = vi.fn().mockResolvedValue(
      options.emailFails
        ? err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"))
        : ok(undefined),
    );
    const orderPaidNotifications: OrderPaidNotificationPort = {
      findOrderPaidNotificationContext: vi
        .fn()
        .mockResolvedValue(options.context === undefined ? CONTEXT : options.context),
    };
    const billingEmailPort: BillingNotificationEmailPort = { sendOrderPaidEmail };

    const processor = new OutboxProcessorService({
      repo: repo as unknown as BookingRepositoryPort,
      videoMeetingPort: {} as unknown as VideoMeetingPort,
      emailPort: { sendBookingEmail: vi.fn() },
      billingEmailPort,
      orderPaidNotifications,
      clock: { now: () => BASE_NOW },
      appUrl: "http://localhost:3001",
      defaultPolicy: {
        defaultMeetingProvider: "ZOOM",
        rescheduleMinHours: 24,
        minLeadHours: 6,
        fallbackMeetingUrl: null,
      },
      logger: TEST_LOGGER,
    });

    return { processor, repo, sendOrderPaidEmail, orderPaidNotifications };
  }

  it("gera dedupe_key determinística por pedido e payload ORDER_PAID canônico", () => {
    expect(ORDER_PAID_EMAIL_KIND).toBe("ORDER_PAID");
    expect(buildOrderPaidEmailDedupeKey(ORDER_ID)).toBe(`email:ORDER_PAID:${ORDER_ID}`);
    expect(buildOrderPaidEmailDedupeKey(ORDER_ID)).toBe(buildOrderPaidEmailDedupeKey(ORDER_ID));
    expect(buildOrderPaidEmailDedupeKey("outro-pedido")).not.toBe(
      buildOrderPaidEmailDedupeKey(ORDER_ID),
    );
    expect(buildOrderPaidEmailPayload({ orderId: ORDER_ID, locale: "it" })).toEqual({
      kind: "ORDER_PAID",
      orderId: ORDER_ID,
      locale: "it",
    });
  });

  it("processa SEND_EMAIL ORDER_PAID enviando o e-mail de acesso e conclui o job", async () => {
    const { processor, repo, sendOrderPaidEmail } = createOutboxStack();

    const summary = await processor.processPendingJobs(5);

    expect(summary).toEqual({ claimed: 1, completed: 1, failed: 0 });
    expect(sendOrderPaidEmail).toHaveBeenCalledTimes(1);
    expect(sendOrderPaidEmail).toHaveBeenCalledWith({
      toEmail: CONTEXT.toEmail,
      recipientName: CONTEXT.recipientName,
      locale: "pt",
      productTitle: SAMPLE_PRODUCT.title,
      totalCents: 49_700,
      paymentMethod: "PIX",
      installments: 1,
      accessUrl: "http://localhost:3001/pt/conta",
    });
    expect(repo.markOutboxJobCompleted).toHaveBeenCalledWith(JOB_ID, BASE_NOW);
    expect(repo.markOutboxJobFailed).not.toHaveBeenCalled();
  });

  it("não envia e conclui sem erro quando o pedido já não está PAID (contexto ausente)", async () => {    const { processor, repo, sendOrderPaidEmail } = createOutboxStack({ context: null });

    const summary = await processor.processPendingJobs(5);

    expect(summary).toEqual({ claimed: 1, completed: 1, failed: 0 });
    expect(sendOrderPaidEmail).not.toHaveBeenCalled();
    expect(repo.markOutboxJobCompleted).toHaveBeenCalledWith(JOB_ID, BASE_NOW);
    expect(repo.markOutboxJobFailed).not.toHaveBeenCalled();
  });

  it("mantém o job para retry com backoff quando o provedor de e-mail falha", async () => {
    const { processor, repo, sendOrderPaidEmail } = createOutboxStack({ emailFails: true });

    const summary = await processor.processPendingJobs(5);

    expect(summary).toEqual({ claimed: 1, completed: 0, failed: 1 });
    expect(sendOrderPaidEmail).toHaveBeenCalledTimes(1);
    expect(repo.markOutboxJobCompleted).not.toHaveBeenCalled();
    expect(repo.markOutboxJobFailed).toHaveBeenCalledWith({
      jobId: JOB_ID,
      attempts: 1,
      maxAttempts: 5,
      errorMessage: expect.stringContaining("ORDER_PAID"),
      nextRunAt: expect.any(Date),
    });
  });

  it("marca como falha job ORDER_PAID sem orderId no payload", async () => {
    const { processor, repo, sendOrderPaidEmail } = createOutboxStack({
      payloadJson: { kind: "ORDER_PAID" },
    });

    const summary = await processor.processPendingJobs(5);

    expect(summary).toEqual({ claimed: 1, completed: 0, failed: 1 });
    expect(sendOrderPaidEmail).not.toHaveBeenCalled();
    expect(repo.markOutboxJobCompleted).not.toHaveBeenCalled();
    expect(repo.markOutboxJobFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: JOB_ID,
        errorMessage: expect.stringContaining("orderId"),
      }),
    );
  });

  it("monta o e-mail bilíngue de pagamento confirmado no ResendEmailAdapter (dev ok, produção fail-closed)", async () => {
    const stdoutSpy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      const devAdapter = new ResendEmailAdapter({
        apiKey: undefined,
        fromAddress: "Júlia Pontes <noreply@juliapontes.test>",
        isProductionHttps: false,
      });
      const emailInput = {
        toEmail: CONTEXT.toEmail,
        recipientName: CONTEXT.recipientName,
        productTitle: CONTEXT.productTitle,
        totalCents: 56_000,
      };

      const ptRes = await devAdapter.sendOrderPaidEmail({
        ...emailInput,
        locale: "pt",
        paymentMethod: "PIX",
        installments: 1,
        accessUrl: "http://localhost:3001/pt/conta",
      });
      const itRes = await devAdapter.sendOrderPaidEmail({
        ...emailInput,
        locale: "it",
        paymentMethod: "CREDIT_CARD",
        installments: 3,
        accessUrl: "http://localhost:3001/it/conta",
      });

      expect(ptRes.ok).toBe(true);
      expect(itRes.ok).toBe(true);
      // Em dev o link de acesso sai como log estruturado (linha JSON) em stdout.
      const devLinks = stdoutSpy.mock.calls
        .map((call) => String(call[0]))
        .filter((line) => line.includes('"msg":"email.dev_link"'))
        .map((line) => JSON.parse(line) as { level: string; msg: string; context: { kind: string; url: string } });
      expect(devLinks).toHaveLength(2);
      expect(devLinks.map((entry) => [entry.level, entry.msg, entry.context.kind, entry.context.url])).toEqual([
        ["info", "email.dev_link", "billing", "http://localhost:3001/pt/conta"],
        ["info", "email.dev_link", "billing", "http://localhost:3001/it/conta"],
      ]);

      const prodAdapter = new ResendEmailAdapter({
        apiKey: undefined,
        fromAddress: "Júlia Pontes <noreply@juliapontes.test>",
        isProductionHttps: true,
      });
      const prodRes = await prodAdapter.sendOrderPaidEmail({
        ...emailInput,
        locale: "pt",
        paymentMethod: "PIX",
        installments: 1,
        accessUrl: "https://app.juliapontes.com.br/pt/conta",
      });
      expect(prodRes.ok).toBe(false);
      if (!prodRes.ok) expect(prodRes.error.code).toBe("EXTERNAL_PROVIDER_ERROR");
    } finally {
      stdoutSpy.mockRestore();
    }
  });

  it("dreno direcionado por id não é faminto pelo backlog FIFO de outros jobs", async () => {
    const { processor, repo, sendOrderPaidEmail } = createOutboxStack();

    const summary = await processor.processJobsByIds([JOB_ID]);

    expect(summary).toEqual({ claimed: 1, completed: 1, failed: 0 });
    expect(repo.claimOutboxJobsByIds).toHaveBeenCalledWith([JOB_ID], BASE_NOW);
    expect(repo.claimDueOutboxJobs).not.toHaveBeenCalled();
    expect(sendOrderPaidEmail).toHaveBeenCalledTimes(1);
    expect(repo.markOutboxJobCompleted).toHaveBeenCalledWith(JOB_ID, BASE_NOW);
  });

  it("processJobsByIds devolve resumo vazio para job já processado e ignora lista vazia", async () => {
    const { processor, repo } = createOutboxStack();
    repo.claimOutboxJobsByIds.mockResolvedValueOnce([]);

    const alreadyDone = await processor.processJobsByIds([JOB_ID]);
    expect(alreadyDone).toEqual({ claimed: 0, completed: 0, failed: 0 });
    expect(repo.markOutboxJobCompleted).not.toHaveBeenCalled();

    repo.claimOutboxJobsByIds.mockClear();
    const empty = await processor.processJobsByIds([]);
    expect(empty).toEqual({ claimed: 0, completed: 0, failed: 0 });
    expect(repo.claimOutboxJobsByIds).not.toHaveBeenCalled();
  });

  it("processJobsByIds aplica o mesmo retry com backoff quando o job falha", async () => {
    const { processor, repo } = createOutboxStack({ emailFails: true });

    const summary = await processor.processJobsByIds([JOB_ID]);

    expect(summary).toEqual({ claimed: 1, completed: 0, failed: 1 });
    expect(repo.markOutboxJobCompleted).not.toHaveBeenCalled();
    expect(repo.markOutboxJobFailed).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: JOB_ID, nextRunAt: expect.any(Date) }),
    );
  });
});
