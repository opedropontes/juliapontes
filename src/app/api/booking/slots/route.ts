import { NextResponse, type NextRequest } from "next/server";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { getBookingSlotsQuerySchema } from "@/application/contracts/booking.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { createAppError } from "@/domain/shared/result";
import {
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

export const GET = withRouteHandler(async (request: NextRequest) => {
  const from = request.nextUrl.searchParams.get("from") ?? "";
  const to = request.nextUrl.searchParams.get("to") ?? "";
  const timezone = request.nextUrl.searchParams.get("timezone") ?? "America/Sao_Paulo";
  const localeParam = request.nextUrl.searchParams.get("locale");
  const locale = localeParam === "it" ? "it" : "pt";

  const parsed = getBookingSlotsQuerySchema.safeParse({ from, to, timezone });
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "booking.errors.invalidDateRange"),
    );
  }

  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const bookingContainer = createBookingContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!bookingContainer.ok) return errorToJsonResponse(bookingContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const result = await bookingContainer.data.bookingService.listAvailableSlots(actor, {
    fromUtc: new Date(parsed.data.from),
    toUtc: new Date(parsed.data.to),
    timezone: parsed.data.timezone,
    locale,
  });
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
