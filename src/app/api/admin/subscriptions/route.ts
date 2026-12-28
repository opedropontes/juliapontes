import { NextResponse, type NextRequest } from "next/server";
import { adminSubscriptionsListQuerySchema } from "@/application/contracts/admin-reports.contracts";
import { createAppError } from "@/domain/shared/result";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Lista assinaturas recorrentes no admin (T11.2 — ADR-0015): busca por nome/e-mail do
 * assinante ou título PT/IT do produto, filtro por status e paginação no servidor.
 * Exige `reports:view_commercial` (ADMIN com 2FA) — verificado no `AdminService`.
 *
 * @param request Query string: `q` (busca, ≤ 120), `status` (`TRIALING|ACTIVE|PAST_DUE|CANCELED|EXPIRED`),
 *   `page` (≥ 1) e `pageSize` (1..100, padrão 20).
 * @returns JSON `{ items, total, page, pageSize }` (`AdminPagedResult<AdminSubscriptionRecord>`)
 *   com `Cache-Control: no-store` ou erro canônico (`400 VALIDATION_ERROR`, `401`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/subscriptions?status=ACTIVE&q=maria&page=1&pageSize=20
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const sp = request.nextUrl.searchParams;
  const parsed = adminSubscriptionsListQuerySchema.safeParse({
    q: sp.get("q") ?? undefined,
    status: sp.get("status") ?? undefined,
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

  const res = await container.data.adminService.listSubscriptions(actor, {
    search: parsed.data.q,
    status: parsed.data.status,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
