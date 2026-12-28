import { NextResponse, type NextRequest } from "next/server";
import { adminPagedListQuerySchema, upsertLibraryLessonContractSchema } from "@/application/contracts/admin.contracts";
import { createAppError } from "@/domain/shared/result";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Lista a biblioteca de aulas reutilizáveis entre cursos (`/admin/cursos` → aba Aulas).
 *
 * @param request Query string: `q` (título/resumo PT/IT), `page` (≥ 1) e `pageSize` (1..100,
 *   padrão 10). Schema `adminPagedListQuerySchema`.
 * @returns JSON `{ items, total, page, pageSize }` (`AdminPagedResult<AdminLibraryLessonRecord>`)
 *   ou erro canônico (`400 VALIDATION_ERROR`, `403 FORBIDDEN`/`TWO_FACTOR_REQUIRED`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/lessons?q=vogais&page=1&pageSize=20
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const sp = request.nextUrl.searchParams;
  const parsed = adminPagedListQuerySchema.safeParse({
    q: sp.get("q") ?? undefined,
    page: sp.get("page") ?? undefined,
    pageSize: sp.get("pageSize") ?? undefined,
  });
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.listLibraryLessons(actor, {
    q: parsed.data.q,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Cria uma aula na biblioteca (sem vínculo a módulo). Anexar a cursos é feito depois por
 * `POST /api/admin/courses/[courseId]/items` (`action: "attach"`, `itemType: "LESSON"`).
 *
 * @param request Corpo JSON `upsertLibraryLessonContractSchema` (títulos/resumos/notas PT+IT,
 *   vídeo, duração, preview grátis, `indexInTutor`).
 * @returns JSON `{ ok: true, id }` (`201`) ou erro canônico (`400 VALIDATION_ERROR`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/lessons  { "titlePt": "Aula 1", "titleIt": "Lezione 1", ... }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, upsertLibraryLessonContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.upsertLesson(
    actor,
    { ...parsed.data, moduleId: null, position: 1 },
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { ok: true, id: res.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});
