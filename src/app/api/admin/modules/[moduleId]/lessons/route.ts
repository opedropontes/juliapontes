import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { linkModuleLessonSchema } from "@/application/contracts/teaching.contracts";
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
const lessonIdQuerySchema = z.string().uuid();

type ModuleLessonsRouteContext = { readonly params: Promise<{ moduleId: string }> };

/**
 * Lista as aulas vinculadas ao Módulo (ordem de `module_lessons.position`).
 *
 * @param context Params com `moduleId` (UUID).
 * @returns JSON `{ lessons }` (`ModuleLessonLink[]`) ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/modules/01950900-0000-7000-8000-000000000201/lessons
 */
export const GET = withRouteHandler(
  async (_request: NextRequest, context: ModuleLessonsRouteContext) => {
    const { moduleId } = await context.params;
    if (!moduleIdParamSchema.safeParse(moduleId).success) {
      return errorToJsonResponse(
        createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
      );
    }

    const { actor } = await getServerSessionActor();
    const container = createTeachingContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const res = await container.data.modulesService.getById(actor, moduleId);
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json(
      { lessons: res.data.lessons },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
);

/**
 * Vincula uma aula da biblioteca ao Módulo (`module_lessons` + espelho `module_items`).
 *
 * @param request Corpo JSON validado por `linkModuleLessonSchema`.
 * @param context Params com `moduleId` (UUID).
 * @returns JSON `{ ok: true }` (`201`) ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/modules/01950900-0000-7000-8000-000000000201/lessons { "lessonId": "0195…", "position": 1 }
 */
export const POST = withRouteHandler(
  async (request: NextRequest, context: ModuleLessonsRouteContext) => {
    const csrf = enforceSameOriginMutation(request);
    if (!csrf.ok) return errorToJsonResponse(csrf.error);

    const { moduleId } = await context.params;
    if (!moduleIdParamSchema.safeParse(moduleId).success) {
      return errorToJsonResponse(
        createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
      );
    }

    const parsed = await parseJsonBody(request, linkModuleLessonSchema);
    if (!parsed.ok) return errorToJsonResponse(parsed.error);

    const { actor } = await getServerSessionActor();
    const container = createTeachingContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const res = await container.data.modulesService.linkLesson(
      actor,
      moduleId,
      parsed.data.lessonId,
      parsed.data.position,
    );
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json(
      { ok: true },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  },
);

/**
 * Desvincula uma aula do Módulo (`?lessonId=<uuid>`).
 *
 * @param request Query string `lessonId` (UUID) — mesma origem exigida.
 * @param context Params com `moduleId` (UUID).
 * @returns JSON `{ ok: true }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/modules/01950900-0000-7000-8000-000000000201/lessons?lessonId=0195…
 */
export const DELETE = withRouteHandler(
  async (request: NextRequest, context: ModuleLessonsRouteContext) => {
    const csrf = enforceSameOriginMutation(request);
    if (!csrf.ok) return errorToJsonResponse(csrf.error);

    const { moduleId } = await context.params;
    if (!moduleIdParamSchema.safeParse(moduleId).success) {
      return errorToJsonResponse(
        createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
      );
    }

    const lessonId = lessonIdQuerySchema.safeParse(request.nextUrl.searchParams.get("lessonId") ?? "");
    if (!lessonId.success) {
      return errorToJsonResponse(
        createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
      );
    }

    const { actor } = await getServerSessionActor();
    const container = createTeachingContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const res = await container.data.modulesService.unlinkLesson(actor, moduleId, lessonId.data);
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  },
);
