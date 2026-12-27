import { NextResponse, type NextRequest } from "next/server";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { createLmsContainer } from "@/infrastructure/bootstrap/lms.container";
import { createAppError } from "@/domain/shared/result";
import {
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GET = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ certificateId: string }> },
) => {
  const { certificateId } = await context.params;
  if (!UUID_RE.test(certificateId)) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const idRes = createIdentityContainer();
  if (!idRes.ok) return errorToJsonResponse(idRes.error);
  const { actor } = await resolveAuthenticatedActorFromCookies(idRes.data);

  const lmsRes = createLmsContainer(process.env, { requestOrigin: request.nextUrl.origin });
  if (!lmsRes.ok) return errorToJsonResponse(lmsRes.error);

  const rawLocale = request.nextUrl.searchParams.get("locale");
  const locale =
    rawLocale === "it" || (rawLocale === null && actor?.user.preferredLocale === "it")
      ? "it"
      : "pt";

  const result = await lmsRes.data.lmsService.downloadCertificatePdf(
    actor,
    certificateId,
    locale,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  const safeName = result.data.fileName.replace(/["\\\r\n]/gu, "");
  return new NextResponse(Buffer.from(result.data.bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});
