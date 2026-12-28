import { NextResponse, type NextRequest } from "next/server";
import { updateProfileContractSchema } from "@/application/contracts/identity.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

/**
 * Lê o perfil de contato do usuário autenticado (nome, e-mail de login, e-mail de contato, telefone).
 *
 * @returns JSON `{ name, email, contactEmail, phone }` ou erro canônico (`401 UNAUTHORIZED`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/account/profile
 */
export const GET = withRouteHandler(async () => {
  const containerResult = createIdentityContainer();
  if (!containerResult.ok) return errorToJsonResponse(containerResult.error);

  const { actor } = await getServerSessionActor();
  const res = await containerResult.data.identityService.getContactProfile(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Atualiza nome, e-mail de contato e telefone do próprio usuário (alunos e usuários gratuitos).
 * O e-mail de login não muda por aqui.
 *
 * @param request Corpo JSON `{ name, contactEmail?, phone? }` (schema `updateProfileContractSchema`).
 * @returns JSON `{ name, email, contactEmail, phone }` atualizado, ou erro canônico
 *   (`400 VALIDATION_ERROR`, `401 UNAUTHORIZED`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PATCH /api/account/profile  { "name": "Ana Souza", "contactEmail": "ana@exemplo.com", "phone": "+55 11 99999-0000" }
 */
export const PATCH = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const containerResult = createIdentityContainer();
  if (!containerResult.ok) return errorToJsonResponse(containerResult.error);

  const parsed = await parseJsonBody(request, updateProfileContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const res = await containerResult.data.identityService.updateProfile(
    actor,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
