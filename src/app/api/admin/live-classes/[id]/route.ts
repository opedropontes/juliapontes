import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { liveClassActionSchema } from "@/application/contracts/teaching.contracts";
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

type LiveClassRouteContext = { readonly params: Promise<{ id: string }> };

const invalidId = () =>
  errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));

/**
 * Detalhe de uma Aula Ao Vivo (traduções PT/IT, vínculos com Curso/Formação e produto avulso).
 *
 * @param context Params com `id` (UUID).
 * @returns JSON `{ liveClass }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/live-classes/01950900-0000-7000-8000-000000000401
 */
export const GET = withRouteHandler(async (_request: NextRequest, context: LiveClassRouteContext) => {
  const { id } = await context.params;
  if (!liveClassIdParamSchema.safeParse(id).success) return invalidId();

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.liveClassesService.getById(actor, id);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ liveClass: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Ações de uma Aula Ao Vivo (`liveClassActionSchema`): `update` (campos parciais, incluindo
 * status/vagas/janela) e `set_product` (produto avulso `LIVE_CLASS` coerente, ou `null`).
 *
 * @param request Corpo JSON validado por `liveClassActionSchema`.
 * @param context Params com `id` (UUID).
 * @returns JSON `{ liveClass }` ou erro canônico (`400`, `403`, `404`, `422`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PATCH /api/admin/live-classes/01950900-0000-7000-8000-000000000401 { "action": "set_product", "productId": "0195…" }
 */
export const PATCH = withRouteHandler(
  async (request: NextRequest, context: LiveClassRouteContext) => {
    const csrf = enforceSameOriginMutation(request);
    if (!csrf.ok) return errorToJsonResponse(csrf.error);

    const { id } = await context.params;
    if (!liveClassIdParamSchema.safeParse(id).success) return invalidId();

    const parsed = await parseJsonBody(request, liveClassActionSchema);
    if (!parsed.ok) return errorToJsonResponse(parsed.error);

    const { actor } = await getServerSessionActor();
    const container = createTeachingContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const action = parsed.data;
    const service = container.data.liveClassesService;
    let res;
    if (action.action === "set_product") {
      res = await service.setProduct(actor, id, action.productId);
    } else {
      const { action: _action, ...fields } = action;
      res = await service.update(actor, id, fields);
    }
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json({ liveClass: res.data }, { headers: { "Cache-Control": "no-store" } });
  },
);

/**
 * Exclui (soft delete) uma Aula Ao Vivo.
 *
 * @param request Requisição (mesma origem exigida).
 * @param context Params com `id` (UUID).
 * @returns JSON `{ ok: true }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/live-classes/01950900-0000-7000-8000-000000000401
 */
export const DELETE = withRouteHandler(
  async (request: NextRequest, context: LiveClassRouteContext) => {
    const csrf = enforceSameOriginMutation(request);
    if (!csrf.ok) return errorToJsonResponse(csrf.error);

    const { id } = await context.params;
    if (!liveClassIdParamSchema.safeParse(id).success) return invalidId();

    const { actor } = await getServerSessionActor();
    const container = createTeachingContainer();
    if (!container.ok) return errorToJsonResponse(container.error);

    const res = await container.data.liveClassesService.remove(actor, id);
    if (!res.ok) return errorToJsonResponse(res.error);

    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  },
);
