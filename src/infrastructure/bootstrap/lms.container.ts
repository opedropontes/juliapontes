import { parseEnv, resolveCryptoSecrets, resolveEffectiveAppUrl, type AppEnv } from "@/application/env";
import { LmsService } from "@/application/lms/lms.service";
import type { RateLimiterPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { PgLmsRepository } from "@/infrastructure/lms/pg-lms.repository";
import { PdfLibAdapter } from "@/infrastructure/pdf/pdf-lib.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";
import { PgTeachingRepository } from "@/infrastructure/teaching/pg-teaching.repository";

export interface LmsRuntimeContainer {
  readonly env: AppEnv;
  readonly lmsService: LmsService;
  readonly isProductionHttps: boolean;
  readonly rateLimiter: RateLimiterPort;
}

/**
 * Composição hexagonal do módulo `lms`.
 */
export function createLmsContainer(
  rawEnv: Readonly<Record<string, string | undefined>> = process.env,
  options?: { readonly requestOrigin?: string | null },
): Result<LmsRuntimeContainer, AppError> {
  const envResult = parseEnv(rawEnv);
  if (!envResult.ok) return envResult;

  const env = envResult.data;
  if (!env.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.unavailable"));
  }

  const isProductionHttps = env.NODE_ENV === "production" && env.APP_URL.startsWith("https://");
  const effectiveAppUrl = resolveEffectiveAppUrl(env.APP_URL, options?.requestOrigin);
  const secretsResult = resolveCryptoSecrets(env);
  if (!secretsResult.ok) return secretsResult;

  const repo = new PgLmsRepository(env.DATABASE_URL);
  const cipher = new AesSecretCipherAdapter(secretsResult.data);
  const rateLimiter = new PgRateLimiterAdapter(env.DATABASE_URL, cipher);
  const storage = new CloudflareR2StorageAdapter({
    accountId: env.R2_ACCOUNT_ID,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    bucket: env.R2_ASSETS_BUCKET,
    isProductionHttps,
  });
  const pdfProcessor = new PdfLibAdapter();

  const lmsService = new LmsService({
    repo,
    cipher,
    storage,
    pdfProcessor,
    clock: new SystemClockAdapter(),
    appUrl: effectiveAppUrl,
    prerequisiteGate: new PgTeachingRepository(env.DATABASE_URL),
  });

  return ok(
    Object.freeze({
      env,
      lmsService,
      isProductionHttps,
      rateLimiter,
    }),
  );
}
