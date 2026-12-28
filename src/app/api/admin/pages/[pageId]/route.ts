import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { restoreInstitutionalPageContractSchema } from "@/application/contracts/admin.contracts";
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

const pageIdSchema = z.string().uuid();

/**
 * Exclui logicamente (soft delete) uma página institucional, liberando o slug para reuso.
 *
 * @param request Sem corpo; exige mesma origem (`enforceSameOriginMutation`).
 * @returns JSON `{ ok: true }` ou erro canônico (`400` id inválido, `403`, `404` inexistente).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/pages/01950300-0000-7000-8000-000000000501
 */
export const DELETE = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ pageId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { pageId } = await context.params;
  if (!pageIdSchema.safeParse(pageId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.deleteInstitutionalPage(
    actor,
    pageId,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Restaura uma página institucional da Lixeira (`{ action: "restore" }`).
 *
 * @param request Corpo JSON `{ "action": "restore" }` (schema `restoreInstitutionalPageContractSchema`).
 * @returns JSON `{ ok: true }` ou erro canônico (`400` corpo/id inválido, `403`, `404` inexistente).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PATCH /api/admin/pages/01950300-0000-7000-8000-000000000501  { "action": "restore" }
 */
export const PATCH = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ pageId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { pageId } = await context.params;
  if (!pageIdSchema.safeParse(pageId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const parsed = await parseJsonBody(request, restoreInstitutionalPageContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.restoreInstitutionalPage(
    actor,
    pageId,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
