import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createLeadNoteSchema } from "@/application/contracts/leads.contracts";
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

type LeadNotesRouteContext = { readonly params: Promise<{ leadId: string }> };

/**
 * Registra uma anotação no histórico do lead (drawer do kanban).
 *
 * @param request Corpo JSON validado por `createLeadNoteSchema` (`{ body }`).
 * @param context Params com `leadId` (UUID).
 * @returns JSON `{ note }` (`201`) ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/leads/01950700-0000-7000-8000-000000000101/notes { "body": "Ligação: pediu proposta." }
 */
export const POST = withRouteHandler(
  async (request: NextRequest, context: LeadNotesRouteContext) => {
    const csrf = enforceSameOriginMutation(request);
    if (!csrf.ok) return errorToJsonResponse(csrf.error);

    const { leadId } = await context.params;
    if (!leadIdParamSchema.safeParse(leadId).success) {
      return errorToJsonResponse(
        createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
      );
    }

    const parsed = await parseJsonBody(request, createLeadNoteSchema);
    if (!parsed.ok) return errorToJsonResponse(parsed.error);

    const { actor } = await getServerSessionActor();
    const container = createLeadsContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const res = await container.data.leadsService.addNote(actor, leadId, parsed.data);
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json(
      { note: res.data },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  },
);
