import { NextResponse, type NextRequest } from "next/server";
import { createAssessmentsContainer } from "@/infrastructure/bootstrap/assessments.container";
import {
  enforcePublicRateLimit,
  PUBLIC_RATE_LIMITS,
} from "@/application/security/public-rate-limits";
import { startAssessmentSchema } from "@/domain/assessments/contracts";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const POST = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ assessmentId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { assessmentId } = await context.params;
  const { actor } = await getServerSessionActor();

  const container = createAssessmentsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const rateLimit = await enforcePublicRateLimit(container.data.rateLimiter, {
    rule: PUBLIC_RATE_LIMITS.assessmentStart,
    subject: { userId: actor?.user.id, clientIp: extractRequestContext(request).clientIp },
  });
  if (!rateLimit.ok) return errorToJsonResponse(rateLimit.error);

  const parsed = await parseJsonBody(request, startAssessmentSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const res = await container.data.assessmentsService.startAssessment(assessmentId, actor, {
    courseId: parsed.data.courseId ?? null,
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
