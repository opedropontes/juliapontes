import { NextResponse, type NextRequest } from "next/server";
import { parseReportQueryFromSearchParams } from "@/application/contracts/admin-reports.contracts";
import { createAppError } from "@/domain/shared/result";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Relatório comercial — resumo de vendas (R1), conversão do checkout (R4) e série temporal
 * (R6), com comparação automática `Δ%` contra o período equivalente anterior (ADR-0015).
 * Exige `reports:view_commercial` (ADMIN com 2FA) — verificado no `AdminReportsService`.
 *
 * @param request Query string: `preset` (`current_month` padrão | `previous_month` |
 *   `last_90_days` | `quarter` + `quarter`/`year` | `month` + `month`/`year` |
 *   `custom` + `from`/`to` ISO) e `granularity` opcional (`day` | `week` | `month`).
 * @returns JSON `AdminReportOverview` (`{ period, comparison, granularity, metrics, series }`)
 *   com `Cache-Control: no-store` ou erro canônico (`400 VALIDATION_ERROR`, `401`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/reports/overview?preset=quarter&quarter=4&year=2026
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

  const res = await container.data.adminReportsService.getOverview(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
