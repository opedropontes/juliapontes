import { NextResponse, type NextRequest } from "next/server";
import { updateAdminUserContractSchema } from "@/application/contracts/admin.contracts";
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
 * Atualiza nome/papel e desativa ou reativa um usuário interno do Estúdio.
 *
 * @param request Corpo JSON `{ name?, role?, disabled? }` (schema `updateAdminUserContractSchema`).
 * @returns JSON do usuário atualizado, ou erro canônico (`404`, `403`, `409` último ADMIN,
 *   `422` auto-desativação).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PATCH /api/admin/admin-users/<uuid>  { "disabled": true }
 */
export const PATCH = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ userId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { userId } = await context.params;
  const parsed = await parseJsonBody(request, updateAdminUserContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.updateAdminUser(
    actor,
    userId,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
