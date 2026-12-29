import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { updateLeadStageSchema } from "@/application/contracts/leads.contracts";
import { createAppError } from "@/domain/shared/result";
import { createLeadsContainer } from "@/infrastructure/bootstrap/leads.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const stageIdParamSchema = z.string().uuid();

type LeadStageRouteContext = { readonly params: Promise<{ stageId: string }> };

/**
 * Atualiza uma etapa do funil (nome, cor, `isWon`/`isLost`).
 *
 * @param request Corpo JSON validado por `updateLeadStageSchema`.
 * @param context Params com `stageId` (UUID).
 * @returns JSON `{ stage }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PATCH /api/admin/lead-stages/01950700-0000-7000-8000-000000000001 { "name": "Novo contato" }
 */
export const PATCH = withRouteHandler(async (request: NextRequest, context: LeadStageRouteContext) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { stageId } = await context.params;
  if (!stageIdParamSchema.safeParse(stageId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
    );
  }

  const parsed = await parseJsonBody(request, updateLeadStageSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createLeadsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.leadsService.updateStage(actor, stageId, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ stage: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Exclui uma etapa do funil (recusa com `409` quando há leads ativos na etapa).
 *
 * @param request Requisição (mesma origem exigida).
 * @param context Params com `stageId` (UUID).
 * @returns JSON `{ ok: true }` ou erro canônico (`400`, `403`, `404`, `409` `stageHasLeads`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/lead-stages/01950700-0000-7000-8000-000000000001
 */
export const DELETE = withRouteHandler(async (request: NextRequest, context: LeadStageRouteContext) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { stageId } = await context.params;
  if (!stageIdParamSchema.safeParse(stageId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createLeadsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.leadsService.deleteStage(actor, stageId);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
