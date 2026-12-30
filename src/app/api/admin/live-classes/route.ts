import { NextResponse, type NextRequest } from "next/server";
import { createLiveClassSchema } from "@/application/contracts/teaching.contracts";
import { createTeachingContainer } from "@/infrastructure/bootstrap/teaching.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Lista as Aulas Ao Vivo do Ensino (Estúdio IA v2, M5 — `juliapontes#119`), ordenadas por
 * data de início, com vínculos (Curso/Formação) e títulos resolvidos.
 *
 * @returns JSON `{ liveClasses }` (`LiveClassRecord[]`) ou erro canônico (`403` RBAC/2FA via `booking:manage_schedule`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/live-classes
 */
export const GET = withRouteHandler(async () => {
  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.liveClassesService.list(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { liveClasses: res.data },
    { headers: { "Cache-Control": "no-store" } },
  );
});

/**
 * Cria uma Aula Ao Vivo (`201`) com traduções PT/IT, janela `startsAt`/`endsAt`, provedor/link
 * da reunião, vagas (`maxSeats = 0` ilimitado) e produto avulso opcional (`productId`
 * `LIVE_CLASS`, validado na transação). Permissão `booking:manage_schedule` (ADMIN + 2FA).
 *
 * @param request Corpo JSON validado por `createLiveClassSchema` (`.strict()`).
 * @returns JSON `{ liveClass }` ou erro canônico (`400`, `403`, `422` produto inválido).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/live-classes { "titlePt": "Aula aberta", "titleIt": "Lezione aperta", "startsAt": "2027-02-10T22:30:00.000Z", "endsAt": "2027-02-10T23:59:00.000Z" }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, createLiveClassSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createTeachingContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.liveClassesService.create(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { liveClass: res.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});
