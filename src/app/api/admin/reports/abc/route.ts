import { NextResponse, type NextRequest } from "next/server";
import { parseAbcQueryFromSearchParams } from "@/application/contracts/admin-reports.contracts";
import { createAppError } from "@/domain/shared/result";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Relatório comercial — Curva ABC (R10 clientes / R11 produtos): entidades ordenadas por
 * receita decrescente com classe `A` (acumulado até 80%), `B` (até 95%) e `C`, participação,
 * acumulado e `Δ%` contra o período anterior (ADR-0015 §3). Exige `reports:view_commercial`
 * (ADMIN com 2FA).
 *
 * @param request Query string: `dimension` (`customer` | `product`, obrigatória) + período
 *   (`preset` e parâmetros, padrão `current_month`).
 * @returns JSON `AdminReportAbc` (`{ dimension, period, comparison, metrics, classes, items }`)
 *   com `Cache-Control: no-store` ou erro canônico (`400`, `401`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/reports/abc?dimension=product&preset=current_month
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const parsed = parseAbcQueryFromSearchParams(request.nextUrl.searchParams);
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminReportsService.getAbcCurve(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
