import { NextResponse, type NextRequest } from "next/server";
import { createCatalogBillingContainer } from "@/infrastructure/bootstrap/billing.container";
import { createCheckoutSessionSchema } from "@/application/contracts/billing.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  parseJsonBody,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * `POST /api/checkout/session` — Cria pedido e sessão de cobrança hospedada/Pix (SAQ-A).
 * Requer sessão autenticada, validação estrita de contrato e idempotência por UUID.
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrfCheck = enforceSameOriginMutation(request);
  if (!csrfCheck.ok) {
    return errorToJsonResponse(csrfCheck.error);
  }

  const identityRes = createIdentityContainer();
  if (!identityRes.ok) {
    return errorToJsonResponse(identityRes.error);
  }

  const { actor } = await resolveAuthenticatedActorFromCookies(identityRes.data);
  if (!actor) {
    return errorToJsonResponse({
      code: "UNAUTHORIZED",
      httpStatus: 401,
      messageKey: "auth.errors.unauthenticated",
    });
  }

  const billingRes = createCatalogBillingContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!billingRes.ok) {
    return errorToJsonResponse(billingRes.error);
  }

  const bodyRes = await parseJsonBody(request, createCheckoutSessionSchema);
  if (!bodyRes.ok) {
    return errorToJsonResponse(bodyRes.error);
  }

  const locale = actor.user.preferredLocale === "it" ? "it" : "pt";
  const sessionRes = await billingRes.data.catalogBillingService.createCheckoutSession(
    actor,
    bodyRes.data,
    locale,
  );
  if (!sessionRes.ok) {
    return errorToJsonResponse(sessionRes.error);
  }

  const { order, pricing } = sessionRes.data;
  return NextResponse.json(
    {
      order: {
        id: order.id,
        status: order.status,
        subtotalCents: order.subtotalCents,
        discountCents: order.discountCents,
        totalCents: order.totalCents,
        paymentMethod: order.paymentMethod,
        installments: order.installments,
        providerPaymentId: order.providerPaymentId,
        checkoutUrl: order.providerCheckoutUrl,
        pixCopyPaste: order.pixCopyPaste,
      },
      pricing,
      isLocalSandboxMode: billingRes.data.isLocalSandboxMode,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});
