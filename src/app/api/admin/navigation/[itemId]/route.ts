import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAppError } from "@/domain/shared/result";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const itemIdSchema = z.string().uuid();

/**
 * Exclui um item do menu do cabeçalho/rodapé (remoção física; o menu público reflete na hora).
 *
 * @param request Sem corpo; exige mesma origem (`enforceSameOriginMutation`).
 * @returns JSON `{ ok: true }` ou erro canônico (`400` id inválido, `403`, `404` inexistente).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/navigation/01950600-0000-7000-8000-000000000001
 */
export const DELETE = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ itemId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { itemId } = await context.params;
  if (!itemIdSchema.safeParse(itemId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.deleteNavigationItem(
    actor,
    itemId,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
