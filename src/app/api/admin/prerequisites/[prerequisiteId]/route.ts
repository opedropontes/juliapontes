import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAppError } from "@/domain/shared/result";
import { createTeachingContainer } from "@/infrastructure/bootstrap/teaching.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const prerequisiteIdParamSchema = z.string().uuid();

type PrerequisiteRouteContext = { readonly params: Promise<{ prerequisiteId: string }> };

/**
 * Remove um pré-requisito pelo id.
 *
 * @param request Requisição (mesma origem exigida).
 * @param context Params com `prerequisiteId` (UUID).
 * @returns JSON `{ ok: true }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/prerequisites/01950900-0000-7000-8000-000000000203
 */
export const DELETE = withRouteHandler(
  async (request: NextRequest, context: PrerequisiteRouteContext) => {
    const csrf = enforceSameOriginMutation(request);
    if (!csrf.ok) return errorToJsonResponse(csrf.error);

    const { prerequisiteId } = await context.params;
    if (!prerequisiteIdParamSchema.safeParse(prerequisiteId).success) {
      return errorToJsonResponse(
        createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"),
      );
    }

    const { actor } = await getServerSessionActor();
    const container = createTeachingContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const res = await container.data.prerequisitesService.remove(actor, prerequisiteId);
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  },
);
