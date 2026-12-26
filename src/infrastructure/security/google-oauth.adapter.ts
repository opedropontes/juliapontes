import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { SupportedLocale } from "@/domain/identity/types";
import type { OAuthProviderPort, OAuthUserProfile } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";

const googleTokenSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().min(1),
});

const googleUserInfoSchema = z.object({
  sub: z.string().min(1),
  email: z.string().email(),
  email_verified: z.boolean(),
  name: z.string().min(1).optional(),
});

/**
 * Adaptador OAuth 2.0 + PKCE (S256) para autenticação com Google.
 */
export class GoogleOAuthAdapter implements OAuthProviderPort {
  constructor(
    private readonly config: {
      readonly clientId: string | undefined;
      readonly clientSecret: string | undefined;
    },
  ) {}

  isConfigured(): boolean {
    return Boolean(this.config.clientId && this.config.clientSecret);
  }

  createAuthorizationRequest(input: {
    readonly redirectUri: string;
    readonly locale: SupportedLocale;
  }): {
    readonly authorizationUrl: string;
    readonly state: string;
    readonly codeVerifier: string;
  } {
    const state = randomBytes(24).toString("base64url");
    const codeVerifier = randomBytes(32).toString("base64url");
    const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");

    const params = new URLSearchParams({
      client_id: this.config.clientId ?? "",
      redirect_uri: input.redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      hl: input.locale === "it" ? "it" : "pt-BR",
      prompt: "select_account",
    });

    return {
      authorizationUrl: `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`,
      state,
      codeVerifier,
    };
  }

  async exchangeCodeForProfile(input: {
    readonly code: string;
    readonly codeVerifier: string;
    readonly redirectUri: string;
  }): Promise<Result<OAuthUserProfile, AppError>> {
    if (!this.config.clientId || !this.config.clientSecret) {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "auth.errors.googleUnavailable"));
    }

    try {
      const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          code: input.code,
          code_verifier: input.codeVerifier,
          grant_type: "authorization_code",
          redirect_uri: input.redirectUri,
        }),
        signal: AbortSignal.timeout(8_000),
      });

      if (!tokenRes.ok) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "auth.errors.googleFailed"));
      }

      const tokenParsed = googleTokenSchema.safeParse(await tokenRes.json());
      if (!tokenParsed.success) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "auth.errors.googleFailed"));
      }

      const userRes = await fetch(GOOGLE_USERINFO_ENDPOINT, {
        headers: { Authorization: `Bearer ${tokenParsed.data.access_token}` },
        signal: AbortSignal.timeout(8_000),
      });

      if (!userRes.ok) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "auth.errors.googleFailed"));
      }

      const userParsed = googleUserInfoSchema.safeParse(await userRes.json());
      if (!userParsed.success || !userParsed.data.email_verified) {
        return err(createAppError("UNAUTHORIZED", 401, "auth.errors.googleEmailUnverified"));
      }

      const fallbackName = userParsed.data.email.split("@")[0] ?? "Estudante";
      return ok(
        Object.freeze({
          provider: "google",
          providerAccountId: userParsed.data.sub,
          email: userParsed.data.email.trim().toLowerCase(),
          emailVerified: userParsed.data.email_verified,
          name: (userParsed.data.name ?? fallbackName).trim(),
        }),
      );
    } catch {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "auth.errors.googleFailed"));
    }
  }
}
