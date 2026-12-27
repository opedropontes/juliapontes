import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/application/admin/container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";

export async function GET(request: NextRequest) {
  const { actor } = await getServerSessionActor();
  const includeDeleted = request.nextUrl.searchParams.get("includeDeleted") === "1";
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.listProductsAndCourses(actor, includeDeleted);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ products: res.data }, { headers: { "Cache-Control": "no-store" } });
}
