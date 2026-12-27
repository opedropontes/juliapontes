import { NextResponse, type NextRequest } from "next/server";
import { createAiTutorContainer } from "@/infrastructure/bootstrap/ai-tutor.container";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrfCheck = enforceSameOriginMutation(request);
  if (!csrfCheck.ok) return errorToJsonResponse(csrfCheck.error);

  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const aiContainer = createAiTutorContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!aiContainer.ok) return errorToJsonResponse(aiContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const reqCtx = extractRequestContext(request);

  const result = await aiContainer.data.aiTutorService.reindexKnowledgeBaseForAdmin(actor, reqCtx);
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
