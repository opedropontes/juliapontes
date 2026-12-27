import { NextResponse, type NextRequest } from "next/server";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { createLmsContainer } from "@/infrastructure/bootstrap/lms.container";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const POST = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { courseId } = await context.params;
  if (!UUID_RE.test(courseId)) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const idRes = createIdentityContainer();
  if (!idRes.ok) return errorToJsonResponse(idRes.error);
  const { actor } = await resolveAuthenticatedActorFromCookies(idRes.data);

  const lmsRes = createLmsContainer(process.env, { requestOrigin: request.nextUrl.origin });
  if (!lmsRes.ok) return errorToJsonResponse(lmsRes.error);

  const locale = actor?.user.preferredLocale === "it" ? "it" : "pt";
  const result = await lmsRes.data.lmsService.issueOrGetCertificate(actor, courseId, locale);
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(
    { certificate: result.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});
