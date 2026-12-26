import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type {
  GatewayChargeInput,
  GatewayChargeResult,
  GatewayPaymentStatusSnapshot,
  PaymentGatewayPort,
} from "@/domain/ports/billing.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const asaasCustomerSchema = z.object({ id: z.string().min(1) });
const asaasPaymentSchema = z.object({
  id: z.string().min(1),
  invoiceUrl: z.string().url().optional(),
  bankSlipUrl: z.string().url().optional(),
  status: z.string().optional(),
});
const asaasPixSchema = z.object({
  payload: z.string().min(1).optional(),
});
const asaasSubscriptionSchema = z.object({
  id: z.string().min(1),
});
const asaasPaymentListSchema = z.object({
  data: z.array(asaasPaymentSchema),
});

function mapAsaasStatus(
  rawStatus: string,
): GatewayPaymentStatusSnapshot["normalizedStatus"] {
  switch (rawStatus.toUpperCase()) {
    case "RECEIVED":
    case "CONFIRMED":
    case "RECEIVED_IN_CASH":
      return "PAID";
    case "REFUNDED":
    case "REFUND_REQUESTED":
      return "REFUNDED";
    case "CHARGEBACK_REQUESTED":
    case "CHARGEBACK_DISPUTE":
    case "AWAITING_CHARGEBACK_REVERSAL":
      return "CHARGEBACK";
    case "OVERDUE":
      return "FAILED";
    case "DELETED":
      return "CANCELED";
    default:
      return "PENDING";
  }
}

/**
 * Adaptador Asaas v3 em escopo mínimo **PCI-DSS SAQ-A** (`ADR-0002`).
 * - O servidor **nunca** toca em número de cartão (PAN) ou CVV;
 * - Verificação do header `asaas-access-token` estritamente em tempo constante (`timingSafeEqual`);
 * - Em ambiente local HTTP sem `ASAAS_API_KEY`, gera cobrança sandbox determinística para validação.
 */
export class AsaasPaymentAdapter implements PaymentGatewayPort {
  readonly providerName = "ASAAS" as const;

  constructor(
    private readonly config: {
      readonly apiKey: string | undefined;
      readonly apiBaseUrl: string;
      readonly webhookToken: string | undefined;
      readonly appUrl: string;
      readonly isProductionHttps: boolean;
    },
  ) {}

  verifyWebhookToken(providedToken: string | null): boolean {
    const expected = this.config.webhookToken;
    if (!expected || !providedToken) {
      return false;
    }

    const expectedBuf = Buffer.from(expected, "utf8");
    const providedBuf = Buffer.from(providedToken, "utf8");
    if (expectedBuf.length !== providedBuf.length) {
      return false;
    }

    return timingSafeEqual(expectedBuf, providedBuf);
  }

  private async asaasFetch<T>(
    path: string,
    init: RequestInit,
    schema: z.ZodType<T>,
  ): Promise<Result<T, AppError>> {
    const base = this.config.apiBaseUrl.replace(/\/+$/u, "");
    try {
      const response = await fetch(`${base}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          access_token: this.config.apiKey ?? "",
          ...(init.headers ?? {}),
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "billing.errors.gatewayFailed"));
      }

      const parsed = schema.safeParse(await response.json());
      if (!parsed.success) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "billing.errors.gatewayFailed"));
      }

      return ok(parsed.data);
    } catch {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "billing.errors.gatewayFailed"));
    }
  }

  async createPaymentOrSubscription(
    input: GatewayChargeInput,
  ): Promise<Result<GatewayChargeResult, AppError>> {
    if (!this.config.apiKey) {
      if (this.config.isProductionHttps) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "billing.errors.gatewayFailed"));
      }

      const suffix = createHash("sha256")
        .update(input.orderId)
        .digest("hex")
        .slice(0, 12);
      const providerPaymentId = `pay_sandbox_${suffix}`;
      const providerSubscriptionId =
        input.billingInterval !== "ONE_TIME" ? `sub_sandbox_${suffix}` : null;
      const checkoutUrl = `${this.config.appUrl.replace(/\/+$/u, "")}/pt/checkout?pedido=${input.orderId}&sandbox=1`;
      const pixCopyPaste =
        input.paymentMethod === "PIX"
          ? `00020126580014BR.GOV.BCB.PIX0136sandbox-juliapontes-${suffix}5204000053039865802BR5912JULIA PONTES6009SAO PAULO6304ABCD`
          : null;

      return ok(
        Object.freeze({
          provider: "ASAAS",
          providerPaymentId,
          providerSubscriptionId,
          checkoutUrl,
          pixCopyPaste,
        }),
      );
    }

    const customerRes = await this.asaasFetch(
      "/customers",
      {
        method: "POST",
        body: JSON.stringify({
          name: input.customerName,
          email: input.customerEmail,
          cpfCnpj: input.customerCpfCnpj,
          mobilePhone: input.customerPhone,
          ...(input.customerPostalCode ? { postalCode: input.customerPostalCode } : {}),
        }),
      },
      asaasCustomerSchema,
    );
    if (!customerRes.ok) {
      return customerRes;
    }

    const billingType = input.paymentMethod;
    const valueReais = Number((input.amountCents / 100).toFixed(2));

    if (input.billingInterval !== "ONE_TIME") {
      const subRes = await this.asaasFetch(
        "/subscriptions",
        {
          method: "POST",
          body: JSON.stringify({
            customer: customerRes.data.id,
            billingType,
            value: valueReais,
            nextDueDate: input.dueDateIso,
            cycle: input.billingInterval === "ANNUAL" ? "YEARLY" : "MONTHLY",
            description: input.description,
            externalReference: input.orderId,
          }),
        },
        asaasSubscriptionSchema,
      );
      if (!subRes.ok) {
        return subRes;
      }

      const paymentsRes = await this.asaasFetch(
        `/subscriptions/${subRes.data.id}/payments`,
        { method: "GET" },
        asaasPaymentListSchema,
      );
      const firstPayment = paymentsRes.ok ? paymentsRes.data.data[0] : undefined;
      const paymentId = firstPayment?.id ?? subRes.data.id;
      const checkoutUrl =
        firstPayment?.invoiceUrl ??
        `${this.config.appUrl.replace(/\/+$/u, "")}/pt/conta`;

      let pixCopyPaste: string | null = null;
      if (billingType === "PIX" && firstPayment?.id) {
        const pixRes = await this.asaasFetch(
          `/payments/${firstPayment.id}/pixQrCode`,
          { method: "GET" },
          asaasPixSchema,
        );
        if (pixRes.ok) {
          pixCopyPaste = pixRes.data.payload ?? null;
        }
      }

      return ok(
        Object.freeze({
          provider: "ASAAS",
          providerPaymentId: paymentId,
          providerSubscriptionId: subRes.data.id,
          checkoutUrl,
          pixCopyPaste,
        }),
      );
    }

    const paymentBody: Record<string, unknown> = {
      customer: customerRes.data.id,
      billingType,
      value: valueReais,
      dueDate: input.dueDateIso,
      description: input.description,
      externalReference: input.orderId,
    };

    if (billingType === "CREDIT_CARD" && input.installments > 1) {
      paymentBody.installmentCount = input.installments;
      paymentBody.totalValue = valueReais;
      delete paymentBody.value;
    }

    const payRes = await this.asaasFetch(
      "/payments",
      {
        method: "POST",
        body: JSON.stringify(paymentBody),
      },
      asaasPaymentSchema,
    );
    if (!payRes.ok) {
      return payRes;
    }

    let pixCopyPaste: string | null = null;
    if (billingType === "PIX") {
      const pixRes = await this.asaasFetch(
        `/payments/${payRes.data.id}/pixQrCode`,
        { method: "GET" },
        asaasPixSchema,
      );
      if (pixRes.ok) {
        pixCopyPaste = pixRes.data.payload ?? null;
      }
    }

    const checkoutUrl =
      payRes.data.invoiceUrl ??
      payRes.data.bankSlipUrl ??
      `${this.config.appUrl.replace(/\/+$/u, "")}/pt/conta`;

    return ok(
      Object.freeze({
        provider: "ASAAS",
        providerPaymentId: payRes.data.id,
        providerSubscriptionId: null,
        checkoutUrl,
        pixCopyPaste,
      }),
    );
  }

  async fetchPaymentStatus(
    providerPaymentId: string,
  ): Promise<Result<GatewayPaymentStatusSnapshot, AppError>> {
    if (!this.config.apiKey) {
      return ok(
        Object.freeze({
          providerPaymentId,
          normalizedStatus: "PENDING",
          rawStatus: "PENDING",
        }),
      );
    }

    const res = await this.asaasFetch(
      `/payments/${encodeURIComponent(providerPaymentId)}`,
      { method: "GET" },
      asaasPaymentSchema,
    );
    if (!res.ok) {
      return res;
    }

    const rawStatus = res.data.status ?? "PENDING";
    return ok(
      Object.freeze({
        providerPaymentId,
        normalizedStatus: mapAsaasStatus(rawStatus),
        rawStatus,
      }),
    );
  }
}
