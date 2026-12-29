import { ContentService } from "@/application/content/content.service";
import { parseEnv, resolveCryptoSecrets, type AppEnv } from "@/application/env";
import type { VideoProviderPort } from "@/domain/ports/content.ports";
import type { RateLimiterPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { PgContentRepository } from "@/infrastructure/content/pg-content.repository";
import { YouTubeVideoAdapter } from "@/infrastructure/content/youtube-video.adapter";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareTurnstileAdapter } from "@/infrastructure/security/cloudflare-turnstile.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";
import { PgTeachingRepository } from "@/infrastructure/teaching/pg-teaching.repository";

export interface ContentRuntimeContainer {
  readonly env: AppEnv;
  readonly contentService: ContentService;
  readonly videoProvider: VideoProviderPort;
  readonly isProductionHttps: boolean;
  readonly rateLimiter: RateLimiterPort;
}

/**
 * Composição hexagonal do módulo `content`.
 */
export function createContentContainer(
  rawEnv: Readonly<Record<string, string | undefined>> = process.env,
): Result<ContentRuntimeContainer, AppError> {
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
  const cipher = new AesSecretCipherAdapter(secretsResult.data);
  const repo = new PgContentRepository(env.DATABASE_URL);
  const rateLimiter = new PgRateLimiterAdapter(env.DATABASE_URL, cipher);
  const botProtection = new CloudflareTurnstileAdapter({
    secretKey: env.CLOUDFLARE_TURNSTILE_SECRET_KEY,
    enforceWhenUnconfigured: isProductionHttps,
  });
  const storage = new CloudflareR2StorageAdapter({
    accountId: env.R2_ACCOUNT_ID,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    bucket: env.R2_ASSETS_BUCKET,
    isProductionHttps,
  });
  const videoProvider = new YouTubeVideoAdapter();

  const contentService = new ContentService({
    repo,
    storage,
    botProtection,
    rateLimiter,
    cipher,
    clock: new SystemClockAdapter(),
    prerequisiteGate: new PgTeachingRepository(env.DATABASE_URL),
  });

  return ok(
    Object.freeze({
      env,
      contentService,
      videoProvider,
      isProductionHttps,
      rateLimiter,
    }),
  );
}
