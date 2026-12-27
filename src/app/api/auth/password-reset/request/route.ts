import { NextResponse, type NextRequest } from "next/server";
import { requestPasswordResetSchema } from "@/application/contracts/identity.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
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

  const bodyResult = await parseJsonBody(request, requestPasswordResetSchema);
  if (!bodyResult.ok) {
    return errorToJsonResponse(bodyResult.error);
  }

  const result = await containerResult.data.identityService.requestPasswordReset(
    bodyResult.data,
    extractRequestContext(request),
  );
  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
