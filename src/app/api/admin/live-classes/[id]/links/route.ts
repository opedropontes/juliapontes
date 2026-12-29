import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { liveClassLinkSchema } from "@/application/contracts/teaching.contracts";
import { createAppError } from "@/domain/shared/result";
import { createTeachingContainer } from "@/infrastructure/bootstrap/teaching.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const liveClassIdParamSchema = z.string().uuid();

type LiveClassLinksRouteContext = { readonly params: Promise<{ id: string }> };

const invalidRequest = () =>
  errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));

/**
 * Vincula a Aula Ao Vivo a um Curso (`COURSE`) ou Formação (`FORMATION`) — N-N idempotente
 * via `live_class_links`, com existência do alvo validada na transação.
 *
 * @param request Corpo JSON validado por `liveClassLinkSchema` (`{ linkType, linkId }`).
 * @param context Params com `id` (UUID da Aula Ao Vivo).
 * @returns JSON `{ liveClass }` (`201`) ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/live-classes/0195…/links { "linkType": "COURSE", "linkId": "0195…" }
 */
export const POST = withRouteHandler(
  async (request: NextRequest, context: LiveClassLinksRouteContext) => {
    const csrf = enforceSameOriginMutation(request);
    if (!csrf.ok) return errorToJsonResponse(csrf.error);

    const { id } = await context.params;
    if (!liveClassIdParamSchema.safeParse(id).success) return invalidRequest();

    const parsed = await parseJsonBody(request, liveClassLinkSchema);
    if (!parsed.ok) return errorToJsonResponse(parsed.error);

    const { actor } = await getServerSessionActor();
    const container = createTeachingContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const service = container.data.liveClassesService;
    const res =
      parsed.data.linkType === "COURSE"
        ? await service.linkCourse(actor, id, parsed.data.linkId)
        : await service.linkFormation(actor, id, parsed.data.linkId);
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json(
      { liveClass: res.data },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  },
);

/**
 * Desvincula um Curso/Formação da Aula Ao Vivo (`?linkType=COURSE|FORMATION&linkId=<uuid>`).
 *
 * @param request Query string validada por `liveClassLinkSchema` (mesma origem exigida).
 * @param context Params com `id` (UUID da Aula Ao Vivo).
 * @returns JSON `{ liveClass }` ou erro canônico (`400`, `403`, `404` vínculo inexistente).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/live-classes/0195…/links?linkType=COURSE&linkId=0195…
 */
export const DELETE = withRouteHandler(
  async (request: NextRequest, context: LiveClassLinksRouteContext) => {
    const csrf = enforceSameOriginMutation(request);
    if (!csrf.ok) return errorToJsonResponse(csrf.error);

    const { id } = await context.params;
    if (!liveClassIdParamSchema.safeParse(id).success) return invalidRequest();

    const search = request.nextUrl.searchParams;
    const parsed = liveClassLinkSchema.safeParse({
      linkType: search.get("linkType"),
      linkId: search.get("linkId"),
    });
    if (!parsed.success) return invalidRequest();

    const { actor } = await getServerSessionActor();
    const container = createTeachingContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const res = await container.data.liveClassesService.unlink(
      actor,
      id,
      parsed.data.linkType,
      parsed.data.linkId,
    );
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json({ liveClass: res.data }, { headers: { "Cache-Control": "no-store" } });
  },
);
