import { NextResponse, type NextRequest } from "next/server";
import { upsertFormationSchema } from "@/application/contracts/teaching.contracts";
import { createTeachingContainer } from "@/infrastructure/bootstrap/teaching.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Lista as Formações do Ensino (Estúdio IA v2, M2 — `juliapontes#115`).
 *
 * @returns JSON `{ formations }` (`FormationRecord[]`, com traduções e cursos ordenados) ou erro canônico (`403` RBAC/2FA).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/formations
 */
export const GET = withRouteHandler(async () => {
  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.formationsService.list(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ formations: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Cria (`201`) ou atualiza (`200`, quando `id` é informado) uma Formação com traduções PT/IT.
 * Permissão `lms:manage_curriculum` (ADMIN + 2FA). O status inicial é `DRAFT` — publicar é
 * ação de `PATCH /api/admin/formations/[formationId]`.
 *
 * @param request Corpo JSON validado por `upsertFormationSchema` (`.strict()`).
 * @returns JSON `{ formation }` ou erro canônico (`400`, `403`, `409` slug em uso).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/formations { "slug": "formacao-a1", "pt": { "title": "Formação A1", "summary": "Do zero ao A1." } }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, upsertFormationSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.formationsService.upsert(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { formation: res.data },
    { status: parsed.data.id ? 200 : 201, headers: { "Cache-Control": "no-store" } },
  );
});
