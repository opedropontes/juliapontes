import type {
  BillingInterval,
  CatalogProductDetail,
  CatalogProductSummary,
  CommercialRuleRecord,
  CouponRecord,
  OfferCampaignRecord,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  ProductDiscipline,
  ProductType,
  UserBillingSummary,
} from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { AppError, Result } from "@/domain/shared/result";

export interface GatewayChargeInput {
  readonly orderId: string;
  readonly customerName: string;
  readonly customerEmail: string;
  readonly customerCpfCnpj: string;
  readonly customerPhone: string;
  readonly customerPostalCode?: string;
  readonly description: string;
  readonly amountCents: number;
  readonly paymentMethod: PaymentMethod;
  readonly installments: number;
  readonly billingInterval: BillingInterval;
  readonly dueDateIso: string;
}

export interface GatewayChargeResult {
  readonly provider: "ASAAS";
  readonly providerPaymentId: string;
  readonly providerSubscriptionId: string | null;
  readonly checkoutUrl: string;
  readonly pixCopyPaste: string | null;
}

export interface GatewayPaymentStatusSnapshot {
  readonly providerPaymentId: string;
  readonly normalizedStatus: "PENDING" | "PAID" | "FAILED" | "REFUNDED" | "CHARGEBACK" | "CANCELED";
  readonly rawStatus: string;
}

/**
 * Porta hexagonal financeira (`ADR-0002` — SAQ-A estrito: nunca aceita PAN/CVV).
 */
export interface PaymentGatewayPort {
  readonly providerName: "ASAAS";
  verifyWebhookToken(providedToken: string | null): boolean;
  createPaymentOrSubscription(
    input: GatewayChargeInput,
  ): Promise<Result<GatewayChargeResult, AppError>>;
  fetchPaymentStatus(
    providerPaymentId: string,
  ): Promise<Result<GatewayPaymentStatusSnapshot, AppError>>;
}

export interface ReserveOrderTransactionInput {
  readonly orderId: string;
  readonly orderItemId: string;
  readonly userId: string;
  readonly productId: string;
  readonly cohortId: string | null;
  readonly couponId: string | null;
  readonly campaignId?: string | null;
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly paymentMethod: PaymentMethod;
  readonly installments: number;
  readonly idempotencyKey: string;
  readonly cpfCnpjEncrypted: string;
  readonly phone: string;
  /** SHA-256 dos dígitos do CPF — usado para o cupom de uso único por pessoa. */
  readonly cpfHash?: string | null;
  readonly now: Date;
}

export interface WebhookApplyResult {
  readonly duplicate: boolean;
  readonly orderId: string | null;
  readonly nextStatus: OrderStatus | null;
  readonly grantedEntitlement: boolean;
  readonly creditsAdded: number;
}

export interface StalePendingOrderRecord {
  readonly orderId: string;
  readonly providerPaymentId: string;
  readonly createdAt: Date;
}

/**
 * Contexto mínimo para o worker montar o e-mail bilíngue de pagamento confirmado.
 */
export interface OrderPaidNotificationContext {
  readonly orderId: string;
  readonly userId: string;
  readonly toEmail: string;
  readonly recipientName: string;
  readonly locale: SupportedLocale;
  readonly productTitle: string;
  readonly productType: ProductType;
  readonly totalCents: number;
  readonly paymentMethod: PaymentMethod;
  readonly installments: number;
  readonly paidAt: Date | null;
}

/**
 * Porta hexagonal de leitura do contexto de notificação pós-pagamento,
 * consumida pelo processador de `outbox_jobs` (`notifications`).
 */
export interface OrderPaidNotificationPort {
  /**
   * Busca o contexto de e-mail de um pedido **somente enquanto ele está `PAID`**.
   * Pedidos estornados, contestados ou inexistentes retornam `null` (o worker não envia
   * e-mail de confirmação para pagamento que já não está confirmado).
   *
   * @param orderId - Identificador do pedido (`orders.id`).
   * @returns Contexto congelado ou `null` quando o pedido não está apto ao e-mail.
   * @throws Nunca lança em ausência de registro; falhas de banco propagam para o worker.
   * @example
   * const ctx = await repo.findOrderPaidNotificationContext(orderId);
   * if (ctx) sendOrderPaidEmail({ toEmail: ctx.toEmail, locale: ctx.locale, ... });
   */
  findOrderPaidNotificationContext(orderId: string): Promise<OrderPaidNotificationContext | null>;
}

/**
 * Porta segregada (ISP) para o e-mail transacional de pagamento confirmado.
 * Implementada por `ResendEmailAdapter` sem acoplar os contratos de autenticação/agenda.
 */
export interface BillingNotificationEmailPort {
  /**
   * Envia o e-mail bilíngue de pagamento confirmado com o link de acesso à Área do Aluno.
   *
   * @param input - Destinatário, locale, título do produto, valor em centavos, método/parcelas e URL de acesso.
   * @returns `ok(undefined)` quando entregue ao provedor; `err(EXTERNAL_PROVIDER_ERROR)` em falha,
   *          o que mantém o job no outbox para retry com backoff.
   * @example
   * const res = await emailPort.sendOrderPaidEmail({
   *   toEmail: "aluno@exemplo.com",
   *   recipientName: "Aluno",
   *   locale: "pt",
   *   productTitle: "Pacote 4 Aulas",
   *   totalCents: 56_000,
   *   paymentMethod: "PIX",
   *   installments: 1,
   *   accessUrl: "https://app.juliapontes.com.br/pt/conta",
   * });
   */
  sendOrderPaidEmail(input: {
    readonly toEmail: string;
    readonly recipientName: string;
    readonly locale: SupportedLocale;
    readonly productTitle: string;
    readonly totalCents: number;
    readonly paymentMethod: PaymentMethod;
    readonly installments: number;
    readonly accessUrl: string;
  }): Promise<Result<void, AppError>>;
}

/**
 * Porta hexagonal de persistência para `catalog` e `billing`.
 */
export interface CatalogBillingRepositoryPort {
  listPublishedProducts(input: {
    readonly locale: SupportedLocale;
    readonly productType?: ProductType;
    readonly discipline?: ProductDiscipline;
  }): Promise<readonly CatalogProductSummary[]>;

  findPublishedProductBySlug(
    slug: string,
    locale: SupportedLocale,
  ): Promise<CatalogProductDetail | null>;

  findPublishedProductById(
    productId: string,
    locale: SupportedLocale,
  ): Promise<CatalogProductDetail | null>;

  listActiveCommercialRules?(): Promise<readonly CommercialRuleRecord[]>;
  listActiveOfferCampaigns?(now: Date): Promise<readonly OfferCampaignRecord[]>;

  findCouponByCode(normalizedCode: string): Promise<CouponRecord | null>;

  findOrderByIdempotencyKey(userId: string, idempotencyKey: string): Promise<OrderRecord | null>;

  /**
   * Reserva vaga na turma sob lock (`SELECT ... FOR UPDATE`), incrementa uso do cupom
   * e cria `orders` + `order_items` em transação atômica.
   */
  reserveOrderAtomically(
    input: ReserveOrderTransactionInput,
  ): Promise<Result<OrderRecord, AppError>>;

  attachGatewayPaymentToOrder(input: {
    readonly orderId: string;
    readonly userId: string;
    readonly productId: string;
    readonly provider: string;
    readonly providerPaymentId: string;
    readonly providerSubscriptionId: string | null;
    readonly checkoutUrl: string;
    readonly pixCopyPaste: string | null;
    readonly now: Date;
  }): Promise<OrderRecord>;

  markOrderFailedAndReleaseResources(orderId: string, now: Date): Promise<void>;

  /**
   * Processa webhook de forma estritamente idempotente (`payment_webhook_events` unique)
   * aplicando transições de pedido/assinatura, concessão/revogação de `entitlements`,
   * crédito no `lesson_credit_ledger`, liberação de vaga e `audit_logs`.
   */
  applyPaymentWebhookAtomically(input: {
    readonly provider: string;
    readonly providerEventId: string;
    readonly eventType: string;
    readonly providerPaymentId: string;
    readonly providerSubscriptionId: string | null;
    readonly expectedUserId?: string;
    readonly rawPayload: Readonly<Record<string, unknown>>;
    readonly now: Date;
  }): Promise<Result<WebhookApplyResult, AppError>>;

  listStalePendingOrders(olderThan: Date, limit?: number): Promise<readonly StalePendingOrderRecord[]>;

  getUserBillingSummary(userId: string, locale: SupportedLocale): Promise<UserBillingSummary>;
}
