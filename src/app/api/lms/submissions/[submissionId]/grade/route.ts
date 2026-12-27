import { NextResponse, type NextRequest } from "next/server";
import { gradeAssignmentSubmissionSchema } from "@/application/contracts/lms.contracts";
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

/**
 * `POST /api/lms/submissions/[submissionId]/grade` — Exclusivo `ADMIN` com 2FA verificado.
 */
export const POST = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ submissionId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { submissionId } = await context.params;
  if (!UUID_RE.test(submissionId)) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const idRes = createIdentityContainer();
  if (!idRes.ok) return errorToJsonResponse(idRes.error);
  const { actor } = await resolveAuthenticatedActorFromCookies(idRes.data);

  const lmsRes = createLmsContainer();
  if (!lmsRes.ok) return errorToJsonResponse(lmsRes.error);

  const bodyRes = await parseJsonBody(request, gradeAssignmentSubmissionSchema);
  if (!bodyRes.ok) return errorToJsonResponse(bodyRes.error);

  const result = await lmsRes.data.lmsService.gradeAssignmentSubmission(
    actor,
    submissionId,
    bodyRes.data,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(
    { submission: result.data },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
});
