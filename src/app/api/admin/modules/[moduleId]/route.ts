import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { moduleActionSchema } from "@/application/contracts/teaching.contracts";
import { createAppError } from "@/domain/shared/result";
import { createTeachingContainer } from "@/infrastructure/bootstrap/teaching.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const moduleIdParamSchema = z.string().uuid();

type ModuleRouteContext = { readonly params: Promise<{ moduleId: string }> };

/**
 * Detalhe de um Módulo (aulas vinculadas em `module_lessons` e cursos em `course_modules`).
 *
 * @param context Params com `moduleId` (UUID).
 * @returns JSON `{ module }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/modules/01950900-0000-7000-8000-000000000201
 */
export const GET = withRouteHandler(async (_request: NextRequest, context: ModuleRouteContext) => {
  const { moduleId } = await context.params;
  if (!moduleIdParamSchema.safeParse(moduleId).success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.modulesService.getById(actor, moduleId);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ module: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Ações de vínculo do Módulo com cursos: `link_course` (reutiliza o módulo no curso) e
 * `unlink_course`. Aulas são vinculadas por `POST /api/admin/modules/[moduleId]/lessons`.
 *
 * @param request Corpo JSON validado por `moduleActionSchema`.
 * @param context Params com `moduleId` (UUID).
 * @returns JSON `{ ok: true }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PATCH /api/admin/modules/01950900-0000-7000-8000-000000000201 { "action": "link_course", "courseId": "0195…" }
 */
export const PATCH = withRouteHandler(async (request: NextRequest, context: ModuleRouteContext) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { moduleId } = await context.params;
  if (!moduleIdParamSchema.safeParse(moduleId).success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const parsed = await parseJsonBody(request, moduleActionSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const service = container.data.modulesService;
  const action = parsed.data;
  const res =
    action.action === "link_course"
      ? await service.linkToCourse(actor, moduleId, action.courseId, action.position)
      : await service.unlinkFromCourse(actor, moduleId, action.courseId);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Exclui (soft delete) um Módulo.
 *
 * @param request Requisição (mesma origem exigida).
 * @param context Params com `moduleId` (UUID).
 * @returns JSON `{ ok: true }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/modules/01950900-0000-7000-8000-000000000201
 */
export const DELETE = withRouteHandler(async (request: NextRequest, context: ModuleRouteContext) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { moduleId } = await context.params;
  if (!moduleIdParamSchema.safeParse(moduleId).success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.modulesService.remove(actor, moduleId);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
