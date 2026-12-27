import { NextResponse, type NextRequest } from "next/server";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  enforcePublicRateLimit,
  PUBLIC_RATE_LIMITS,
} from "@/application/security/public-rate-limits";
import type { SupportedLocale } from "@/domain/identity/types";
import {
  errorToJsonResponse,
  extractRequestContext,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

export const GET = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> => {
  const { id } = await context.params;
  const rawLocale = request.nextUrl.searchParams.get("locale");
  const locale: SupportedLocale = rawLocale === "it" ? "it" : "pt";

  const contentContainer = createContentContainer();
  if (!contentContainer.ok) {
    return errorToJsonResponse(contentContainer.error);
  }

  const identityContainer = createIdentityContainer();
  const actor = identityContainer.ok
    ? (await resolveAuthenticatedActorFromCookies(identityContainer.data)).actor
    : null;

  const rateLimit = await enforcePublicRateLimit(contentContainer.data.rateLimiter, {
    rule: PUBLIC_RATE_LIMITS.freeResourceDownload,
    subject: { userId: actor?.user.id, clientIp: extractRequestContext(request).clientIp },
  });
  if (!rateLimit.ok) {
    return errorToJsonResponse(rateLimit.error);
  }

  const resolved = await contentContainer.data.contentService.downloadFreeResource(
    id,
    locale,
    actor,
  );
  if (!resolved.ok) {
    return errorToJsonResponse(resolved.error);
  }

  if (resolved.data.kind === "signed_url") {
    return NextResponse.redirect(resolved.data.url, {
      status: 302,
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const safeName = resolved.data.fileName.replace(/["\\\r\n]/gu, "");
  return new NextResponse(new Uint8Array(resolved.data.bytes), {
    status: 200,
    headers: {
      "Content-Type": resolved.data.contentType,
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});
