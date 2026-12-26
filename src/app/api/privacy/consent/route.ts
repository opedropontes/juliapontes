import { NextResponse, type NextRequest } from "next/server";
import { createContentContainer } from "@/application/content/container";
import { cookieConsentInputSchema } from "@/application/contracts/content.contracts";
import { createIdentityContainer } from "@/application/identity/container";
import {
  COOKIE_CONSENT_MAX_AGE_SECONDS,
  COOKIE_CONSENT_NAME,
} from "@/domain/content/consent";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  parseJsonBody,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const originCheck = enforceSameOriginMutation(request);
  if (!originCheck.ok) {
    return errorToJsonResponse(originCheck.error);
  }

  const contentContainer = createContentContainer();
  if (!contentContainer.ok) {
    return errorToJsonResponse(contentContainer.error);
  }

  const bodyResult = await parseJsonBody(request, cookieConsentInputSchema);
  if (!bodyResult.ok) {
    return errorToJsonResponse(bodyResult.error);
  }

  const identityContainer = createIdentityContainer();
  const actor = identityContainer.ok
    ? (await resolveAuthenticatedActorFromCookies(identityContainer.data)).actor
    : null;

  const result = await contentContainer.data.contentService.recordCookieConsent(
    bodyResult.data,
    actor,
    extractRequestContext(request),
  );
  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  const response = NextResponse.json(
    { consent: result.data },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );

  // Cookie técnico necessário para persistir a escolha por 6 meses (ANPD / Garante).
  // Next.js cookies.set realiza a codificação RFC 6265 uma única vez automaticamente.
  response.cookies.set(COOKIE_CONSENT_NAME, JSON.stringify(result.data), {
    httpOnly: false,
    secure: contentContainer.data.isProductionHttps,
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_CONSENT_MAX_AGE_SECONDS,
  });

  return response;
}
