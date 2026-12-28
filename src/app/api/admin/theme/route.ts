import { NextResponse, type NextRequest } from "next/server";
import { uiThemeSchema } from "@/application/contracts/site-theme.contracts";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Lê o tema configurável do Estúdio (`/admin/aparencia` — ADR-0011 §4): paletas do site
 * público (claro/sépia/escuro) e do admin, fontes e marca. Exige `content:manage_site_ui`
 * (ADMIN com 2FA) — verificado no `AdminService`.
 *
 * @returns JSON `{ theme }` com o tema completo (defaults mesclados) ou erro canônico (`401`, `403`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * GET /api/admin/theme  →  { "theme": { "public": { "light": { "canvas": "#f6f2ea", … } }, … } }
 */
export const GET = withRouteHandler(async () => {
  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.getUiThemeSettings(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ theme: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Salva o tema configurável (`uiThemeSchema` `.strict()`): recusa contraste AA violado com
 * `422 VALIDATION_ERROR` (`details.violations: [{ theme, pair, ratio, min }]`) e assets de
 * marca inválidos com `400`. Mutações exigem mesma origem (CSRF).
 *
 * @param request Corpo JSON com o tema completo (`{ public, admin, fonts, brand }`).
 * @returns JSON `{ theme }` normalizado (hex minúsculo) ou erro canônico.
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PUT /api/admin/theme  { "public": { "light": { "brandPrimary": "#0055AA", … }, … }, "admin": { … }, "fonts": { … }, "brand": { … } }
 */
export const PUT = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, uiThemeSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.saveUiThemeSettings(
    actor,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ theme: res.data }, { headers: { "Cache-Control": "no-store" } });
});
