import { z } from "zod";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().min(1).optional(),
);

/**
 * Contrato Schema-First das variáveis de ambiente da aplicação.
 * Valida fronteiras externas de configuração antes de iniciar conexões.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  DATABASE_URL: z
    .string()
    .min(1)
    .refine(
      (value) => value.startsWith("postgres://") || value.startsWith("postgresql://"),
      "DATABASE_URL deve usar o protocolo postgres:// ou postgresql://",
    )
    .optional(),
  WORKER_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1000).max(300_000).default(15_000),
  WORKER_HEARTBEAT_MAX_AGE_MS: z.coerce.number().int().min(5000).max(600_000).default(60_000),
  WORKER_RECONCILIATION_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(60_000)
    .max(86_400_000)
    .default(21_600_000),
  WORKER_RAG_INDEX_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(5_000)
    .max(3_600_000)
    .default(30_000),
  WORKER_OUTBOX_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(2_000)
    .max(300_000)
    .default(10_000),
  WORKER_RETENTION_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(60_000)
    .max(86_400_000)
    .default(3_600_000),
  SESSION_SECRET: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(32).optional(),
  ),
  ENCRYPTION_KEY: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(32).optional(),
  ),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  ADMIN_2FA_ISSUER: z.string().min(1).max(64).default("Julia Pontes"),
  GOOGLE_CLIENT_ID: optionalNonEmptyString,
  GOOGLE_CLIENT_SECRET: optionalNonEmptyString,
  GOOGLE_CALENDAR_ID: optionalNonEmptyString,
  GOOGLE_CALENDAR_REFRESH_TOKEN: optionalNonEmptyString,
  ZOOM_ACCOUNT_ID: optionalNonEmptyString,
  ZOOM_CLIENT_ID: optionalNonEmptyString,
  ZOOM_CLIENT_SECRET: optionalNonEmptyString,
  BOOKING_DEFAULT_MEETING_PROVIDER: z.enum(["ZOOM", "GOOGLE_MEET"]).default("ZOOM"),
  BOOKING_RESCHEDULE_MIN_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  BOOKING_MIN_LEAD_HOURS: z.coerce.number().int().min(1).max(72).default(6),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalNonEmptyString,
  CLOUDFLARE_TURNSTILE_SECRET_KEY: optionalNonEmptyString,
  RESEND_API_KEY: optionalNonEmptyString,
  EMAIL_FROM: z.string().min(3).default("Júlia Pontes <noreply@juliapontes.com.br>"),
  R2_ACCOUNT_ID: optionalNonEmptyString,
  R2_ACCESS_KEY_ID: optionalNonEmptyString,
  R2_SECRET_ACCESS_KEY: optionalNonEmptyString,
  R2_ASSETS_BUCKET: optionalNonEmptyString,
  ASAAS_API_KEY: optionalNonEmptyString,
  ASAAS_API_BASE_URL: z.string().url().default("https://api-sandbox.asaas.com/v3"),
  ASAAS_WEBHOOK_TOKEN: optionalNonEmptyString,
  GEMINI_API_KEY: optionalNonEmptyString,
  GEMINI_API_BASE_URL: z
    .string()
    .url()
    .default("https://generativelanguage.googleapis.com/v1beta"),
  OPENAI_API_KEY: optionalNonEmptyString,
  OPENROUTER_API_KEY: optionalNonEmptyString,
  ANTHROPIC_API_KEY: optionalNonEmptyString,
  UNSPLASH_ACCESS_KEY: optionalNonEmptyString,
  PEXELS_API_KEY: optionalNonEmptyString,
  PIXABAY_API_KEY: optionalNonEmptyString,
});

/**
 * Tipo imutável inferido do esquema de ambiente validado.
 */
export type AppEnv = Readonly<z.infer<typeof envSchema>>;

/**
 * Valida explicitamente um mapa de variáveis de ambiente retornando `Result`.
 */
export function parseEnv(
  raw: Readonly<Record<string, string | undefined>>,
): Result<AppEnv, AppError> {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    return err(
      createAppError("VALIDATION_ERROR", 500, "errors.invalidEnv", {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      }),
    );
  }

  return ok(Object.freeze(parsed.data));
}

const DEV_FALLBACK_SESSION_SECRET = "dev_only_session_secret_never_use_in_production_000000";
const DEV_FALLBACK_ENCRYPTION_KEY = "dev_only_encryption_key_never_use_in_production_000000";

function isLocalLoopbackHttp(appUrl: string): boolean {
  try {
    const parsed = new URL(appUrl);
    return (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

/**
 * Resolve a URL base efetiva para links transacionais (verificação de e-mail, redefinição de senha,
 * OAuth e sandbox):
 * - Em produção (qualquer `APP_URL` fora de loopback HTTP), retorna SEMPRE `configuredAppUrl`
 *   (imune a Host Header Injection / Reset Link Poisoning);
 * - Em ambiente local (`http://localhost:*` ou `http://127.0.0.1:*`), acompanha automaticamente
 *   a porta real onde o servidor Next.js subiu (ex.: `:3001`, `:3100`) se `requestOrigin` também
 *   for um loopback HTTP local válido.
 */
export function resolveEffectiveAppUrl(
  configuredAppUrl: string,
  requestOrigin?: string | null,
): string {
  const canonical = configuredAppUrl.replace(/\/+$/u, "");
  if (!requestOrigin || !isLocalLoopbackHttp(canonical) || !isLocalLoopbackHttp(requestOrigin)) {
    return canonical;
  }

  return new URL(requestOrigin).origin;
}

/**
 * Resolve segredos criptográficos em tempo de execução falhando fechado (`err`) em produção
 * real (qualquer ambiente `production` fora de loopback HTTP local) se estiverem ausentes
 * ou usando valores padrão de desenvolvimento.
 */
export function resolveCryptoSecrets(
  env: AppEnv,
): Result<{ readonly sessionSecret: string; readonly encryptionKey: string }, AppError> {
  const enforceStrictProd = env.NODE_ENV === "production" && !isLocalLoopbackHttp(env.APP_URL);
  const sessionSecret =
    env.SESSION_SECRET ?? (enforceStrictProd ? undefined : DEV_FALLBACK_SESSION_SECRET);
  const encryptionKey =
    env.ENCRYPTION_KEY ?? (enforceStrictProd ? undefined : DEV_FALLBACK_ENCRYPTION_KEY);

  if (!sessionSecret || !encryptionKey) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));
  }

  if (
    enforceStrictProd &&
    (sessionSecret.startsWith("dev_only_") || encryptionKey.startsWith("dev_only_"))
  ) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));
  }

  return ok(Object.freeze({ sessionSecret, encryptionKey }));
}
