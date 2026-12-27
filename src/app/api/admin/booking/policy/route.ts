import { NextResponse, type NextRequest } from "next/server";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { updateBookingPolicySchema } from "@/application/contracts/booking.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  parseJsonBody,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

export const PUT = withRouteHandler(async (request: NextRequest) => {
  const csrfCheck = enforceSameOriginMutation(request);
  if (!csrfCheck.ok) return errorToJsonResponse(csrfCheck.error);

  const bodyRes = await parseJsonBody(request, updateBookingPolicySchema);
  if (!bodyRes.ok) return errorToJsonResponse(bodyRes.error);

  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const bookingContainer = createBookingContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!bookingContainer.ok) return errorToJsonResponse(bookingContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const reqCtx = extractRequestContext(request);
  const result = await bookingContainer.data.bookingService.updateBookingPolicy(
    actor,
    bodyRes.data,
    reqCtx,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(
    { policy: result.data },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
});
