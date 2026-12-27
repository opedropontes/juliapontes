import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAiTutorContainer } from "@/infrastructure/bootstrap/ai-tutor.container";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { createAppError } from "@/domain/shared/result";
import {
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export const GET = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ conversationId: string }> },
) => {
  const { conversationId } = await context.params;
  if (!uuidSchema.safeParse(conversationId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
    );
  }

  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const aiContainer = createAiTutorContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!aiContainer.ok) return errorToJsonResponse(aiContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const result = await aiContainer.data.aiTutorService.getStudentConversationMessages(
    actor,
    conversationId,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(
    { messages: result.data },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
});
