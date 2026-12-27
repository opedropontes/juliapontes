import { NextResponse, type NextRequest } from "next/server";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

export const GET = withRouteHandler(async (request: NextRequest) => {
  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const bookingContainer = createBookingContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!bookingContainer.ok) return errorToJsonResponse(bookingContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const includeDeleted = request.nextUrl.searchParams.get("includeDeleted") === "1";
  const result = await bookingContainer.data.bookingService.getAdminScheduleOverview(
    actor,
    includeDeleted,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
