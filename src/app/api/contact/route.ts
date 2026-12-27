import { NextResponse, type NextRequest } from "next/server";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { contactFormSchema } from "@/application/contracts/content.contracts";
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

  const contentContainer = createContentContainer();
  if (!contentContainer.ok) {
    return errorToJsonResponse(contentContainer.error);
  }

  const bodyResult = await parseJsonBody(request, contactFormSchema);
  if (!bodyResult.ok) {
    return errorToJsonResponse(bodyResult.error);
  }

  const result = await contentContainer.data.contentService.submitContactMessage(
    bodyResult.data,
    extractRequestContext(request),
  );
  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  return NextResponse.json(result.data, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
});
