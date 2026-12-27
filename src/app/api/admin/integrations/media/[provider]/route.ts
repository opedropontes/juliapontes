import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { upsertMediaKeyContractSchema } from "@/application/contracts/admin.contracts";
import type { StockMediaProvider } from "@/domain/admin/types";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const VALID_PROVIDERS: ReadonlySet<string> = new Set(["UNSPLASH", "PEXELS", "PIXABAY"]);

export const PUT = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ provider: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { provider } = await context.params;
  const upper = provider.toUpperCase();
  if (!VALID_PROVIDERS.has(upper)) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "integrations.errors.invalidProvider"),
    );
  }

  const parsed = await parseJsonBody(request, upsertMediaKeyContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.upsertMediaProviderKey(
    actor,
    upper as StockMediaProvider,
    parsed.data.apiKey,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ providers: res.data }, { headers: { "Cache-Control": "no-store" } });
});

export const DELETE = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ provider: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { provider } = await context.params;
  const upper = provider.toUpperCase();
  if (!VALID_PROVIDERS.has(upper)) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "integrations.errors.invalidProvider"),
    );
  }

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.deleteMediaProviderKey(
    actor,
    upper as StockMediaProvider,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ providers: res.data }, { headers: { "Cache-Control": "no-store" } });
});
