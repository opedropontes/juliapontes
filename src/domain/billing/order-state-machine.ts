import type { OrderStatus, SubscriptionStatus } from "@/domain/catalog/types";

const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = Object.freeze({
  PENDING: ["PAID", "FAILED", "CANCELED"],
  PAID: ["REFUNDED", "CHARGEBACK"],
  FAILED: [],
  REFUNDED: [],
  CHARGEBACK: [],
  CANCELED: [],
});

const SUBSCRIPTION_TRANSITIONS: Readonly<
  Record<SubscriptionStatus, readonly SubscriptionStatus[]>
> = Object.freeze({
  TRIALING: ["ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"],
  ACTIVE: ["PAST_DUE", "CANCELED", "EXPIRED"],
  PAST_DUE: ["ACTIVE", "CANCELED", "EXPIRED"],
  CANCELED: ["EXPIRED", "ACTIVE"],
  EXPIRED: ["ACTIVE"],
});

/**
 * Verifica se a transição de estado do pedido respeita a máquina de estados canônica
 * (`docs/architecture/fluxos-criticos.md` §1).
 */
export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

/**
 * Verifica se a transição de estado da assinatura respeita a máquina de estados canônica.
 */
export function canTransitionSubscription(
  from: SubscriptionStatus,
  to: SubscriptionStatus,
): boolean {
  return SUBSCRIPTION_TRANSITIONS[from].includes(to);
}

export type WebhookOrderDirective =
  | "MARK_PAID"
  | "MARK_FAILED"
  | "MARK_REFUNDED"
  | "MARK_CHARGEBACK"
  | "MARK_CANCELED"
  | "IGNORE";

/**
 * Mapeia eventos oficiais do webhook Asaas para diretivas determinísticas do domínio.
 */
export function mapAsaasEventToDirective(eventType: string): WebhookOrderDirective {
  switch (eventType) {
    case "PAYMENT_CONFIRMED":
    case "PAYMENT_RECEIVED":
      return "MARK_PAID";
    case "PAYMENT_OVERDUE":
    case "PAYMENT_REPROVED_BY_RISK_ANALYSIS":
      return "MARK_FAILED";
    case "PAYMENT_DELETED":
      return "MARK_CANCELED";
    case "PAYMENT_REFUNDED":
    case "PAYMENT_PARTIALLY_REFUNDED":
      return "MARK_REFUNDED";
    case "PAYMENT_CHARGEBACK_REQUESTED":
    case "PAYMENT_CHARGEBACK_DISPUTE":
    case "PAYMENT_AWAITING_CHARGEBACK_REVERSAL":
      return "MARK_CHARGEBACK";
    default:
      return "IGNORE";
  }
}
