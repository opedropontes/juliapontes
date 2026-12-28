import { NextResponse, type NextRequest } from "next/server";
import { adminPagedListQuerySchema, createAdminUserContractSchema } from "@/application/contracts/admin.contracts";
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
 * Lista usuários internos do Estúdio (ADMIN/EDITOR) com busca e paginação no servidor.
 *
 * @param request Query string: `q`, `page` (≥ 1) e `pageSize` (1..100).
 * @returns JSON `{ items, total, page, pageSize }` ou erro canônico (`400`, `403` RBAC/2FA).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/admin-users?q=julia&page=1&pageSize=20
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

  const res = await container.data.adminService.listAdminUsers(actor, {
    search: parsed.data.q,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Convida um usuário interno (ADMIN ou EDITOR): cria a conta sem senha e envia o e-mail
 * de convite para definir a senha (token de redefinição válido por 24h).
 *
 * @param request Corpo JSON `{ name, email, role, locale? }` (schema `createAdminUserContractSchema`).
 * @returns JSON do usuário criado (`201`) ou erro canônico (`400`, `403`, `409` e-mail em uso).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/admin-users  { "name": "Ana Souza", "email": "ana@juliapontes.com.br", "role": "EDITOR" }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, createAdminUserContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.createAdminUser(
    actor,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { status: 201, headers: { "Cache-Control": "no-store" } });
});
