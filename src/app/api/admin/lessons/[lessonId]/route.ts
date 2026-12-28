import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { upsertLibraryLessonContractSchema } from "@/application/contracts/admin.contracts";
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

const lessonIdParamSchema = z.string().uuid();

/** Contrato do PATCH: mesmo conteúdo do POST da biblioteca, sem `id` (vem do path). */
const updateLibraryLessonContractSchema = upsertLibraryLessonContractSchema.omit({ id: true });

/**
 * Atualiza uma aula existente da biblioteca (títulos/resumos/notas PT+IT, vídeo, duração,
 * preview grátis, `indexInTutor`). Não altera vínculos com cursos.
 *
 * @param request Corpo JSON `upsertLibraryLessonContractSchema` sem `id`.
 * @param context Params com `lessonId` (UUID).
 * @returns JSON `{ ok: true, id }` ou erro canônico (`400` id/corpo inválido, `403`, `404 NOT_FOUND`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PATCH /api/admin/lessons/01950600-0000-7000-8000-000000000001  { "titlePt": "Aula 1", ... }
 */
export const PATCH = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ lessonId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { lessonId } = await context.params;
  if (!lessonIdParamSchema.safeParse(lessonId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
    );
  }

  const parsed = await parseJsonBody(request, updateLibraryLessonContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.updateLibraryLesson(
    actor,
    lessonId,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true, id: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Exclui uma aula da biblioteca (cascade em traduções/vínculos/comentários/anexos).
 * Bloqueia com `409 LESSON_IN_USE` quando existe progresso de aluno — desvincular dos módulos
 * em vez de excluir (`ADR-0013`).
 *
 * @param context Params com `lessonId` (UUID).
 * @returns JSON `{ ok: true }` ou erro canônico (`400`, `403`, `404 NOT_FOUND`, `409 LESSON_IN_USE`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/lessons/01950600-0000-7000-8000-000000000001
 */
export const DELETE = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ lessonId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { lessonId } = await context.params;
  if (!lessonIdParamSchema.safeParse(lessonId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.deleteLibraryLesson(
    actor,
    lessonId,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
