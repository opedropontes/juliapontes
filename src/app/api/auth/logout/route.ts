import { NextResponse, type NextRequest } from "next/server";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  clearSessionCookie,
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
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

  const container = containerResult.data;
  const { rawToken } = await resolveAuthenticatedActorFromCookies(container);
  await container.identityService.logout(rawToken, extractRequestContext(request));

  const response = NextResponse.json(
    { loggedOut: true },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "Clear-Site-Data": '"cache"',
      },
    },
  );
  clearSessionCookie(response, container.isProductionHttps);
  return response;
});
