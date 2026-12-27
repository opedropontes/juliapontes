import { NextResponse, type NextRequest } from "next/server";
import { createLmsContainer } from "@/infrastructure/bootstrap/lms.container";
import {
  enforcePublicRateLimit,
  PUBLIC_RATE_LIMITS,
} from "@/application/security/public-rate-limits";
import {
  errorToJsonResponse,
  extractRequestContext,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * `GET /api/certificates/verify/[verificationCode]` — Verificação pública de autenticidade.
 * Retorna apenas nome do aluno, curso, carga horária, data de emissão e emissor (zero PII extra).
 */
export const GET = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ verificationCode: string }> },
) => {
  const { verificationCode } = await context.params;
  const lmsRes = createLmsContainer();
  if (!lmsRes.ok) return errorToJsonResponse(lmsRes.error);

  const rateLimit = await enforcePublicRateLimit(lmsRes.data.rateLimiter, {
    rule: PUBLIC_RATE_LIMITS.certificateVerify,
    subject: { clientIp: extractRequestContext(request).clientIp },
  });
  if (!rateLimit.ok) return errorToJsonResponse(rateLimit.error);

  const result = await lmsRes.data.lmsService.verifyPublicCertificate(verificationCode);
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "public, max-age=300" },
  });
});
