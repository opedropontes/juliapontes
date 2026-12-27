import { NextResponse, type NextRequest } from "next/server";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { upsertCategorySchema } from "@/domain/taxonomy/contracts";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const PUT = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ id: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { id } = await context.params;
  const parsed = await parseJsonBody(request, upsertCategorySchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createTaxonomyContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.taxonomyService.upsertCategory(actor, { ...parsed.data, id });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ category: res.data }, { headers: { "Cache-Control": "no-store" } });
});

export const DELETE = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ id: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { id } = await context.params;
  const { actor } = await getServerSessionActor();
  const container = createTaxonomyContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.taxonomyService.deleteCategory(actor, id);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
