import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const GET = withRouteHandler(async (request: NextRequest) => {
  const { actor } = await getServerSessionActor();
  const locale = request.nextUrl.searchParams.get("locale") === "it" ? "it" : "pt";
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.listCommentsForModeration(actor, locale);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ comments: res.data }, { headers: { "Cache-Control": "no-store" } });
});
