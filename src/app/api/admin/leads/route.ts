import { NextResponse, type NextRequest } from "next/server";
import { createLeadSchema } from "@/application/contracts/leads.contracts";
import { createLeadsContainer } from "@/infrastructure/bootstrap/leads.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Lista os leads ativos do kanban (ordenados por etapa e posição).
 *
 * @returns JSON `{ leads }` ou erro canônico (`403` RBAC/2FA).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/leads
 */
export const GET = withRouteHandler(async () => {
  const { actor } = await getServerSessionActor();
  const container = createLeadsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.leadsService.listLeads(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ leads: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Cria um lead no kanban (`commercial:manage_leads` — ADMIN + 2FA).
 *
 * @param request Corpo JSON validado por `createLeadSchema`.
 * @returns JSON `{ lead }` (`201`) ou erro canônico (`400`, `403`, `422` etapa/etapas).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/leads { "name": "Maria Interessada", "email": "maria@x.test", "locale": "pt" }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, createLeadSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createLeadsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.leadsService.createLead(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { lead: res.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});
