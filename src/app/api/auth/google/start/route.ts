import { NextResponse, type NextRequest } from "next/server";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import type { SupportedLocale } from "@/domain/identity/types";
import { getOAuthStateCookieName } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

export const GET = withRouteHandler(async (request: NextRequest): Promise<NextResponse> => {
  const rawLocale = request.nextUrl.searchParams.get("locale");
  const locale: SupportedLocale = rawLocale === "it" ? "it" : "pt";

  const containerResult = createIdentityContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!containerResult.ok || !containerResult.data.googleOAuth.isConfigured()) {
    return NextResponse.redirect(
      new URL(`/${locale}/entrar?erro=google_indisponivel`, request.nextUrl.origin),
    );
  }

  const { googleOAuth, cipher, effectiveAppUrl, isProductionHttps } = containerResult.data;
  const redirectUri = `${effectiveAppUrl}/api/auth/google/callback`;
  const authReq = googleOAuth.createAuthorizationRequest({ redirectUri, locale });

  const encryptedState = cipher.encrypt(
    JSON.stringify({
      state: authReq.state,
      codeVerifier: authReq.codeVerifier,
      locale,
    }),
  );

  const response = NextResponse.redirect(authReq.authorizationUrl);
  response.cookies.set(getOAuthStateCookieName(isProductionHttps), encryptedState, {
    httpOnly: true,
    secure: isProductionHttps,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return response;
});
