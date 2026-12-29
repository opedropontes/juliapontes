import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { updateLeadSchema } from "@/application/contracts/leads.contracts";
import { createAppError } from "@/domain/shared/result";
import { createLeadsContainer } from "@/infrastructure/bootstrap/leads.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const leadIdParamSchema = z.string().uuid();

type LeadRouteContext = { readonly params: Promise<{ leadId: string }> };

/**
 * Detalhe do lead com o histórico de anotações (`notes`) para o drawer do kanban.
 *
 * @param context Params com `leadId` (UUID).
 * @returns JSON `{ lead }` (`LeadDetailRecord`, inclui `notes`) ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/leads/01950700-0000-7000-8000-000000000101
 */
export const GET = withRouteHandler(async (_request: NextRequest, context: LeadRouteContext) => {
  const { leadId } = await context.params;
  if (!leadIdParamSchema.safeParse(leadId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createLeadsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.leadsService.getLead(actor, leadId);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ lead: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Atualiza os dados do lead e/ou o move no kanban (`stageId` + `position` 0-based).
 *
 * @param request Corpo JSON validado por `updateLeadSchema`.
 * @param context Params com `leadId` (UUID).
 * @returns JSON `{ lead }` ou erro canônico (`400`, `403`, `404`, `422` etapa inexistente).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PATCH /api/admin/leads/01950700-0000-7000-8000-000000000101 { "stageId": "…", "position": 0 }
 */
export const PATCH = withRouteHandler(async (request: NextRequest, context: LeadRouteContext) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { leadId } = await context.params;
  if (!leadIdParamSchema.safeParse(leadId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
    );
  }

  const parsed = await parseJsonBody(request, updateLeadSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createLeadsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.leadsService.updateLead(actor, leadId, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ lead: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Exclui (soft delete) o lead.
 *
 * @param request Requisição (mesma origem exigida).
 * @param context Params com `leadId` (UUID).
 * @returns JSON `{ ok: true }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/leads/01950700-0000-7000-8000-000000000101
 */
export const DELETE = withRouteHandler(async (request: NextRequest, context: LeadRouteContext) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { leadId } = await context.params;
  if (!leadIdParamSchema.safeParse(leadId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createLeadsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.leadsService.deleteLead(actor, leadId);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
