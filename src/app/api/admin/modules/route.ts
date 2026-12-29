import { NextResponse, type NextRequest } from "next/server";
import { upsertModuleSchema } from "@/application/contracts/teaching.contracts";
import { createTeachingContainer } from "@/infrastructure/bootstrap/teaching.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Lista os Módulos reutilizáveis do Ensino (Estúdio IA v2, M2 — `juliapontes#115`).
 *
 * @returns JSON `{ modules }` (`ModuleRecord[]`, com aulas e cursos vinculados) ou erro canônico (`403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/modules
 */
export const GET = withRouteHandler(async () => {
  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.modulesService.list(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ modules: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Cria (`201`) ou atualiza (`200`, com `id`) um Módulo standalone (sem curso obrigatório).
 * Permissão `lms:manage_curriculum` (ADMIN + 2FA).
 *
 * @param request Corpo JSON validado por `upsertModuleSchema` (`.strict()`).
 * @returns JSON `{ module }` ou erro canônico (`400`, `403`, `409` slug em uso).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/modules { "titlePt": "Módulo 1", "titleIt": "Modulo 1", "slug": "modulo-1" }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, upsertModuleSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.modulesService.upsert(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { module: res.data },
    { status: parsed.data.id ? 200 : 201, headers: { "Cache-Control": "no-store" } },
  );
});
