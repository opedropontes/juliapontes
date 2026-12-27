import { NextResponse, type NextRequest } from "next/server";
import { createAssessmentsContainer } from "@/infrastructure/bootstrap/assessments.container";
import { gradeEssayAnswerSchema } from "@/domain/assessments/contracts";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const POST = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ answerId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { answerId } = await context.params;
  const parsed = await parseJsonBody(request, gradeEssayAnswerSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAssessmentsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.assessmentsService.gradeEssayAnswer(
    actor,
    answerId,
    parsed.data,
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
