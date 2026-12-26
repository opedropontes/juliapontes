import { describe, expect, it, vi } from "vitest";
import { CatalogBillingService } from "@/application/billing/catalog-billing.service";
import { isValidCpfOrCnpj, stripDocumentDigits } from "@/domain/billing/cpf-cnpj";
import {
  canTransitionOrder,
  canTransitionSubscription,
  mapAsaasEventToDirective,
} from "@/domain/billing/order-state-machine";
import {
  calculateOrderPricing,
  formatBrlCents,
  normalizeCouponCode,
} from "@/domain/billing/pricing";
import type { CatalogProductDetail, CouponRecord, OrderRecord } from "@/domain/catalog/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type {
  CatalogBillingRepositoryPort,
  PaymentGatewayPort,
} from "@/domain/ports/billing.ports";
import { createAppError, err, ok } from "@/domain/shared/result";
import { AsaasPaymentAdapter } from "@/infrastructure/billing/asaas-payment.adapter";

const BASE_NOW = new Date("2026-12-26T12:00:00.000Z");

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
});
