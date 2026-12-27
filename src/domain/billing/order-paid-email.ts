import type { SupportedLocale } from "@/domain/identity/types";

/** Identificador canônico do `kind` no payload dos jobs `SEND_EMAIL` de pagamento confirmado. */
export const ORDER_PAID_EMAIL_KIND = "ORDER_PAID" as const;

/**
 * Monta a `dedupe_key` determinística do e-mail pós-pagamento de um pedido.
 * O índice único `outbox_jobs_dedupe_key_unique_idx` garante que replays do webhook
 * (mesmo evento ou eventos distintos do provedor para o mesmo pagamento) nunca
 * enfileirem um segundo e-mail para o mesmo pedido.
 *
 * @param orderId - Identificador do pedido (`orders.id`).
 * @returns Chave de deduplicação no formato `email:ORDER_PAID:<orderId>`.
 * @example
 * buildOrderPaidEmailDedupeKey("01950500-0000-7000-8000-0000000000bb");
 * // => "email:ORDER_PAID:01950500-0000-7000-8000-0000000000bb"
 */
export function buildOrderPaidEmailDedupeKey(orderId: string): string {
  return `email:${ORDER_PAID_EMAIL_KIND}:${orderId}`;
}

/**
 * Monta o payload mínimo do job `SEND_EMAIL` de pagamento confirmado.
 * Apenas referências (sem PII): o worker lê e-mail, nome, produto e valores atuais
 * do banco para evitar dados pessoais duplicados em `outbox_jobs`.
 *
 * @param input.orderId - Identificador do pedido (`orders.id`).
 * @param input.locale - Locale preferido do comprador no momento da confirmação (`pt` | `it`).
 * @returns Objeto congelado `{ kind: "ORDER_PAID", orderId, locale }`.
 * @example
 * buildOrderPaidEmailPayload({ orderId: "01950500-0000-7000-8000-0000000000bb", locale: "pt" });
 * // => { kind: "ORDER_PAID", orderId: "01950500-0000-7000-8000-0000000000bb", locale: "pt" }
 */
export function buildOrderPaidEmailPayload(input: {
  readonly orderId: string;
  readonly locale: SupportedLocale;
}): Readonly<Record<string, unknown>> {
  return Object.freeze({
    kind: ORDER_PAID_EMAIL_KIND,
    orderId: input.orderId,
    locale: input.locale,
  });
}
