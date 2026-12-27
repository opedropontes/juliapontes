import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { adminPagedListQuerySchema } from "@/application/contracts/admin.contracts";
import { createAppError } from "@/domain/shared/result";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Listagem administrativa paginada de alunos (busca `ILIKE` por nome/e-mail no SQL).
 *
 * @param request Query string: `locale=pt|it`, `q`, `page` (≥ 1) e `pageSize` (1..100).
 * @returns JSON `{ items, total, page, pageSize }` ou erro canônico (`400 VALIDATION_ERROR`,
 *   `403` RBAC/2FA).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/students?locale=pt&q=zuleica&page=1&pageSize=10
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const { actor } = await getServerSessionActor();
  const sp = request.nextUrl.searchParams;
  const locale = sp.get("locale") === "it" ? "it" : "pt";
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

  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.listStudents(actor, locale, {
    search: parsed.data.q,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
