import { NextResponse, type NextRequest } from "next/server";
import { reorderLeadStagesSchema } from "@/application/contracts/leads.contracts";
import { createLeadsContainer } from "@/infrastructure/bootstrap/leads.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Reordena as colunas do kanban: `stageIds` deve ser a permutação exata das etapas atuais.
 *
 * @param request Corpo JSON validado por `reorderLeadStagesSchema` (`{ stageIds }`).
 * @returns JSON `{ stages }` na nova ordem ou erro canônico (`400`, `403`, `422` `reorderMismatch`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/lead-stages/reorder { "stageIds": ["…", "…", "…", "…", "…"] }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, reorderLeadStagesSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createLeadsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.leadsService.reorderStages(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ stages: res.data }, { headers: { "Cache-Control": "no-store" } });
});
