import { AdminService } from "@/application/admin/admin.service";
import { AdminReportsService } from "@/application/admin/admin-reports.service";
import { parseEnv, resolveCryptoSecrets } from "@/application/env";
import type { RateLimiterPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { PgAdminReportsRepository } from "@/infrastructure/admin/pg-admin-reports.repository";
import { ResendEmailAdapter } from "@/infrastructure/email/resend-email.adapter";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

export interface AdminContainer {
  readonly adminService: AdminService;
  readonly adminReportsService: AdminReportsService;
  readonly rateLimiter: RateLimiterPort;
}

export function createAdminContainer(): Result<AdminContainer, AppError> {
  const envRes = parseEnv(process.env);
  if (!envRes.ok) return envRes;

  const env = envRes.data;
  if (!env.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));
  }

  const secretsRes = resolveCryptoSecrets(env);
  if (!secretsRes.ok) return secretsRes;

  const isProductionHttps =
    env.NODE_ENV === "production" && env.APP_URL.startsWith("https://");

  const cipher = new AesSecretCipherAdapter(secretsRes.data);
  const rateLimiter = new PgRateLimiterAdapter(env.DATABASE_URL, cipher);
  const clock = new SystemClockAdapter();
  const emailProvider = new ResendEmailAdapter({
    apiKey: env.RESEND_API_KEY,
    fromAddress: env.EMAIL_FROM,
    isProductionHttps,
  });

  const adminService = new AdminService({
    repo: new PgAdminRepository(env.DATABASE_URL),
    storage: new CloudflareR2StorageAdapter({
      accountId: env.R2_ACCOUNT_ID,
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      bucket: env.R2_ASSETS_BUCKET,
      isProductionHttps,
    }),
    optimizer: new SharpImageOptimizerAdapter(),
    stockMedia: new StockMediaHttpAdapter(isProductionHttps),
    cipher,
    clock,
    envMediaKeys: {
      UNSPLASH: env.UNSPLASH_ACCESS_KEY,
      PEXELS: env.PEXELS_API_KEY,
      PIXABAY: env.PIXABAY_API_KEY,
    },
    resendConfigured: Boolean(env.RESEND_API_KEY),
    emailProvider,
    appUrl: env.APP_URL,
  });

  const adminReportsService = new AdminReportsService({
    repo: new PgAdminReportsRepository(env.DATABASE_URL),
    clock,
  });

  return ok({ adminService, adminReportsService, rateLimiter });
}
