import { NextResponse, type NextRequest } from "next/server";
import { createLeadStageSchema } from "@/application/contracts/leads.contracts";
import { createLeadsContainer } from "@/infrastructure/bootstrap/leads.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Lista as etapas do funil de leads (colunas do kanban), ordenadas por `position`.
 *
 * @returns JSON `{ stages }` ou erro canônico (`403` RBAC/2FA).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/lead-stages
 */
export const GET = withRouteHandler(async () => {
  const { actor } = await getServerSessionActor();
  const container = createLeadsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.leadsService.listStages(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ stages: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Cria uma etapa no fim do funil (`commercial:manage_leads` — ADMIN + 2FA).
 *
 * @param request Corpo JSON validado por `createLeadStageSchema`.
 * @returns JSON `{ stage }` (`201`) ou erro canônico (`400`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/lead-stages { "name": "Negociação", "isWon": false, "isLost": false }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, createLeadStageSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createLeadsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.leadsService.createStage(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { stage: res.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});
