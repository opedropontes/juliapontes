import { z } from "zod";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().min(1).optional(),
);

const DEFAULT_ASAAS_SANDBOX_BASE_URL = "https://api-sandbox.asaas.com/v3";

const envFields = {
  /** Ambiente de execução (`development` | `test` | `production`). */
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** URL pública canônica da aplicação (links transacionais, OAuth, sitemap e robots). */
  APP_URL: z.string().url().default("http://localhost:3000"),
  /** Nível de log declarado no contrato de ambiente (`debug` | `info` | `warn` | `error`; padrão `info`). */
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  /** Token exigido por `GET /api/metrics` e pelo `/metrics` do worker (`Authorization: Bearer <token>` ou `?token=`); ausente/vazio → ambos respondem 401 (fail closed). */
  METRICS_TOKEN: optionalNonEmptyString,
  /** Porta HTTP interna do `/metrics` do worker (`0` desliga o servidor; 1–65535; padrão 9464; sem porta publicada no host). */
  WORKER_METRICS_PORT: z.coerce.number().int().min(0).max(65_535).default(9464),
  /** String de conexão PostgreSQL (`postgres://` ou `postgresql://`); obrigatória fora de `development`/`test` (fail-fast em `parseEnv`); ausente em dev/test: o worker não sobe e `GET /api/health` responde 503. */
  DATABASE_URL: z
    .string()
    .min(1)
    .refine(
      (value) => value.startsWith("postgres://") || value.startsWith("postgresql://"),
      "DATABASE_URL deve usar o protocolo postgres:// ou postgresql://",
    )
    .optional(),
  /** Intervalo (ms) entre gravações de heartbeat do worker (1000–300000; padrão 15000). */
  WORKER_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1000).max(300_000).default(15_000),
  /** Idade máxima (ms) do heartbeat do worker para `GET /api/health` considerá-lo vivo (5000–600000; padrão 60000). */
  WORKER_HEARTBEAT_MAX_AGE_MS: z.coerce.number().int().min(5000).max(600_000).default(60_000),
  /** Intervalo (ms) da reconciliação de pedidos pendentes no Asaas (60000–86400000; padrão 21600000 = 6 h). */
  WORKER_RECONCILIATION_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(60_000)
    .max(86_400_000)
    .default(21_600_000),
  /** Intervalo (ms) da indexação de documentos pendentes do Tutor IA (5000–3600000; padrão 30000). */
  WORKER_RAG_INDEX_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(5_000)
    .max(3_600_000)
    .default(30_000),
  /** Intervalo (ms) do processamento da fila `outbox_jobs` (2000–300000; padrão 10000). */
  WORKER_OUTBOX_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(2_000)
    .max(300_000)
    .default(10_000),
  /** Intervalo (ms) do expurgo de retenção LGPD (60000–86400000; padrão 3600000 = 1 h). */
  WORKER_RETENTION_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(60_000)
    .max(86_400_000)
    .default(3_600_000),
  /** Segredo da chave HMAC-SHA256 de tokens (mín. 32 caracteres; obrigatório em produção fora de loopback HTTP). */
  SESSION_SECRET: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(32).optional(),
  ),
  /** Chave AES-256-GCM dos segredos de integração (mín. 32 caracteres; obrigatória em produção fora de loopback HTTP). */
  ENCRYPTION_KEY: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(32).optional(),
  ),
  /** Validade da sessão em dias (1–90; padrão 14). */
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  /** Emissor exibido no app autenticador TOTP do admin (padrão `Julia Pontes`). */
  ADMIN_2FA_ISSUER: z.string().min(1).max(64).default("Julia Pontes"),
  /** Client ID do OAuth Google (login social e Google Calendar). */
  GOOGLE_CLIENT_ID: optionalNonEmptyString,
  /** Client secret do OAuth Google (login social e Google Calendar). */
  GOOGLE_CLIENT_SECRET: optionalNonEmptyString,
  /** ID do calendário Google usado pela agenda 1-a-1 (ex.: `primary`). */
  GOOGLE_CALENDAR_ID: optionalNonEmptyString,
  /** Refresh token do Google Calendar usado pela agenda 1-a-1. */
  GOOGLE_CALENDAR_REFRESH_TOKEN: optionalNonEmptyString,
  /** Account ID das credenciais Server-to-Server do Zoom (agenda 1-a-1). */
  ZOOM_ACCOUNT_ID: optionalNonEmptyString,
  /** Client ID das credenciais Server-to-Server do Zoom (agenda 1-a-1). */
  ZOOM_CLIENT_ID: optionalNonEmptyString,
  /** Client secret das credenciais Server-to-Server do Zoom (agenda 1-a-1). */
  ZOOM_CLIENT_SECRET: optionalNonEmptyString,
  /** Provedor de reunião padrão da agenda (`ZOOM` | `GOOGLE_MEET`; padrão `ZOOM`). */
  BOOKING_DEFAULT_MEETING_PROVIDER: z.enum(["ZOOM", "GOOGLE_MEET"]).default("ZOOM"),
  /** Antecedência mínima (h) para reagendar ou cancelar uma reserva (1–168; padrão 24). */
  BOOKING_RESCHEDULE_MIN_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  /** Antecedência mínima (h) para reservar um horário (1–72; padrão 6). */
  BOOKING_MIN_LEAD_HOURS: z.coerce.number().int().min(1).max(72).default(6),
  /** Site key do Cloudflare Turnstile exibida em /entrar, /cadastro, /contato e /redefinir-senha. */
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalNonEmptyString,
  /** Secret key do Cloudflare Turnstile (verificação no servidor). */
  CLOUDFLARE_TURNSTILE_SECRET_KEY: optionalNonEmptyString,
  /** Chave da API Resend para e-mail transacional (sem chave em dev local o link vai para o console; em produção HTTPS, 502). */
  RESEND_API_KEY: optionalNonEmptyString,
  /** Remetente dos e-mails transacionais (padrão `Júlia Pontes <noreply@juliapontes.com.br>`). */
  EMAIL_FROM: z.string().min(3).default("Júlia Pontes <noreply@juliapontes.com.br>"),
  /** Account ID do Cloudflare R2. */
  R2_ACCOUNT_ID: optionalNonEmptyString,
  /** Access key ID (S3-compatible) do Cloudflare R2. */
  R2_ACCESS_KEY_ID: optionalNonEmptyString,
  /** Secret access key (S3-compatible) do Cloudflare R2. */
  R2_SECRET_ACCESS_KEY: optionalNonEmptyString,
  /** Bucket do Cloudflare R2 para mídia, anexos, certificados e backups. */
  R2_ASSETS_BUCKET: optionalNonEmptyString,
  /** Chave da API Asaas (pagamentos em BRL); ausente em dev local HTTP: simulador sandbox. */
  ASAAS_API_KEY: optionalNonEmptyString,
  /** URL base da API Asaas (em `development`/`test`: padrão sandbox `https://api-sandbox.asaas.com/v3`; em produção: obrigatória e explícita, sem default sandbox). */
  ASAAS_API_BASE_URL: z.string().url().optional(),
  /** Token esperado no header `asaas-access-token` do webhook Asaas; vazio → `POST /api/webhooks/asaas` responde 401. */
  ASAAS_WEBHOOK_TOKEN: optionalNonEmptyString,
  /** Chave da Gemini API (Tutor IA); fallback de servidor quando o provedor não está configurado pela UI. */
  GEMINI_API_KEY: optionalNonEmptyString,
  /** URL base da Gemini API (somente servidor; padrão `https://generativelanguage.googleapis.com/v1beta`). */
  GEMINI_API_BASE_URL: z
    .string()
    .url()
    .default("https://generativelanguage.googleapis.com/v1beta"),
  /** Chave da OpenAI (Tutor IA); fallback de servidor quando o provedor não está configurado pela UI. */
  OPENAI_API_KEY: optionalNonEmptyString,
  /** Chave da OpenRouter (Tutor IA); fallback de servidor quando o provedor não está configurado pela UI. */
  OPENROUTER_API_KEY: optionalNonEmptyString,
  /** Chave da Anthropic (Tutor IA); fallback de servidor quando o provedor não está configurado pela UI. */
  ANTHROPIC_API_KEY: optionalNonEmptyString,
  /** Access key da Unsplash para busca no banco de mídia royalty-free. */
  UNSPLASH_ACCESS_KEY: optionalNonEmptyString,
  /** Chave da API Pexels para busca no banco de mídia royalty-free. */
  PEXELS_API_KEY: optionalNonEmptyString,
  /** Chave da API Pixabay para busca no banco de mídia royalty-free. */
  PIXABAY_API_KEY: optionalNonEmptyString,
} satisfies z.ZodRawShape;

/**
 * Chaves declaradas no contrato de ambiente (`envSchema`), na ordem do schema.
 * Usadas no teste de paridade de `.env.example` (juliapontes#63).
 */
export const envSchemaKeys: readonly string[] = Object.freeze(Object.keys(envFields));

/**
 * Contrato Schema-First das variáveis de ambiente da aplicação.
 * Valida fronteiras externas de configuração antes de iniciar conexões.
 *
 * Em produção (`NODE_ENV` fora de `development`/`test`) exige `DATABASE_URL` e
 * `ASAAS_API_BASE_URL` explícitas — sem default sandbox do Asaas — falhando fechado
 * em `parseEnv` em vez de subir sem banco ou apontando para o sandbox.
 */
export const envSchema = z
  .object(envFields)
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "development" || env.NODE_ENV === "test") return;
    if (!env.DATABASE_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "DATABASE_URL é obrigatória fora de development/test",
      });
    }
    if (!env.ASAAS_API_BASE_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["ASAAS_API_BASE_URL"],
        message:
          "ASAAS_API_BASE_URL é obrigatória em produção (defina explicitamente; ex.: https://api.asaas.com/v3)",
      });
    }
  })
  .transform((env) => ({
    ...env,
    /** URL base da API Asaas (em `development`/`test`: padrão sandbox `https://api-sandbox.asaas.com/v3`; em produção: obrigatória e explícita, sem default sandbox). */
    ASAAS_API_BASE_URL: env.ASAAS_API_BASE_URL ?? DEFAULT_ASAAS_SANDBOX_BASE_URL,
  }));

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
): Result<
  {
    /** Chave HMAC-SHA256 de tokens derivada de `SESSION_SECRET` (ou do fallback de desenvolvimento em loopback HTTP). */
    readonly sessionSecret: string;
    /** Chave AES-256-GCM derivada de `ENCRYPTION_KEY` (ou do fallback de desenvolvimento em loopback HTTP). */
    readonly encryptionKey: string;
  },
  AppError
> {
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
