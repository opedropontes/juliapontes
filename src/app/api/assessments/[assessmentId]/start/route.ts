import { NextResponse, type NextRequest } from "next/server";
import { createAssessmentsContainer } from "@/application/assessments/container";
import { startAssessmentSchema } from "@/domain/assessments/contracts";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";

export async function POST(
  request: NextRequest,
  context: { readonly params: Promise<{ assessmentId: string }> },
) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { assessmentId } = await context.params;
  const parsed = await parseJsonBody(request, startAssessmentSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAssessmentsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.assessmentsService.startAssessment(assessmentId, actor, {
    courseId: parsed.data.courseId ?? null,
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}
