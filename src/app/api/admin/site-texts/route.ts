import { NextResponse, type NextRequest } from "next/server";
import {
  adminSiteTextsQuerySchema,
  updateSiteTextsContractSchema,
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
 * Lista as folhas de texto da UI (`messages/*.json`) com os overrides do banco para o
 * Estúdio (`/admin/textos`). Filtros opcionais: `namespace` e `q` (busca em chave/PT/IT).
 *
 * @param request Query string: `namespace`, `q`.
 * @returns JSON `{ items, namespaces }` ou erro canônico (`400`, `403` RBAC/2FA).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/site-texts?namespace=nav&q=blog
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const sp = request.nextUrl.searchParams;
  const parsed = adminSiteTextsQuerySchema.safeParse({
    namespace: sp.get("namespace") ?? undefined,
    q: sp.get("q") ?? undefined,
  });
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.listSiteTexts(actor, {
    namespace: parsed.data.namespace,
    search: parsed.data.q,
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Salva overrides de textos da UI em lote (`value: null` remove o override e volta ao default).
 *
 * @param request Corpo JSON do `updateSiteTextsContractSchema` (`{ updates: [...] }`).
 * @returns JSON `{ updated, removed }` ou erro canônico (`400` validação/chave desconhecida, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PUT /api/admin/site-texts  { "updates": [{ "key": "nav.catalog", "locale": "pt", "value": "Cursos e Materiais" }] }
 */
export const PUT = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, updateSiteTextsContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.saveSiteTexts(
    actor,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
