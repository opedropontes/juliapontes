import { NextResponse, type NextRequest } from "next/server";
import { newsletterSubscribeSchema } from "@/application/contracts/newsletter.contracts";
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
 * Inscrição pública na newsletter (double opt-in — Estúdio IA v2, Fase 5, `#113`):
 * valida o e-mail (`newsletterSubscribeSchema`), consome o rate limit público
 * (`newsletterSubscribe`), grava/renova `PENDING` e dispara o e-mail de confirmação com
 * token HMAC. A resposta é neutra (`{ received: true }`) — não revela se o e-mail já estava
 * confirmado (anti-enumeração).
 *
 * @param request Corpo JSON `{ email, locale?, source? }`; exige mesma origem (`Sec-Fetch-Site`/`Origin`).
 * @returns `201 { received: true }` com `Cache-Control: no-store`, ou erro canônico
 *   (`400 VALIDATION_ERROR`, `403 FORBIDDEN`, `429 RATE_LIMITED` com `Retry-After`, `502`/`500`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/newsletter/subscribe { "email": "leitora@exemplo.com", "locale": "pt", "source": "footer" }
 */
export const POST = withRouteHandler(async (request: NextRequest): Promise<NextResponse> => {
  const originCheck = enforceSameOriginMutation(request);
  if (!originCheck.ok) {
    return errorToJsonResponse(originCheck.error);
  }

  const bodyResult = await parseJsonBody(request, newsletterSubscribeSchema);
  if (!bodyResult.ok) {
    return errorToJsonResponse(bodyResult.error);
  }

  const container = createNewsletterContainer();
  if (!container.ok) {
    return errorToJsonResponse(container.error);
  }

  const rateLimit = await enforcePublicRateLimit(container.data.rateLimiter, {
    rule: PUBLIC_RATE_LIMITS.newsletterSubscribe,
    subject: { clientIp: extractRequestContext(request).clientIp },
  });
  if (!rateLimit.ok) {
    return errorToJsonResponse(rateLimit.error);
  }

  const result = await container.data.newsletterService.subscribe(bodyResult.data);
  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  return NextResponse.json(
    { received: true },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});
