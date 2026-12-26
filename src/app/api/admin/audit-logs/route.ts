import { NextResponse, type NextRequest } from "next/server";
import { createIdentityContainer } from "@/application/identity/container";
import {
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const containerResult = createIdentityContainer();
  if (!containerResult.ok) {
    return errorToJsonResponse(containerResult.error);
  }

  const container = containerResult.data;
  const { actor } = await resolveAuthenticatedActorFromCookies(container);
  const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(limitParam) ? limitParam : 50;

  const result = await container.identityService.listAuditLogsForAdmin(actor, limit);
  if (!result.ok) {
    return errorToJsonResponse(result.error);
  }

  return NextResponse.json(
    { logs: result.data },
    { status: 200, headers: { "Cache-Control": "private, no-store" } },
  );
}
