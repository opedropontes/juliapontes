import { NextResponse, type NextRequest } from "next/server";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { reserveBookingSchema } from "@/application/contracts/booking.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  parseJsonBody,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrfCheck = enforceSameOriginMutation(request);
  if (!csrfCheck.ok) return errorToJsonResponse(csrfCheck.error);

  const bodyRes = await parseJsonBody(request, reserveBookingSchema);
  if (!bodyRes.ok) return errorToJsonResponse(bodyRes.error);

  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const bookingContainer = createBookingContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!bookingContainer.ok) return errorToJsonResponse(bookingContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const result = await bookingContainer.data.bookingService.reserveLesson(actor, bodyRes.data);
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(result.data, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
});
