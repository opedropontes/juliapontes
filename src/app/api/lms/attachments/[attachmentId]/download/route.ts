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

/**
 * `GET /api/lms/attachments/[attachmentId]/download`
 * Exige `Entitlement` ativo; aplica marca d'água dinâmica via `pdf-lib` para PDFs <= 25 MB.
 */
export const GET = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ attachmentId: string }> },
) => {
  const { attachmentId } = await context.params;
  if (!UUID_RE.test(attachmentId)) {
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

  const result = await lmsRes.data.lmsService.downloadLessonAttachment(
    actor,
    attachmentId,
    locale,
  );
  if (!result.ok) return errorToJsonResponse(result.error);

  if (result.data.kind === "signed_url") {
    return NextResponse.redirect(result.data.url, {
      status: 302,
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const safeName = result.data.fileName.replace(/["\\\r\n]/gu, "");
  return new NextResponse(Buffer.from(result.data.bytes), {
    status: 200,
    headers: {
      "Content-Type": result.data.contentType,
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});
