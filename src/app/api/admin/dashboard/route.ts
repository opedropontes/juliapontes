import { NextResponse } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const GET = withRouteHandler(async () => {
  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.getDashboard(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
