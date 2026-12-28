import { NextResponse, type NextRequest } from "next/server";
import { parseReportExportQueryFromSearchParams } from "@/application/contracts/admin-reports.contracts";
import { createAppError } from "@/domain/shared/result";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Export CSV dos relatórios comerciais (`kind`: `overview` | `sales` | `subscriptions` |
 * `subscriptions-cohorts` | `abc-customer` | `abc-product` | `coupons`; `format=csv`),
 * com escaping RFC 4180 e proteção anti-fórmula em campos de texto. Exige
 * `reports:view_commercial` (ADMIN com 2FA).
 *
 * @param request Query string: `kind` (obrigatório), `format` (`csv`, padrão), período
 *   (mesmos presets de `/overview`) e `granularity` opcional.
 * @returns `200 text/csv; charset=utf-8` com `Content-Disposition: attachment; filename="…"`,
 *   `Cache-Control: no-store` e `X-Content-Type-Options: nosniff`; ou erro canônico (`400`, `401`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/reports/export?kind=abc-product&format=csv&preset=current_month
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const parsed = parseReportExportQueryFromSearchParams(request.nextUrl.searchParams);
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminReportsService.exportCsv(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return new NextResponse(res.data.csv, {
    status: 200,
    headers: {
      "Content-Type": res.data.contentType,
      "Content-Disposition": `attachment; filename="${res.data.filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
