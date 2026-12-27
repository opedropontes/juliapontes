import { NextResponse, type NextRequest } from "next/server";
import { createCatalogBillingContainer } from "@/infrastructure/bootstrap/billing.container";
import { checkoutPreviewSchema } from "@/application/contracts/billing.contracts";
import {
  enforcePublicRateLimit,
  PUBLIC_RATE_LIMITS,
} from "@/application/security/public-rate-limits";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * `POST /api/checkout/preview` — Calcula valores finais e valida cupom/vagas no servidor.
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrfCheck = enforceSameOriginMutation(request);
  if (!csrfCheck.ok) {
    return errorToJsonResponse(csrfCheck.error);
  }

  const containerRes = createCatalogBillingContainer();
  if (!containerRes.ok) {
    return errorToJsonResponse(containerRes.error);
  }

  const { actor } = await getServerSessionActor();
  const rateLimit = await enforcePublicRateLimit(containerRes.data.rateLimiter, {
    rule: PUBLIC_RATE_LIMITS.checkoutPreview,
    subject: { userId: actor?.user.id, clientIp: extractRequestContext(request).clientIp },
  });
  if (!rateLimit.ok) {
    return errorToJsonResponse(rateLimit.error);
  }

  const bodyRes = await parseJsonBody(request, checkoutPreviewSchema);
  if (!bodyRes.ok) {
    return errorToJsonResponse(bodyRes.error);
  }

  const localeHeader = request.headers.get("accept-language") ?? "";
  const locale = localeHeader.toLowerCase().startsWith("it") ? "it" : "pt";

  const previewRes = await containerRes.data.catalogBillingService.previewCheckout(
    bodyRes.data,
    locale,
  );
  if (!previewRes.ok) {
    return errorToJsonResponse(previewRes.error);
  }

  const { product, cohort, pricing } = previewRes.data;
  return NextResponse.json(
    {
      preview: {
        product: {
          id: product.id,
          slug: product.slug,
          title: product.title,
          productType: product.productType,
          billingInterval: product.billingInterval,
          maxInstallments: pricing.maxInstallments,
          acceptedPaymentMethods: pricing.acceptedPaymentMethods,
          pixDiscountPct: pricing.pixDiscountPct,
        },
        cohort: cohort
          ? {
              id: cohort.id,
              name: cohort.name,
              remainingSeats: cohort.remainingSeats,
              maxSeats: cohort.maxSeats,
            }
          : null,
        pricing,
      },
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
});
