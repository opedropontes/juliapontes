import { NextResponse, type NextRequest } from "next/server";
import {
  adminClientsListQuerySchema,
  createClientContractSchema,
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
 * Lista clientes (alunos e gratuitos) com busca, filtro `type` e paginação no servidor.
 *
 * @param request Query string: `q` (nome/e-mail/telefone), `type` (`ALL|STUDENT|FREE`, padrão `ALL`),
 *   `page` (≥ 1) e `pageSize` (1..100, padrão 20).
 * @returns JSON `{ items, total, page, pageSize }` (`AdminPagedResult<AdminClientRecord>`) ou erro
 *   canônico (`400 VALIDATION_ERROR`, `403` RBAC/2FA).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/clients?type=FREE&q=maria&page=1&pageSize=20
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const sp = request.nextUrl.searchParams;
  const parsed = adminClientsListQuerySchema.safeParse({
    q: sp.get("q") ?? undefined,
    type: sp.get("type") ?? undefined,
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

  const res = await container.data.adminService.listClients(actor, {
    search: parsed.data.q,
    type: parsed.data.type,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Cria um cliente manualmente (CPF obrigatório, convite por e-mail com token de 24h).
 *
 * @param request Corpo JSON `{ name, email, cpf, phone?, locale? }` (schema `createClientContractSchema`).
 * @returns JSON do cliente criado (`201`) ou erro canônico (`400` CPF/validação, `403`, `409` e-mail em uso).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/clients  { "name": "Maria Cliente", "email": "maria@x.test", "cpf": "529.982.247-25" }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, createClientContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.createClient(
    actor,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { status: 201, headers: { "Cache-Control": "no-store" } });
});
