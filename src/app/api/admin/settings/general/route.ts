import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { generalSettingsContractSchema } from "@/application/contracts/admin.contracts";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Lê o setting "Gerais" (prazo de correção em dias após a submissão; default 7).
 * Exige ADMIN com 2FA; responde `{ correctionDeadlineDays }` com `Cache-Control: no-store`.
 *
 * @param _request Requisição GET (sem corpo).
 * @returns `200` com o setting ou envelope de erro canônico (`401`/`403`).
 * @throws Nunca lança — o wrapper `withRouteHandler` converte exceções em envelope.
 * @example
 * await GET(new NextRequest("http://localhost/api/admin/settings/general")); // 200 { correctionDeadlineDays: 7 }
 */
export const GET = withRouteHandler(async () => {
  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.getGeneralSettings(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Atualiza o setting "Gerais" (`PATCH /api/admin/settings/general`): exige mesma origem
 * (CSRF), corpo validado por `generalSettingsContractSchema` (`1..90`), ADMIN com 2FA e
 * auditoria `GENERAL_SETTINGS_UPDATED`.
 *
 * @param request Requisição PATCH com JSON `{ correctionDeadlineDays: number }`.
 * @returns `200` com o setting salvo ou envelope de erro (`400`/`401`/`403`).
 * @throws Nunca lança — o wrapper `withRouteHandler` converte exceções em envelope.
 * @example
 * await PATCH(new NextRequest("http://localhost/api/admin/settings/general", {
 *   method: "PATCH",
 *   headers: { "content-type": "application/json", origin: "http://localhost" },
 *   body: JSON.stringify({ correctionDeadlineDays: 21 }),
 * })); // 200 { correctionDeadlineDays: 21 }
 */
export const PATCH = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, generalSettingsContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.updateGeneralSettings(
    actor,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
