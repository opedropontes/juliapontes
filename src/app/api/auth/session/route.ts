import { NextResponse } from "next/server";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { toPublicUserProfile } from "@/domain/identity/types";
import {
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

export const GET = withRouteHandler(async (): Promise<NextResponse> => {
  const containerResult = createIdentityContainer();
  if (!containerResult.ok) {
    return errorToJsonResponse(containerResult.error);
  }

  const container = containerResult.data;
  const { actor } = await resolveAuthenticatedActorFromCookies(container);

  return NextResponse.json(
    {
      authenticated: actor !== null,
      user: actor ? toPublicUserProfile(actor.user, actor.twoFactorEnabled) : null,
      twoFactorVerified: actor ? actor.twoFactorVerifiedAt !== null : false,
      googleOAuthEnabled: container.googleOAuth.isConfigured(),
      turnstileSiteKey: container.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? null,
    },
    { status: 200, headers: { "Cache-Control": "private, no-store" } },
  );
});
