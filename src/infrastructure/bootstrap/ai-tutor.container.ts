import { AiTutorService } from "@/application/ai-tutor/ai-tutor.service";
import {
  parseEnv,
  resolveCryptoSecrets,
  resolveEffectiveAppUrl,
  type AppEnv,
} from "@/application/env";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { MultiProviderAiAdapter } from "@/infrastructure/ai-tutor/multi-provider-ai.adapter";
import { PgAiTutorRepository } from "@/infrastructure/ai-tutor/pg-ai-tutor.repository";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";

export interface AiTutorRuntimeContainer {
  readonly env: AppEnv;
  readonly aiTutorService: AiTutorService;
  readonly isProductionHttps: boolean;
}

/**
 * Composição hexagonal do módulo `ai-tutor` + cofre criptografado de integrações (ADR-0004 & ADR-0009).
 */
export function createAiTutorContainer(
  rawEnv: Readonly<Record<string, string | undefined>> = process.env,
  options?: { readonly requestOrigin?: string | null },
): Result<AiTutorRuntimeContainer, AppError> {
  const envResult = parseEnv(rawEnv);
  if (!envResult.ok) return envResult;

  const env = envResult.data;
  if (!env.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.unavailable"));
  }

  const secretsResult = resolveCryptoSecrets(env);
  if (!secretsResult.ok) return secretsResult;

  const isProductionHttps = env.NODE_ENV === "production" && env.APP_URL.startsWith("https://");
  const allowLocalDemoFallback = !isProductionHttps;
  const effectiveAppUrl = resolveEffectiveAppUrl(env.APP_URL, options?.requestOrigin);

  const repo = new PgAiTutorRepository(env.DATABASE_URL);
  const cipher = new AesSecretCipherAdapter(secretsResult.data);
  const aiPort = new MultiProviderAiAdapter({ appUrl: effectiveAppUrl });

  const aiTutorService = new AiTutorService({
    repo,
    aiPort,
    cipher,
    clock: new SystemClockAdapter(),
    allowLocalDemoFallback,
    envApiKeys: {
      GEMINI: env.GEMINI_API_KEY,
      OPENAI: env.OPENAI_API_KEY,
      OPENROUTER: env.OPENROUTER_API_KEY,
      ANTHROPIC: env.ANTHROPIC_API_KEY,
    },
    geminiBaseUrl: env.GEMINI_API_BASE_URL,
  });

  return ok(
    Object.freeze({
      env,
      aiTutorService,
      isProductionHttps,
    }),
  );
}
