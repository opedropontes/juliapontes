import { NextResponse, type NextRequest } from "next/server";
import { createAssessmentsContainer } from "@/application/assessments/container";
import { upsertQuestionSchema } from "@/domain/assessments/contracts";
import type { BankQuestionType } from "@/domain/assessments/types";
import type { CefrLevel, QuestionDifficulty } from "@/domain/taxonomy/types";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";

export async function GET(request: NextRequest) {
  const { actor } = await getServerSessionActor();
  const container = createAssessmentsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const sp = request.nextUrl.searchParams;
  const res = await container.data.assessmentsService.listQuestions(actor, {
    disciplineId: sp.get("disciplineId") || undefined,
    cefrLevel: (sp.get("cefrLevel") || undefined) as CefrLevel | undefined,
    difficulty: (sp.get("difficulty") || undefined) as QuestionDifficulty | undefined,
    questionType: (sp.get("questionType") || undefined) as BankQuestionType | undefined,
    includeDeleted: sp.get("includeDeleted") === "1",
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ questions: res.data }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, upsertQuestionSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAssessmentsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.assessmentsService.upsertQuestion(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { question: res.data },
    { status: parsed.data.id ? 200 : 201, headers: { "Cache-Control": "no-store" } },
  );
}
