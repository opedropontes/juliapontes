import {
  parseEnv,
  resolveCryptoSecrets,
  resolveEffectiveAppUrl,
  type AppEnv,
} from "@/application/env";
import { IdentityService } from "@/application/identity/identity.service";
import { RetentionService } from "@/application/identity/retention.service";
import type { OAuthProviderPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { ResendEmailAdapter } from "@/infrastructure/email/resend-email.adapter";
import { PgIdentityRepository } from "@/infrastructure/identity/pg-identity.repository";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { PgRetentionRepository } from "@/infrastructure/identity/pg-retention.repository";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { Argon2idPasswordHasher } from "@/infrastructure/security/argon2-password-hasher.adapter";
import { CloudflareTurnstileAdapter } from "@/infrastructure/security/cloudflare-turnstile.adapter";
import { GoogleOAuthAdapter } from "@/infrastructure/security/google-oauth.adapter";
import { Rfc6238TotpAdapter } from "@/infrastructure/security/rfc6238-totp.adapter";

export interface IdentityRuntimeContainer {
  readonly env: AppEnv;
  readonly effectiveAppUrl: string;
  readonly identityService: IdentityService;
  /** Job de retenção/expurgo LGPD executado pelo worker (`WORKER_RETENTION_INTERVAL_MS`). */
  readonly retentionService: RetentionService;
  readonly googleOAuth: OAuthProviderPort;
  readonly cipher: AesSecretCipherAdapter;
  readonly isProductionHttps: boolean;
}

/**
 * Composição hexagonal do módulo `identity` a partir de `process.env` validado por Zod.
 */
export function createIdentityContainer(
  rawEnv: Readonly<Record<string, string | undefined>> = process.env,
  options?: { readonly requestOrigin?: string | null },
): Result<IdentityRuntimeContainer, AppError> {
  const envResult = parseEnv(rawEnv);
  if (!envResult.ok) {
    return envResult;
  }

  const env = envResult.data;
  if (!env.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.unavailable"));
  }

  const secretsResult = resolveCryptoSecrets(env);
  if (!secretsResult.ok) {
    return secretsResult;
  }

  const isProductionHttps = env.NODE_ENV === "production" && env.APP_URL.startsWith("https://");
  const effectiveAppUrl = resolveEffectiveAppUrl(env.APP_URL, options?.requestOrigin);
  const cipher = new AesSecretCipherAdapter(secretsResult.data);
  const repo = new PgIdentityRepository(env.DATABASE_URL);
  const rateLimiter = new PgRateLimiterAdapter(env.DATABASE_URL, cipher);
  const passwordHasher = new Argon2idPasswordHasher();
  const totp = new Rfc6238TotpAdapter();
  const botProtection = new CloudflareTurnstileAdapter({
    secretKey: env.CLOUDFLARE_TURNSTILE_SECRET_KEY,
    enforceWhenUnconfigured: isProductionHttps,
  });
  const emailProvider = new ResendEmailAdapter({
    apiKey: env.RESEND_API_KEY,
    fromAddress: env.EMAIL_FROM,
    isProductionHttps,
  });
  const googleOAuth = new GoogleOAuthAdapter({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
  });

  const clock = new SystemClockAdapter();
  const identityService = new IdentityService({
    repo,
    passwordHasher,
    cipher,
    totp,
    botProtection,
    emailProvider,
    rateLimiter,
    clock,
    appUrl: effectiveAppUrl,
    sessionTtlDays: env.SESSION_TTL_DAYS,
    twoFactorIssuer: env.ADMIN_2FA_ISSUER,
  });
  const retentionService = new RetentionService({
    repo: new PgRetentionRepository(env.DATABASE_URL),
    clock,
  });

  return ok(
    Object.freeze({
      env,
      effectiveAppUrl,
      identityService,
      retentionService,
      googleOAuth,
      cipher,
      isProductionHttps,
    }),
  );
}
