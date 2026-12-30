import { NextResponse, type NextRequest } from "next/server";
import { upsertNavigationItemContractSchema } from "@/application/contracts/admin.contracts";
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
 * Lista os itens configuráveis do menu do cabeçalho/rodapé (`navigation_items`), visíveis
 * e ocultos, ordenados por posição.
 *
 * @param request Sem query obrigatória (itens trazem `showInHeader`/`showInFooter`).
 * @returns JSON `{ items }` ou erro canônico (`403` RBAC/2FA).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/navigation
 */
export const GET = withRouteHandler(async () => {
  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.listNavigationItems(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ items: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Cria (sem `id`, `201`) ou atualiza (com `id`, `200`) um item de menu (cabeçalho/rodapé).
 *
 * @param request Corpo JSON do `upsertNavigationItemContractSchema` (flags `showInHeader`/`showInFooter`).
 * @returns JSON `{ item }` ou erro canônico (`400` destino/rótulos/flags inválidas, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/navigation  { "showInHeader": true, "showInFooter": false, "href": "/cursos", "labelPt": "Cursos", "labelIt": "Corsi", "position": 2 }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, upsertNavigationItemContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.upsertNavigationItem(
    actor,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { item: res.data },
    {
      status: parsed.data.id ? 200 : 201,
      headers: { "Cache-Control": "no-store" },
    },
  );
});