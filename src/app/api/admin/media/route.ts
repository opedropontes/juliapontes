import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/application/admin/container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";

export async function GET(request: NextRequest) {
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
}
