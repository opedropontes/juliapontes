import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import {
  errorToJsonResponse,
  getServerSessionActor,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Detalhe de um cliente: dados de contato, entitlements (produto/turma/origem/status) e
 * pedidos resumidos.
 *
 * @param request Query string opcional `locale=pt|it` (títulos de produto; padrão `pt`).
 * @returns JSON `AdminClientDetailRecord` ou erro canônico (`403` RBAC/2FA, `404 NOT_FOUND`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/clients/01950600-0000-7000-8000-000000000001?locale=pt
 */
export const GET = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ userId: string }> },
) => {
  const { userId } = await context.params;
  const locale = request.nextUrl.searchParams.get("locale") === "it" ? "it" : "pt";

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.getClientDetail(actor, userId, locale);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
