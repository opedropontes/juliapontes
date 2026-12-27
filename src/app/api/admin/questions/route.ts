import { NextResponse, type NextRequest } from "next/server";
import { createAssessmentsContainer } from "@/infrastructure/bootstrap/assessments.container";
import {
  listQuestionsQuerySchema,
  upsertQuestionSchema,
} from "@/domain/assessments/contracts";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Lista o banco de questões do Estúdio Administrativo (filtros validados por Zod —
 * sem cast de string de query; valor inválido → `400 VALIDATION_ERROR`).
 *
 * @param request Query string: `disciplineId` (UUID), `cefrLevel` (`A1..C2`),
 *   `difficulty` (`EASY|MEDIUM|HARD`), `questionType` (`MULTIPLE_CHOICE|TRUE_FALSE|ESSAY|FILL_BLANK`),
 *   `includeDeleted` (`0|1`).
 * @returns JSON `{ questions }` (`Cache-Control: no-store`) ou erro canônico
 *   (`400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`).
 * @throws Nunca lança — exceções inesperadas viram `500 INTERNAL_ERROR` via `withRouteHandler`.
 * @example
 * GET /api/admin/questions?cefrLevel=B2&difficulty=HARD&questionType=ESSAY&includeDeleted=1
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const { actor } = await getServerSessionActor();

  const sp = request.nextUrl.searchParams;
  const parsed = listQuestionsQuerySchema.safeParse({
    disciplineId: sp.get("disciplineId") || undefined,
    cefrLevel: sp.get("cefrLevel") || undefined,
    difficulty: sp.get("difficulty") || undefined,
    questionType: sp.get("questionType") || undefined,
    includeDeleted: sp.get("includeDeleted") || undefined,
  });
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const container = createAssessmentsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.assessmentsService.listQuestions(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ questions: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Cria (`201`) ou atualiza (`200`, quando `id` é informado) uma questão do banco.
 *
 * @param request Corpo JSON validado por `upsertQuestionSchema` (`.strict()`).
 * @returns JSON `{ question }` ou erro canônico (`400 VALIDATION_ERROR`, `403 FORBIDDEN`).
 * @throws Nunca lança — exceções inesperadas viram `500 INTERNAL_ERROR` via `withRouteHandler`.
 * @example
 * POST /api/admin/questions { "questionType": "ESSAY", "promptPt": "Escreva sobre o seu dia." }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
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
});
