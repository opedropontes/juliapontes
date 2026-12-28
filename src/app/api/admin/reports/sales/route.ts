import { NextResponse, type NextRequest } from "next/server";
import { parseReportQueryFromSearchParams } from "@/application/contracts/admin-reports.contracts";
import { createAppError } from "@/domain/shared/result";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Relatório comercial — receita por produto (R2) com unidades, participação e `Δ%` contra o
 * período de comparação (ADR-0015). Exige `reports:view_commercial` (ADMIN com 2FA).
 *
 * @param request Query string de período/granularidade (mesmos presets de `/overview`).
 * @returns JSON `AdminReportSales` (`{ period, comparison, metrics, products }`) com
 *   `Cache-Control: no-store` ou erro canônico (`400`, `401`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/reports/sales?preset=current_month
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const parsed = parseReportQueryFromSearchParams(request.nextUrl.searchParams);
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminReportsService.getSalesByProduct(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
