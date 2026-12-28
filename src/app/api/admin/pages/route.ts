import { NextResponse, type NextRequest } from "next/server";
import {
  adminPagedListQuerySchema,
  upsertInstitutionalPageContractSchema,
} from "@/application/contracts/admin.contracts";
import { createAppError } from "@/domain/shared/result";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Lista páginas institucionais paginadas no servidor (busca por slug/título/resumo).
 *
 * @param request Query string: `q`, `page` (≥ 1), `pageSize` (1..100) e `includeDeleted=1` (Lixeira).
 * @returns JSON `{ items, total, page, pageSize }` ou erro canônico (`400`, `403` RBAC/2FA).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/pages?q=imprensa&page=1&pageSize=10
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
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

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.listInstitutionalPages(actor, {
    search: parsed.data.q,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
    includeDeleted: sp.get("includeDeleted") === "1",
    deletedOnly: sp.get("deletedOnly") === "1",
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Cria (sem `id`, `201`) ou atualiza (com `id`, `200`) uma página institucional bilíngue.
 *
 * @param request Corpo JSON do `upsertInstitutionalPageContractSchema` (`slug`, `status`, `pt?`, `it?`).
 * @returns JSON `{ page }` com o registro persistido ou erro canônico (`400`, `403`, `409` slug em uso).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/pages  { "slug": "imprensa", "status": "PUBLISHED",
 *   "pt": { "title": "Imprensa", "summary": "Materiais e contatos para jornalistas." } }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, upsertInstitutionalPageContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.upsertInstitutionalPage(
    actor,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { page: res.data },
    { status: parsed.data.id ? 200 : 201, headers: { "Cache-Control": "no-store" } },
  );
});
