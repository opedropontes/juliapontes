import { CatalogBillingService } from "@/application/billing/catalog-billing.service";
import {
  parseEnv,
  resolveCryptoSecrets,
  resolveEffectiveAppUrl,
  type AppEnv,
} from "@/application/env";
import type { RateLimiterPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { AsaasPaymentAdapter } from "@/infrastructure/billing/asaas-payment.adapter";
import { PgCatalogBillingRepository } from "@/infrastructure/billing/pg-catalog-billing.repository";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";

export interface CatalogBillingRuntimeContainer {
  readonly env: AppEnv;
  readonly catalogBillingService: CatalogBillingService;
  readonly isProductionHttps: boolean;
  readonly isLocalSandboxMode: boolean;
  readonly rateLimiter: RateLimiterPort;
}

/**
 * Composição hexagonal dos módulos `catalog` e `billing`.
 */
export function createCatalogBillingContainer(
  rawEnv: Readonly<Record<string, string | undefined>> = process.env,
  options?: { readonly requestOrigin?: string | null },
): Result<CatalogBillingRuntimeContainer, AppError> {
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
  const isLocalSandboxMode = !isProductionHttps && !env.ASAAS_API_KEY;
  const effectiveAppUrl = resolveEffectiveAppUrl(env.APP_URL, options?.requestOrigin);

  const cipher = new AesSecretCipherAdapter(secretsResult.data);
  const repo = new PgCatalogBillingRepository(env.DATABASE_URL);
  const rateLimiter = new PgRateLimiterAdapter(env.DATABASE_URL, cipher);
  const paymentGateway = new AsaasPaymentAdapter({
    apiKey: env.ASAAS_API_KEY,
    apiBaseUrl: env.ASAAS_API_BASE_URL,
    webhookToken: env.ASAAS_WEBHOOK_TOKEN,
    appUrl: effectiveAppUrl,
    isProductionHttps,
  });

  const catalogBillingService = new CatalogBillingService({
    repo,
    paymentGateway,
    cipher,
    clock: new SystemClockAdapter(),
  });

  return ok(
    Object.freeze({
      env,
      catalogBillingService,
      isProductionHttps,
      isLocalSandboxMode,
      rateLimiter,
    }),
  );
}
