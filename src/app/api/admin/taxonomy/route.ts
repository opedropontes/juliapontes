import { NextResponse, type NextRequest } from "next/server";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const GET = withRouteHandler(async (request: NextRequest) => {
  const { actor } = await getServerSessionActor();
  const includeDeleted = request.nextUrl.searchParams.get("includeDeleted") === "1";
  const container = createTaxonomyContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.taxonomyService.getSnapshot(actor, includeDeleted);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
