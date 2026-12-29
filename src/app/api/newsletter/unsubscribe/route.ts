import { NextResponse, type NextRequest } from "next/server";
import { newsletterTokenSchema } from "@/application/contracts/newsletter.contracts";
import {
  enforcePublicRateLimit,
  PUBLIC_RATE_LIMITS,
} from "@/application/security/public-rate-limits";
import { createNewsletterContainer } from "@/infrastructure/bootstrap/newsletter.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

/**
 * Descadastro público da newsletter (`POST /api/newsletter/unsubscribe` com `{ token }`):
 * valida o token assinado de descadastro (finalidade `unsubscribe`), consome o rate limit
 * público (`newsletterUnsubscribe`) e transiciona para `UNSUBSCRIBED` (idempotente).
 *
 * @param request Corpo JSON `{ token }`; exige mesma origem (`Sec-Fetch-Site`/`Origin`).
 * @returns `200 { status: "UNSUBSCRIBED" }` com `Cache-Control: no-store`, ou erro canônico
 *   (`400 VALIDATION_ERROR` — `newsletter.errors.invalidToken`/`auth.errors.validationFailed`,
 *   `403 FORBIDDEN`, `429 RATE_LIMITED`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/newsletter/unsubscribe { "token": "eyJlIjoi…" }
 */
export const POST = withRouteHandler(async (request: NextRequest): Promise<NextResponse> => {
  const originCheck = enforceSameOriginMutation(request);
  if (!originCheck.ok) {
    return errorToJsonResponse(originCheck.error);
  }

  const bodyResult = await parseJsonBody(request, newsletterTokenSchema);
  if (!bodyResult.ok) {
    return errorToJsonResponse(bodyResult.error);
  }

  const container = createNewsletterContainer();
  if (!container.ok) {
    return errorToJsonResponse(container.error);
  }

  const rateLimit = await enforcePublicRateLimit(container.data.rateLimiter, {
    rule: PUBLIC_RATE_LIMITS.newsletterUnsubscribe,
    subject: { clientIp: extractRequestContext(request).clientIp },
  });
  if (!rateLimit.ok) {
    return errorToJsonResponse(rateLimit.error);
  }

  const result = await container.data.newsletterService.unsubscribe(bodyResult.data.token);
  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  return NextResponse.json(result.data, { headers: { "Cache-Control": "no-store" } });
});
