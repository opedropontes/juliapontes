import { NextResponse, type NextRequest } from "next/server";
import { parseNewsletterListQueryFromSearchParams } from "@/application/contracts/newsletter.contracts";
import { createAppError } from "@/domain/shared/result";
import { createNewsletterContainer } from "@/infrastructure/bootstrap/newsletter.container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

/**
 * Listagem administrativa paginada dos inscritos na newsletter (`GET /api/admin/newsletter`),
 * com busca por e-mail, filtro por status e contadores globais por status. Exige
 * `content:manage_newsletter` (ADMIN com 2FA) — verificado no `NewsletterService`.
 *
 * @param request Query string: `search` (≤ 120), `status` (`PENDING|CONFIRMED|UNSUBSCRIBED`),
 *   `page` (≥ 1) e `pageSize` (1..100, padrão 20).
 * @returns JSON `{ items, total, page, pageSize, counts }` (`NewsletterAdminListResult`) com
 *   `Cache-Control: no-store`, ou erro canônico (`400 VALIDATION_ERROR`, `401`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/newsletter?search=maria&status=CONFIRMED&page=1&pageSize=20
 */
export const GET = withRouteHandler(async (request: NextRequest): Promise<NextResponse> => {
  const parsed = parseNewsletterListQueryFromSearchParams(request.nextUrl.searchParams);
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createNewsletterContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.newsletterService.listAdmin(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
