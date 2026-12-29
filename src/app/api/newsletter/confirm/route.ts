import { NextResponse, type NextRequest } from "next/server";
import { parseNewsletterConfirmQueryFromSearchParams } from "@/application/contracts/newsletter.contracts";
import {
  enforcePublicRateLimit,
  PUBLIC_RATE_LIMITS,
} from "@/application/security/public-rate-limits";
import { createAppError } from "@/domain/shared/result";
import { createNewsletterContainer } from "@/infrastructure/bootstrap/newsletter.container";
import {
  errorToJsonResponse,
  extractRequestContext,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

/**
 * Confirmação do double opt-in da newsletter (`GET /api/newsletter/confirm?token=…`):
 * valida assinatura/expiração/finalidade do token HMAC, consome o rate limit público
 * (`newsletterConfirm`) e transiciona `PENDING → CONFIRMED`, devolvendo também o token de
 * descadastro (link exibido na página de confirmação).
 *
 * @param request Query string `token` (obrigatório, ≤ 4096 caracteres).
 * @returns `200 { status: "CONFIRMED", unsubscribeToken }` com `Cache-Control: no-store`,
 *   ou erro canônico (`400 VALIDATION_ERROR` com `newsletter.errors.invalidToken`/
 *   `newsletter.errors.unsubscribed`, `429 RATE_LIMITED` com `Retry-After`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/newsletter/confirm?token=eyJlIjoi…
 */
export const GET = withRouteHandler(async (request: NextRequest): Promise<NextResponse> => {
  const parsed = parseNewsletterConfirmQueryFromSearchParams(request.nextUrl.searchParams);
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const container = createNewsletterContainer();
  if (!container.ok) {
    return errorToJsonResponse(container.error);
  }

  const rateLimit = await enforcePublicRateLimit(container.data.rateLimiter, {
    rule: PUBLIC_RATE_LIMITS.newsletterConfirm,
    subject: { clientIp: extractRequestContext(request).clientIp },
  });
  if (!rateLimit.ok) {
    return errorToJsonResponse(rateLimit.error);
  }

  const result = await container.data.newsletterService.confirm(parsed.data.token);
  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  return NextResponse.json(result.data, { headers: { "Cache-Control": "no-store" } });
});
