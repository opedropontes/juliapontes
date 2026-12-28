import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { markContactMessageReadContractSchema } from "@/application/contracts/admin.contracts";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/**
 * Marca/desmarca uma mensagem de contato como lida — limpa a notificação correspondente
 * na Fila de Atenção do Painel do Dia (só `read_at IS NULL` é contado).
 *
 * @param request Corpo JSON `{ read: boolean }`.
 * @returns `{ updated: true }` ou erro canônico (`400 VALIDATION_ERROR`, `403` RBAC/2FA,
 *   `404 NOT_FOUND` para mensagem inexistente).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PATCH /api/admin/contacts/01950000-0000-7000-8000-000000000001  { "read": true }
 */
export const PATCH = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ messageId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { messageId } = await context.params;
  if (!UUID_REGEX.test(messageId)) {
    return errorToJsonResponse(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
  }

  const parsed = await parseJsonBody(request, markContactMessageReadContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.markContactMessageRead(
    actor,
    messageId,
    parsed.data.read,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
