import { NextResponse, type NextRequest } from "next/server";
import { createContentContainer } from "@/application/content/container";
import { createIdentityContainer } from "@/application/identity/container";
import type { SupportedLocale } from "@/domain/identity/types";
import {
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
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
}
