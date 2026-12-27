import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export const DELETE = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ ruleId: string }> },
) => {
  const csrfCheck = enforceSameOriginMutation(request);
  if (!csrfCheck.ok) return errorToJsonResponse(csrfCheck.error);

  const { ruleId } = await context.params;
  if (!uuidSchema.safeParse(ruleId).success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "booking.errors.ruleNotFound"),
    );
  }

  const idContainer = createIdentityContainer();
  if (!idContainer.ok) return errorToJsonResponse(idContainer.error);

  const bookingContainer = createBookingContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!bookingContainer.ok) return errorToJsonResponse(bookingContainer.error);

  const { actor } = await resolveAuthenticatedActorFromCookies(idContainer.data);
  const reqCtx = extractRequestContext(request);
  const result = await bookingContainer.data.bookingService.removeAvailabilityRule(
    actor,
    ruleId,
    reqCtx,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json({ deleted: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
});
