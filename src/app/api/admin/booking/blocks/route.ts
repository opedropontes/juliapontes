import { NextResponse, type NextRequest } from "next/server";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { createAvailabilityBlockSchema } from "@/application/contracts/booking.contracts";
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

export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrfCheck = enforceSameOriginMutation(request);
  if (!csrfCheck.ok) return errorToJsonResponse(csrfCheck.error);

  const bodyRes = await parseJsonBody(request, createAvailabilityBlockSchema);
  if (!bodyRes.ok) return errorToJsonResponse(bodyRes.error);

  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const bookingContainer = createBookingContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!bookingContainer.ok) return errorToJsonResponse(bookingContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const reqCtx = extractRequestContext(request);
  const result = await bookingContainer.data.bookingService.addAvailabilityBlock(
    actor,
    bodyRes.data,
    reqCtx,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(
    { block: result.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});
