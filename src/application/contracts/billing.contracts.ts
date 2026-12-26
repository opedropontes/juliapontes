import { z } from "zod";

export const paymentMethodSchema = z.enum(["PIX", "CREDIT_CARD", "BOLETO"]);

/**
 * Contrato Schema-First para pré-visualização server-side de preço/cupom.
 * `.strict()` bloqueia qualquer tentativa de injeção de preço ou dados extras.
 */
export const checkoutPreviewSchema = z
  .object({
    productId: z.string().uuid(),
    cohortId: z.string().uuid().optional().nullable(),
    couponCode: z.string().trim().max(40).optional().nullable(),
    paymentMethod: paymentMethodSchema.default("PIX"),
    installments: z.coerce.number().int().min(1).max(12).default(1),
  })
  .strict();

/**
 * Dados cadastrais mínimos exigidos pelo Asaas para emissão de cobrança no Brasil.
 * Escopo PCI-DSS SAQ-A (`ADR-0002`): **PROIBIDO** receber número de cartão (PAN), validade ou CVV.
 */
export const billingCustomerSchema = z
  .object({
    cpfCnpj: z.string().trim().min(11).max(18),
    phone: z.string().trim().min(8).max(20),
    postalCode: z.string().trim().min(8).max(12).optional(),
  })
  .strict();

/**
 * Contrato Schema-First de criação de sessão de checkout hospedado/Pix (`POST /api/checkout/session`).
 * Rejeita campos extras (`.strict()`) incluindo qualquer preço enviado pelo cliente ou dados de cartão.
 */
export const createCheckoutSessionSchema = z
  .object({
    productId: z.string().uuid(),
    cohortId: z.string().uuid().optional().nullable(),
    couponCode: z.string().trim().max(40).optional().nullable(),
    paymentMethod: paymentMethodSchema,
    installments: z.coerce.number().int().min(1).max(12).default(1),
    billingCustomer: billingCustomerSchema,
    idempotencyKey: z.string().uuid(),
  })
  .strict();

/**
 * Payload de evento recebido no webhook do Asaas (`POST /api/webhooks/asaas`).
 * Permite campos informativos adicionais do provedor sem quebrar com atualizações menores da API.
 */
export const asaasWebhookPayloadSchema = z.object({
  id: z.string().min(1).max(160).optional(),
  event: z.string().min(1).max(80),
  payment: z.object({
    id: z.string().min(1).max(160),
    subscription: z.string().min(1).max(160).optional().nullable(),
    externalReference: z.string().max(160).optional().nullable(),
    status: z.string().max(80).optional(),
  }),
});

/**
 * Contrato estrito para confirmação manual no modo sandbox local (desativado em produção/live).
 */
export const sandboxConfirmSchema = z
  .object({
    providerPaymentId: z.string().min(1).max(160),
    event: z
      .enum(["PAYMENT_CONFIRMED", "PAYMENT_REFUNDED"])
      .default("PAYMENT_CONFIRMED"),
  })
  .strict();

export type CheckoutPreviewInput = Readonly<z.infer<typeof checkoutPreviewSchema>>;
export type CreateCheckoutSessionInput = Readonly<z.infer<typeof createCheckoutSessionSchema>>;
export type AsaasWebhookPayload = Readonly<z.infer<typeof asaasWebhookPayloadSchema>>;
export type SandboxConfirmInput = Readonly<z.infer<typeof sandboxConfirmSchema>>;
