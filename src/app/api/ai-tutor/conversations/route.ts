import { NextResponse, type NextRequest } from "next/server";
import { createAiTutorContainer } from "@/infrastructure/bootstrap/ai-tutor.container";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

export const GET = withRouteHandler(async (request: NextRequest) => {
  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const aiContainer = createAiTutorContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!aiContainer.ok) return errorToJsonResponse(aiContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const localeParam = request.nextUrl.searchParams.get("locale");
  const locale = localeParam === "it" ? "it" : "pt";

  const result = await aiContainer.data.aiTutorService.getStudentTutorOverview(actor, locale);
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
