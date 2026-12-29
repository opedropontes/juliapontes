import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { formationActionSchema } from "@/application/contracts/teaching.contracts";
import { createAppError } from "@/domain/shared/result";
import { createTeachingContainer } from "@/infrastructure/bootstrap/teaching.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const formationIdParamSchema = z.string().uuid();

type FormationRouteContext = { readonly params: Promise<{ formationId: string }> };

/**
 * Detalhe de uma Formação (traduções PT/IT e cursos ordenados).
 *
 * @param context Params com `formationId` (UUID).
 * @returns JSON `{ formation }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/formations/01950900-0000-7000-8000-000000000201
 */
export const GET = withRouteHandler(async (_request: NextRequest, context: FormationRouteContext) => {
  const { formationId } = await context.params;
  if (!formationIdParamSchema.safeParse(formationId).success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.formationsService.getById(actor, formationId);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ formation: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Ações de uma Formação: `publish` (≥ 2 cursos → senão `422 FORMATION_MIN_COURSES`),
 * `add_course`, `remove_course` e `reorder_courses`.
 *
 * @param request Corpo JSON validado por `formationActionSchema`.
 * @param context Params com `formationId` (UUID).
 * @returns JSON `{ formation }` ou erro canônico (`400`, `403`, `404`, `422`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PATCH /api/admin/formations/01950900-0000-7000-8000-000000000201 { "action": "publish" }
 */
export const PATCH = withRouteHandler(
  async (request: NextRequest, context: FormationRouteContext) => {
    const csrf = enforceSameOriginMutation(request);
    if (!csrf.ok) return errorToJsonResponse(csrf.error);

    const { formationId } = await context.params;
    if (!formationIdParamSchema.safeParse(formationId).success) {
      return errorToJsonResponse(
        createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
      );
    }

    const parsed = await parseJsonBody(request, formationActionSchema);
    if (!parsed.ok) return errorToJsonResponse(parsed.error);

    const { actor } = await getServerSessionActor();
    const container = createTeachingContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const service = container.data.formationsService;
    const action = parsed.data;
    const res =
      action.action === "publish"
        ? await service.publish(actor, formationId)
        : action.action === "add_course"
          ? await service.addCourse(actor, formationId, action.courseId, action.position)
          : action.action === "remove_course"
            ? await service.removeCourse(actor, formationId, action.courseId)
            : await service.reorderCourses(actor, formationId, action.courseIds);
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json(
      { formation: res.data },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
);

/**
 * Exclui (soft delete) uma Formação.
 *
 * @param request Requisição (mesma origem exigida).
 * @param context Params com `formationId` (UUID).
 * @returns JSON `{ ok: true }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/formations/01950900-0000-7000-8000-000000000201
 */
export const DELETE = withRouteHandler(
  async (request: NextRequest, context: FormationRouteContext) => {
    const csrf = enforceSameOriginMutation(request);
    if (!csrf.ok) return errorToJsonResponse(csrf.error);

    const { formationId } = await context.params;
    if (!formationIdParamSchema.safeParse(formationId).success) {
      return errorToJsonResponse(
        createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
      );
    }

    const { actor } = await getServerSessionActor();
    const container = createTeachingContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const res = await container.data.formationsService.remove(actor, formationId);
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  },
);
