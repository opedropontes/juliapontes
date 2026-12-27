import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import {
  attachSessionCookie,
  extractRequestContext,
  getOAuthStateCookieName,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

const oauthCookiePayloadSchema = z.object({
  state: z.string().min(16),
  codeVerifier: z.string().min(32),
  locale: z.enum(["pt", "it"]),
});

function clearOAuthStateCookie(response: NextResponse, isProductionHttps: boolean): void {
  response.cookies.set(getOAuthStateCookieName(isProductionHttps), "", {
    httpOnly: true,
    secure: isProductionHttps,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export const GET = withRouteHandler(async (request: NextRequest): Promise<NextResponse> => {
  const containerResult = createIdentityContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!containerResult.ok) {
    return NextResponse.redirect(new URL("/pt/entrar?erro=google_falha", request.nextUrl.origin));
  }

  const { googleOAuth, identityService, cipher, effectiveAppUrl, isProductionHttps } =
    containerResult.data;
  const cookieStore = await cookies();
  const encryptedState = cookieStore.get(getOAuthStateCookieName(isProductionHttps))?.value;

  const failRedirect = (locale: "pt" | "it", reason: string): NextResponse => {
    const res = NextResponse.redirect(
      new URL(`/${locale}/entrar?erro=${reason}`, request.nextUrl.origin),
    );
    clearOAuthStateCookie(res, isProductionHttps);
    return res;
  };

  if (!encryptedState) {
    return failRedirect("pt", "google_estado_invalido");
  }

  const decrypted = cipher.decrypt(encryptedState);
  if (!decrypted.ok) {
    return failRedirect("pt", "google_estado_invalido");
  }

  let parsedPayload: z.infer<typeof oauthCookiePayloadSchema>;
  try {
    parsedPayload = oauthCookiePayloadSchema.parse(JSON.parse(decrypted.data));
  } catch {
    return failRedirect("pt", "google_estado_invalido");
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  if (!code || !state || !constantTimeEquals(state, parsedPayload.state)) {
    return failRedirect(parsedPayload.locale, "google_estado_invalido");
  }

  const redirectUri = `${effectiveAppUrl}/api/auth/google/callback`;
  const profileResult = await googleOAuth.exchangeCodeForProfile({
    code,
    codeVerifier: parsedPayload.codeVerifier,
    redirectUri,
  });
  if (!profileResult.ok) {
    return failRedirect(parsedPayload.locale, "google_falha");
  }

  const loginResult = await identityService.loginWithGoogleProfile(
    profileResult.data,
    parsedPayload.locale,
    extractRequestContext(request),
  );
  if (!loginResult.ok) {
    return failRedirect(parsedPayload.locale, "google_falha");
  }

  const destination = loginResult.data.requiresTwoFactor
    ? `/${parsedPayload.locale}/2fa`
    : `/${parsedPayload.locale}/conta`;

  const response = NextResponse.redirect(new URL(destination, request.nextUrl.origin));
  clearOAuthStateCookie(response, isProductionHttps);
  attachSessionCookie(
    response,
    loginResult.data.rawSessionToken,
    loginResult.data.sessionExpiresAt,
    isProductionHttps,
  );
  return response;
});
