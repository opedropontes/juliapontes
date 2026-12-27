import { NextResponse, type NextRequest } from "next/server";
import { lgpdDeleteAccountSchema } from "@/application/contracts/identity.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  clearSessionCookie,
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

  const bodyResult = await parseJsonBody(request, lgpdDeleteAccountSchema);
  if (!bodyResult.ok) {
    return errorToJsonResponse(bodyResult.error);
  }

  const container = containerResult.data;
  const { actor } = await resolveAuthenticatedActorFromCookies(container);
  const result = await container.identityService.anonymizeAccount(
    actor,
    bodyResult.data,
    extractRequestContext(request),
  );
  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  const response = NextResponse.json(result.data, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "Clear-Site-Data": '"cookies", "storage", "cache"',
    },
  });
  clearSessionCookie(response, container.isProductionHttps);
  return response;
});
