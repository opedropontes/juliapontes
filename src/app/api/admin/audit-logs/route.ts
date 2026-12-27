import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { adminPagedListQuerySchema } from "@/application/contracts/admin.contracts";
import { createAppError } from "@/domain/shared/result";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

/**
 * Listagem administrativa paginada da trilha de auditoria (busca no SQL por ação,
 * tipo de recurso ou e-mail do ator).
 *
 * @param request Query string: `q`, `page` (≥ 1) e `pageSize` (1..100).
 * @returns JSON `{ items, total, page, pageSize }` ou erro canônico (`400 VALIDATION_ERROR`,
 *   `403 FORBIDDEN`/`TWO_FACTOR_REQUIRED`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/audit-logs?q=COUPON&page=1&pageSize=15
 */
export const GET = withRouteHandler(async (request: NextRequest): Promise<NextResponse> => {
  const { actor } = await getServerSessionActor();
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

  const containerResult = createAdminContainer();
  if (!containerResult.ok) {
    return errorToJsonResponse(containerResult.error);
  }

  const result = await containerResult.data.adminService.listAuditLogs(actor, {
    search: parsed.data.q,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
  });
  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "private, no-store" },
  });
});
