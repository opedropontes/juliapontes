import { parseEnv, resolveEffectiveAppUrl, type AppEnv } from "@/application/env";
import { LmsService } from "@/application/lms/lms.service";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { PgLmsRepository } from "@/infrastructure/lms/pg-lms.repository";
import { PdfLibAdapter } from "@/infrastructure/pdf/pdf-lib.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

export interface LmsRuntimeContainer {
  readonly env: AppEnv;
  readonly lmsService: LmsService;
  readonly isProductionHttps: boolean;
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

  const repo = new PgLmsRepository(env.DATABASE_URL);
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
    storage,
    pdfProcessor,
    clock: { now: () => new Date() },
    appUrl: effectiveAppUrl,
  });

  return ok(
    Object.freeze({
      env,
      lmsService,
      isProductionHttps,
    }),
  );
}
