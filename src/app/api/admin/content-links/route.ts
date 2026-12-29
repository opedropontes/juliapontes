import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  contentLinksQuerySchema,
  linkContentSchema,
} from "@/application/contracts/teaching.contracts";
import { createAppError } from "@/domain/shared/result";
import { createTeachingContainer } from "@/infrastructure/bootstrap/teaching.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const linkIdQuerySchema = z.string().uuid();

/**
 * Lista os vínculos de conteúdo de uma entidade-pai (`?parentType=…&parentId=…`).
 *
 * @param request Query string validada por `contentLinksQuerySchema`.
 * @returns JSON `{ links }` ou erro canônico (`400`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/content-links?parentType=COURSE&parentId=01950900-0000-7000-8000-000000000201
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const sp = request.nextUrl.searchParams;
  const parsed = contentLinksQuerySchema.safeParse({
    parentType: sp.get("parentType") ?? "",
    parentId: sp.get("parentId") ?? "",
  });
  if (!parsed.success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.contentLinksService.list(
    actor,
    parsed.data.parentType,
    parsed.data.parentId,
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ links: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Anexa Material de Apoio (`SUPPORT_MATERIAL`) ou Avaliação (`ASSESSMENT` — Quiz/Lista) a
 * uma Aula, Módulo, Curso ou Formação. Valida existência do pai e do filho; duplicado → `409`.
 *
 * @param request Corpo JSON validado por `linkContentSchema`.
 * @returns JSON `{ link }` (`201`) ou erro canônico (`400`, `403`, `404`, `409`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/content-links { "parentType": "COURSE", "parentId": "0195…", "childType": "SUPPORT_MATERIAL", "childId": "0195…", "position": 1 }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, linkContentSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.contentLinksService.link(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { link: res.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});

/**
 * Remove um vínculo de conteúdo pelo id (`?id=<uuid>`).
 *
 * @param request Query string `id` (UUID) — mesma origem exigida.
 * @returns JSON `{ ok: true }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/content-links?id=01950900-0000-7000-8000-000000000203
 */
export const DELETE = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const linkId = linkIdQuerySchema.safeParse(request.nextUrl.searchParams.get("id") ?? "");
  if (!linkId.success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.contentLinksService.unlink(actor, linkId.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
