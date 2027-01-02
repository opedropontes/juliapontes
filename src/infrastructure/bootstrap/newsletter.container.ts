import { parseEnv, resolveCryptoSecrets } from "@/application/env";
import { NewsletterService } from "@/application/newsletter/newsletter.service";
import type { RateLimiterPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { ResendEmailAdapter } from "@/infrastructure/email/resend-email.adapter";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { PgNewsletterRepository } from "@/infrastructure/newsletter/pg-newsletter.repository";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";

/** Container de composição da newsletter (serviço + repositório + rate limiter público). */
export interface NewsletterContainer {
  readonly newsletterService: NewsletterService;
  readonly rateLimiter: RateLimiterPort;
}

/**
 * Monta o `NewsletterService` com repositório PostgreSQL, relógio do sistema, provedor de
 * e-mail (Resend; em dev local sem chave o link de confirmação vai para o log) e segredo
 * HMAC derivado de `SESSION_SECRET` (`resolveCryptoSecrets`).
 *
 * @param rawEnv Variáveis de ambiente (padrão `process.env`).
 * @returns Container pronto ou `INTERNAL_ERROR`/`VALIDATION_ERROR` quando o ambiente está incompleto.
 * @throws Propaga erro do PostgreSQL ao construir o repositório (não conecta aqui).
 * @example
 * const container = createNewsletterContainer();
 * if (container.ok) await container.data.newsletterService.subscribe({ email: "a@b.co", locale: "pt" });
 */
export function createNewsletterContainer(
  rawEnv: Readonly<Record<string, string | undefined>> = process.env,
): Result<NewsletterContainer, AppError> {
  const envRes = parseEnv(rawEnv);
  if (!envRes.ok) return envRes;

  const env = envRes.data;
  if (!env.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));
  }

  const secretsRes = resolveCryptoSecrets(env);
  if (!secretsRes.ok) return secretsRes;

  const isProductionHttps = env.NODE_ENV === "production" && env.APP_URL.startsWith("https://");
  const cipher = new AesSecretCipherAdapter(secretsRes.data);
  const rateLimiter = new PgRateLimiterAdapter(env.DATABASE_URL, cipher);
  const emailProvider = new ResendEmailAdapter({
    apiKey: env.RESEND_API_KEY,
    fromAddress: env.EMAIL_FROM,
    isProductionHttps,
  });
  const newsletterService = new NewsletterService({
    repo: new PgNewsletterRepository(env.DATABASE_URL),
    clock: new SystemClockAdapter(),
    emailProvider,
    tokenSecret: secretsRes.data.sessionSecret,
    appUrl: env.APP_URL,
    audit: new PgAdminRepository(env.DATABASE_URL),
  });

  return ok(Object.freeze({ newsletterService, rateLimiter }));
}
