import { describe, expect, it } from "vitest";
import {
  asaasWebhookPayloadSchema,
  checkoutPreviewSchema,
  createCheckoutSessionSchema,
} from "@/application/contracts/billing.contracts";

const VALID_UUID_1 = "01950300-0000-7000-8000-000000000001";
const VALID_UUID_2 = "01950399-0000-7000-8000-000000000099";

describe("Contratos Schema-First de Checkout SAQ-A & Webhooks (ADR-0002 / STRIDE)", () => {
  it("aceita payload SAQ-A válido sem dados de cartão nem preço do cliente", () => {
    const parsed = createCheckoutSessionSchema.safeParse({
      productId: VALID_UUID_1,
      paymentMethod: "PIX",
      installments: 1,
      billingCustomer: {
        cpfCnpj: "529.982.247-25",
        phone: "(11) 98888-7777",
      },
      idempotencyKey: VALID_UUID_2,
    });
    expect(parsed.success).toBe(true);
  });

  it("rejeita injeção de preço/desconto do cliente (Tampering STRIDE)", () => {
    const tamperedCheckout = createCheckoutSessionSchema.safeParse({
      productId: VALID_UUID_1,
      paymentMethod: "PIX",
      installments: 1,
      totalCents: 100,
      priceCents: 100,
      billingCustomer: {
        cpfCnpj: "52998224725",
        phone: "11988887777",
      },
      idempotencyKey: VALID_UUID_2,
    });
    expect(tamperedCheckout.success).toBe(false);

    const tamperedPreview = checkoutPreviewSchema.safeParse({
      productId: VALID_UUID_1,
      discountCents: 99_999,
    });
    expect(tamperedPreview.success).toBe(false);
  });

  it("rejeita estritamente qualquer campo de cartão PAN/CVV (PCI-DSS SAQ-A)", () => {
    const withPan = createCheckoutSessionSchema.safeParse({
      productId: VALID_UUID_1,
      paymentMethod: "CREDIT_CARD",
      installments: 3,
      cardNumber: "4111111111111111",
      cvv: "123",
      billingCustomer: {
        cpfCnpj: "52998224725",
        phone: "11988887777",
      },
      idempotencyKey: VALID_UUID_2,
    });
    expect(withPan.success).toBe(false);

    const withNestedCvv = createCheckoutSessionSchema.safeParse({
      productId: VALID_UUID_1,
      paymentMethod: "CREDIT_CARD",
      installments: 3,
      billingCustomer: {
        cpfCnpj: "52998224725",
        phone: "11988887777",
        cvv: "999",
      },
      idempotencyKey: VALID_UUID_2,
    });
    expect(withNestedCvv.success).toBe(false);
  });

  it("valida estrutura mínima do webhook Asaas tolerando metadados extras do provedor", () => {
    const valid = asaasWebhookPayloadSchema.safeParse({
      id: "evt_000123",
      event: "PAYMENT_CONFIRMED",
      dateCreated: "2026-12-26 12:00:00",
      payment: {
        id: "pay_000456",
        value: 497.0,
        status: "CONFIRMED",
        externalReference: VALID_UUID_1,
      },
    });
    expect(valid.success).toBe(true);

    const invalid = asaasWebhookPayloadSchema.safeParse({
      event: "PAYMENT_CONFIRMED",
      payment: {},
    });
    expect(invalid.success).toBe(false);
  });
});
