import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const GET = withRouteHandler(async (request: NextRequest) => {
  const { actor } = await getServerSessionActor();
  const includeDeleted = request.nextUrl.searchParams.get("includeDeleted") === "1";
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const [assetsRes, providersRes] = await Promise.all([
    container.data.adminService.listMediaAssets(actor, includeDeleted),
    container.data.adminService.listConfiguredStockProviders(actor),
  ]);
  if (!assetsRes.ok) return errorToJsonResponse(assetsRes.error);

  return NextResponse.json(
    {
      assets: assetsRes.data,
      configuredProviders: providersRes.ok ? providersRes.data : [],
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
