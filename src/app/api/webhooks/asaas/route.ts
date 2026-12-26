import { NextResponse, type NextRequest } from "next/server";
import { createCatalogBillingContainer } from "@/application/billing/container";
import { asaasWebhookPayloadSchema } from "@/application/contracts/billing.contracts";
import { createAppError } from "@/domain/shared/result";
import { errorToJsonResponse } from "@/infrastructure/http/auth-http";

/**
 * `POST /api/webhooks/asaas` — Receptor assinado e estritamente idempotente de eventos Asaas.
 * - Valida `asaas-access-token` em tempo constante (`timingSafeEqual`) antes de gravar no banco;
 * - Endpoint servidor-a-servidor (não exige `Origin` de navegador).
 */
export async function POST(request: NextRequest) {
  const billingRes = createCatalogBillingContainer();
  if (!billingRes.ok) {
    return errorToJsonResponse(billingRes.error);
  }

  const providedToken = request.headers.get("asaas-access-token");

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
    );
  }

  const parsed = asaasWebhookPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const safeRawRecord: Record<string, unknown> =
    rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : { event: parsed.data.event, paymentId: parsed.data.payment.id };

  const result = await billingRes.data.catalogBillingService.handleAsaasWebhook({
    providedToken,
    payload: parsed.data,
    rawPayload: safeRawRecord,
  });

  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  return NextResponse.json(
    {
      received: true,
      ...result.data,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
