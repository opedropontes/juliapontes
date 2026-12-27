import { NextResponse, type NextRequest } from "next/server";
import { verifyTotpSchema } from "@/application/contracts/identity.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  attachSessionCookie,
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  parseJsonBody,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

export const POST = withRouteHandler(async (request: NextRequest): Promise<NextResponse> => {
  const originCheck = enforceSameOriginMutation(request);
  if (!originCheck.ok) {
    return errorToJsonResponse(originCheck.error);
  }

  const containerResult = createIdentityContainer();
  if (!containerResult.ok) {
    return errorToJsonResponse(containerResult.error);
  }

  const bodyResult = await parseJsonBody(request, verifyTotpSchema);
  if (!bodyResult.ok) {
    return errorToJsonResponse(bodyResult.error);
  }

  const container = containerResult.data;
  const { actor } = await resolveAuthenticatedActorFromCookies(container);
  const result = await container.identityService.verifyTotp(
    actor,
    bodyResult.data.code,
    extractRequestContext(request),
  );
  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  const response = NextResponse.json(
    {
      user: result.data.user,
      twoFactorVerified: true,
      usedBackupCode: result.data.usedBackupCode,
    },
    { status: 200, headers: { "Cache-Control": "private, no-store" } },
  );
  attachSessionCookie(
    response,
    result.data.rawSessionToken,
    result.data.sessionExpiresAt,
    container.isProductionHttps,
  );
  return response;
});
