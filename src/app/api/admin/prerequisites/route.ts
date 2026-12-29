import { NextResponse, type NextRequest } from "next/server";
import {
  addPrerequisiteSchema,
  prerequisitesQuerySchema,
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

/**
 * Lista os pré-requisitos de uma entidade de Ensino (`?entityType=…&entityId=…`).
 *
 * @param request Query string validada por `prerequisitesQuerySchema`.
 * @returns JSON `{ prerequisites }` ou erro canônico (`400`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/prerequisites?entityType=LESSON&entityId=01950900-0000-7000-8000-000000000201
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const sp = request.nextUrl.searchParams;
  const parsed = prerequisitesQuerySchema.safeParse({
    entityType: sp.get("entityType") ?? "",
    entityId: sp.get("entityId") ?? "",
  });
  if (!parsed.success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.prerequisitesService.list(
    actor,
    parsed.data.entityType,
    parsed.data.entityId,
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { prerequisites: res.data },
    { headers: { "Cache-Control": "no-store" } },
  );
});

/**
 * Adiciona um pré-requisito a uma entidade de Ensino (`lms:manage_curriculum`, ADMIN + 2FA).
 * Rejeita auto-referência (`422`), entidade/pré-requisito inexistente (`404`), ciclo no grafo
 * (`422 PREREQUISITE_CYCLE`) e duplicidade (`409`).
 *
 * @param request Corpo JSON validado por `addPrerequisiteSchema`.
 * @returns JSON `{ prerequisite }` (`201`) ou erro canônico (`400`, `403`, `404`, `409`, `422`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/prerequisites { "entityType": "LESSON", "entityId": "0195…", "prerequisiteType": "LESSON", "prerequisiteId": "0195…", "blocksAccess": true }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, addPrerequisiteSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.prerequisitesService.add(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { prerequisite: res.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});
