import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { rescheduleBookingSchema } from "@/application/contracts/booking.contracts";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  parseJsonBody,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export const POST = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ bookingId: string }> },
) => {
  const csrfCheck = enforceSameOriginMutation(request);
  if (!csrfCheck.ok) return errorToJsonResponse(csrfCheck.error);

  const { bookingId } = await context.params;
  if (!uuidSchema.safeParse(bookingId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "booking.errors.bookingNotFound"),
    );
  }

  const bodyRes = await parseJsonBody(request, rescheduleBookingSchema);
  if (!bodyRes.ok) return errorToJsonResponse(bodyRes.error);

  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const bookingContainer = createBookingContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!bookingContainer.ok) return errorToJsonResponse(bookingContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const result = await bookingContainer.data.bookingService.rescheduleLesson(
    actor,
    bookingId,
    bodyRes.data,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
