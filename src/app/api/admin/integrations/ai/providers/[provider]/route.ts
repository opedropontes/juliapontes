import { NextResponse, type NextRequest } from "next/server";
import { createAiTutorContainer } from "@/infrastructure/bootstrap/ai-tutor.container";
import { upsertAiProviderCredentialSchema } from "@/application/contracts/ai-tutor.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { AI_PROVIDER_IDS, type AiProviderId } from "@/domain/ai-tutor/types";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  parseJsonBody,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

function parseProviderParam(raw: string): AiProviderId | null {
  const upper = raw.trim().toUpperCase();
  return (AI_PROVIDER_IDS as readonly string[]).includes(upper) ? (upper as AiProviderId) : null;
}

export const PUT = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ provider: string }> },
) => {
  const csrfCheck = enforceSameOriginMutation(request);
  if (!csrfCheck.ok) return errorToJsonResponse(csrfCheck.error);

  const { provider: rawProvider } = await context.params;
  const provider = parseProviderParam(rawProvider);
  if (!provider) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "integrations.errors.invalidProvider"),
    );
  }

  const bodyRes = await parseJsonBody(request, upsertAiProviderCredentialSchema);
  if (!bodyRes.ok) return errorToJsonResponse(bodyRes.error);

  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const aiContainer = createAiTutorContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!aiContainer.ok) return errorToJsonResponse(aiContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const reqCtx = extractRequestContext(request);

  const result = await aiContainer.data.aiTutorService.upsertProviderCredential(
    actor,
    provider,
    bodyRes.data,
    reqCtx,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});

export const DELETE = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ provider: string }> },
) => {
  const csrfCheck = enforceSameOriginMutation(request);
  if (!csrfCheck.ok) return errorToJsonResponse(csrfCheck.error);

  const { provider: rawProvider } = await context.params;
  const provider = parseProviderParam(rawProvider);
  if (!provider) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "integrations.errors.invalidProvider"),
    );
  }

  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const aiContainer = createAiTutorContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!aiContainer.ok) return errorToJsonResponse(aiContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const reqCtx = extractRequestContext(request);

  const result = await aiContainer.data.aiTutorService.removeProviderCredential(
    actor,
    provider,
    reqCtx,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
