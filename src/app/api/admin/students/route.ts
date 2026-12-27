import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/application/admin/container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";

export async function GET(request: NextRequest) {
  const { actor } = await getServerSessionActor();
  const locale = request.nextUrl.searchParams.get("locale") === "it" ? "it" : "pt";
  const q = request.nextUrl.searchParams.get("q") ?? undefined;
  const includeDeleted = request.nextUrl.searchParams.get("includeDeleted") === "1";
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.getCommercialOverview(
    actor,
    locale,
    q,
    includeDeleted,
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}
