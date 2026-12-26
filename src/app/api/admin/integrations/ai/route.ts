import { NextResponse, type NextRequest } from "next/server";
import { createAiTutorContainer } from "@/application/ai-tutor/container";
import { createIdentityContainer } from "@/application/identity/container";
import {
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const aiContainer = createAiTutorContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!aiContainer.ok) return errorToJsonResponse(aiContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const result = await aiContainer.data.aiTutorService.getAdminIntegrationsOverview(actor);
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
