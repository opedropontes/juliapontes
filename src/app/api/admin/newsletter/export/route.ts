import { NextResponse, type NextRequest } from "next/server";
import { parseNewsletterExportQueryFromSearchParams } from "@/application/contracts/newsletter.contracts";
import { createAppError } from "@/domain/shared/result";
import { createNewsletterContainer } from "@/infrastructure/bootstrap/newsletter.container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

/**
 * Export CSV dos inscritos na newsletter (`GET /api/admin/newsletter/export`), com os mesmos
 * filtros da listagem (`search`, `status`), escaping RFC 4180 e proteção anti-fórmula.
 * Exige `content:manage_newsletter` (ADMIN com 2FA) — verificado no `NewsletterService`.
 *
 * @param request Query string opcional: `search` (≤ 120) e `status` (`PENDING|CONFIRMED|UNSUBSCRIBED`).
 * @returns `200 text/csv; charset=utf-8` com `Content-Disposition: attachment; filename="newsletter-inscritos-AAAAMMDD.csv"`,
 *   `Cache-Control: no-store` e `X-Content-Type-Options: nosniff`; ou erro canônico (`400`, `401`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/newsletter/export?status=CONFIRMED&search=maria
 */
export const GET = withRouteHandler(async (request: NextRequest): Promise<NextResponse> => {
  const parsed = parseNewsletterExportQueryFromSearchParams(request.nextUrl.searchParams);
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createNewsletterContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.newsletterService.exportCsv(actor, parsed.data);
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
