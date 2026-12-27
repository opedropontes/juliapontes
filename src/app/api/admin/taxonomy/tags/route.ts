import { NextResponse, type NextRequest } from "next/server";
import { createTaxonomyContainer } from "@/application/taxonomy/container";
import { createTagSchema } from "@/domain/taxonomy/contracts";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";

export async function POST(request: NextRequest) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, createTagSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createTaxonomyContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.taxonomyService.createTag(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { tag: res.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
