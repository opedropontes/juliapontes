import { NextResponse, type NextRequest } from "next/server";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { upsertDisciplineSchema } from "@/domain/taxonomy/contracts";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, upsertDisciplineSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createTaxonomyContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.taxonomyService.upsertDiscipline(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { discipline: res.data },
    { status: parsed.data.id ? 200 : 201, headers: { "Cache-Control": "no-store" } },
  );
});
