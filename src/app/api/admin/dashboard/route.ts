import { NextResponse } from "next/server";
import { createAdminContainer } from "@/application/admin/container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";

export async function GET() {
  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.getDashboard(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
}
