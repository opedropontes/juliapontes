import { NextResponse, type NextRequest } from "next/server";
import { submitQuizAttemptSchema } from "@/application/contracts/lms.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { createLmsContainer } from "@/infrastructure/bootstrap/lms.container";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  parseJsonBody,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const POST = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ quizId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { quizId } = await context.params;
  if (!UUID_RE.test(quizId)) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const idRes = createIdentityContainer();
  if (!idRes.ok) return errorToJsonResponse(idRes.error);
  const { actor } = await resolveAuthenticatedActorFromCookies(idRes.data);

  const lmsRes = createLmsContainer();
  if (!lmsRes.ok) return errorToJsonResponse(lmsRes.error);

  const bodyRes = await parseJsonBody(request, submitQuizAttemptSchema);
  if (!bodyRes.ok) return errorToJsonResponse(bodyRes.error);

  const localeHeader = request.headers.get("accept-language") ?? "";
  const locale = localeHeader.toLowerCase().startsWith("it") ? "it" : "pt";

  const result = await lmsRes.data.lmsService.submitQuizAttempt(
    actor,
    quizId,
    bodyRes.data,
    locale,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(
    { result: result.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});
