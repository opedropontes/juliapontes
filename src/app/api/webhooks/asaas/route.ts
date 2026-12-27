import { NextResponse, type NextRequest } from "next/server";
import { createCatalogBillingContainer } from "@/infrastructure/bootstrap/billing.container";
import { asaasWebhookPayloadSchema } from "@/application/contracts/billing.contracts";
import { createAppError } from "@/domain/shared/result";
import { errorToJsonResponse } from "@/infrastructure/http/auth-http";
import {
  MAX_JSON_BODY_BYTES,
  checkContentLength,
  readJsonWithLimit,
} from "@/infrastructure/http/body-limit";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * `POST /api/webhooks/asaas` — Receptor assinado e estritamente idempotente de eventos Asaas.
 * - Rejeita `Content-Length`/corpo acima de 1 MB com `413 PAYLOAD_TOO_LARGE` antes do parse;
 * - Valida `asaas-access-token` em tempo constante (`timingSafeEqual`) antes de gravar no banco;
 * - Endpoint servidor-a-servidor (não exige `Origin` de navegador).
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const lengthCheck = checkContentLength(request, MAX_JSON_BODY_BYTES);
  if (!lengthCheck.ok) {
    return errorToJsonResponse(lengthCheck.error);
  }

  const billingRes = createCatalogBillingContainer();
  if (!billingRes.ok) {
    return errorToJsonResponse(billingRes.error);
  }

  const providedToken = request.headers.get("asaas-access-token");

  const rawBodyRes = await readJsonWithLimit(request, MAX_JSON_BODY_BYTES);
  if (!rawBodyRes.ok) {
    return errorToJsonResponse(rawBodyRes.error);
  }
  const rawBody = rawBodyRes.data;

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
});
