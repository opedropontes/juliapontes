import { NextResponse, type NextRequest } from "next/server";
import { createAssessmentsContainer } from "@/infrastructure/bootstrap/assessments.container";
import { upsertQuestionSchema } from "@/domain/assessments/contracts";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const PUT = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ questionId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { questionId } = await context.params;
  const parsed = await parseJsonBody(request, upsertQuestionSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAssessmentsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.assessmentsService.upsertQuestion(actor, {
    ...parsed.data,
    id: questionId,
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ question: res.data }, { headers: { "Cache-Control": "no-store" } });
});

export const DELETE = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ questionId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { questionId } = await context.params;
  const { actor } = await getServerSessionActor();
  const container = createAssessmentsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.assessmentsService.deleteQuestion(actor, questionId);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
