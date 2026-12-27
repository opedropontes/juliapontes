import { NextResponse, type NextRequest } from "next/server";
import { createCatalogBillingContainer } from "@/infrastructure/bootstrap/billing.container";
import { sandboxConfirmSchema } from "@/application/contracts/billing.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  parseJsonBody,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * `POST /api/checkout/sandbox-confirm` — Ativo APENAS em ambiente local HTTP sem `ASAAS_API_KEY`.
 * Em produção HTTPS ou com chave Asaas configurada retorna `404` imediatamente.
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const billingRes = createCatalogBillingContainer();
  if (!billingRes.ok) {
    return errorToJsonResponse(billingRes.error);
  }

  if (!billingRes.data.isLocalSandboxMode) {
    return errorToJsonResponse(createAppError("NOT_FOUND", 404, "errors.unavailable"));
  }

  const csrfCheck = enforceSameOriginMutation(request);
  if (!csrfCheck.ok) {
    return errorToJsonResponse(csrfCheck.error);
  }

  const identityRes = createIdentityContainer();
  if (!identityRes.ok) {
    return errorToJsonResponse(identityRes.error);
  }

  const { actor } = await resolveAuthenticatedActorFromCookies(identityRes.data);
  if (!actor) {
    return errorToJsonResponse(createAppError("UNAUTHORIZED", 401, "auth.errors.unauthenticated"));
  }

  const bodyRes = await parseJsonBody(request, sandboxConfirmSchema);
  if (!bodyRes.ok) {
    return errorToJsonResponse(bodyRes.error);
  }

  const applied = await billingRes.data.catalogBillingService.applyLocalSandboxConfirmation({
    actorUserId: actor.user.id,
    providerPaymentId: bodyRes.data.providerPaymentId,
    event: bodyRes.data.event,
  });

  if (!applied.ok) {
    return errorToJsonResponse(applied.error);
  }

  return NextResponse.json(
    { confirmed: true, ...applied.data },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
});
