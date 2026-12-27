import { NextResponse, type NextRequest } from "next/server";
import { registerUserSchema } from "@/application/contracts/identity.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  attachSessionCookie,
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

export const POST = withRouteHandler(async (request: NextRequest): Promise<NextResponse> => {
  const originCheck = enforceSameOriginMutation(request);
  if (!originCheck.ok) {
    return errorToJsonResponse(originCheck.error);
  }

  const containerResult = createIdentityContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!containerResult.ok) {
    return errorToJsonResponse(containerResult.error);
  }

  const bodyResult = await parseJsonBody(request, registerUserSchema);
  if (!bodyResult.ok) {
    return errorToJsonResponse(bodyResult.error);
  }

  const { identityService, isProductionHttps } = containerResult.data;
  const result = await identityService.register(bodyResult.data, extractRequestContext(request));
  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  const response = NextResponse.json(
    {
      user: result.data.user,
      requiresTwoFactor: result.data.requiresTwoFactor,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
  attachSessionCookie(
    response,
    result.data.rawSessionToken,
    result.data.sessionExpiresAt,
    isProductionHttps,
  );
  return response;
});
