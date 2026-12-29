import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { convertLeadSchema } from "@/application/contracts/leads.contracts";
import { createAppError } from "@/domain/shared/result";
import { createLeadsContainer } from "@/infrastructure/bootstrap/leads.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const leadIdParamSchema = z.string().uuid();

type LeadConvertRouteContext = { readonly params: Promise<{ leadId: string }> };

/**
 * Converte o lead em cliente/aluno pelo fluxo de Clientes (`clients:manage`): exige CPF,
 * cria o usuário (convite por e-mail), grava `convertedUserId`/`convertedAt` e move o lead
 * para a etapa ganha (`isWon`).
 *
 * @param request Corpo JSON validado por `convertLeadSchema` (`{ cpf }`).
 * @param context Params com `leadId` (UUID).
 * @returns JSON `{ lead, client }` ou erro canônico (`400` CPF, `403`, `404`, `409` já convertido/e-mail em uso, `422` sem e-mail).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/leads/01950700-0000-7000-8000-000000000101/convert { "cpf": "529.982.247-25" }
 */
export const POST = withRouteHandler(
  async (request: NextRequest, context: LeadConvertRouteContext) => {
    const csrf = enforceSameOriginMutation(request);
    if (!csrf.ok) return errorToJsonResponse(csrf.error);

    const { leadId } = await context.params;
    if (!leadIdParamSchema.safeParse(leadId).success) {
      return errorToJsonResponse(
        createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
      );
    }

    const parsed = await parseJsonBody(request, convertLeadSchema);
    if (!parsed.ok) return errorToJsonResponse(parsed.error);

    const { actor } = await getServerSessionActor();
    const container = createLeadsContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const res = await container.data.leadsService.convertLead(
      actor,
      leadId,
      parsed.data,
      extractRequestContext(request),
    );
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json(
      { lead: res.data.lead, client: res.data.client },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
);
