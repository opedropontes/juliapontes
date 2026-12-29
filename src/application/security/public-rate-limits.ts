import type { RateLimiterPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

/**
 * Política de rate limit aplicada a um endpoint público (janela fixa + bloqueio).
 */
export interface RateLimitRule {
  /** Namespace estável que prefixa a chave no `RateLimiterPort` (evita colisão entre endpoints). */
  readonly namespace: string;
  /** Máximo de tentativas permitidas dentro da janela. */
  readonly maxAttempts: number;
  /** Duração da janela de contagem em milissegundos. */
  readonly windowMs: number;
  /** Tempo de bloqueio aplicado após exceder `maxAttempts`, em milissegundos. */
  readonly lockoutMs: number;
}

/**
 * Identidade usada na chave do rate limit: usuário autenticado quando disponível,
 * senão o IP do cliente (nunca armazenado em claro — o adaptador aplica HMAC).
 */
export interface RateLimitSubject {
  readonly userId?: string | null;
  readonly clientIp?: string | null;
}

/**
 * Regras únicas dos endpoints públicos listados na issue #40.
 * - Limites de avaliação (`assessmentStart`/`assessmentSubmit`) são diários (janela de 24h) por usuário/IP;
 * - A mídia pública aceita rajadas de uma página com várias imagens (240 req/min por IP).
 */
export const PUBLIC_RATE_LIMITS = Object.freeze({
  checkoutPreview: Object.freeze({
    namespace: "checkout-preview",
    maxAttempts: 30,
    windowMs: 10 * 60_000,
    lockoutMs: 5 * 60_000,
  }),
  assessmentStart: Object.freeze({
    namespace: "assessment-start-daily",
    maxAttempts: 20,
    windowMs: 24 * 60 * 60_000,
    lockoutMs: 24 * 60 * 60_000,
  }),
  assessmentSubmit: Object.freeze({
    namespace: "assessment-submit-daily",
    maxAttempts: 20,
    windowMs: 24 * 60 * 60_000,
    lockoutMs: 24 * 60 * 60_000,
  }),
  certificateVerify: Object.freeze({
    namespace: "certificate-verify",
    maxAttempts: 30,
    windowMs: 60_000,
    lockoutMs: 5 * 60_000,
  }),
  freeResourceDownload: Object.freeze({
    namespace: "free-resource-download",
    maxAttempts: 30,
    windowMs: 15 * 60_000,
    lockoutMs: 15 * 60_000,
  }),
  publicMedia: Object.freeze({
    namespace: "public-media",
    maxAttempts: 240,
    windowMs: 60_000,
    lockoutMs: 60_000,
  }),
  privacyConsent: Object.freeze({
    namespace: "privacy-consent",
    maxAttempts: 20,
    windowMs: 15 * 60_000,
    lockoutMs: 15 * 60_000,
  }),
  newsletterSubscribe: Object.freeze({
    namespace: "newsletter-subscribe",
    maxAttempts: 10,
    windowMs: 15 * 60_000,
    lockoutMs: 15 * 60_000,
  }),
  newsletterConfirm: Object.freeze({
    namespace: "newsletter-confirm",
    maxAttempts: 30,
    windowMs: 60_000,
    lockoutMs: 5 * 60_000,
  }),
  newsletterUnsubscribe: Object.freeze({
    namespace: "newsletter-unsubscribe",
    maxAttempts: 20,
    windowMs: 15 * 60_000,
    lockoutMs: 15 * 60_000,
  }),
} satisfies Readonly<Record<string, RateLimitRule>>);

/**
 * Monta a chave canônica do rate limit (`<namespace>:user:<id>` ou `<namespace>:ip:<ip>`).
 *
 * @param rule Regra do endpoint (fornece o namespace).
 * @param subject Usuário autenticado e/ou IP do cliente.
 * @returns Chave determinística; espaços em branco são ignorados e IP ausente vira `unknown`.
 * @example
 * buildRateLimitKey(PUBLIC_RATE_LIMITS.publicMedia, { clientIp: "203.0.113.7" });
 * // => "public-media:ip:203.0.113.7"
 */
export function buildRateLimitKey(rule: RateLimitRule, subject: RateLimitSubject): string {
  const userId = subject.userId?.trim();
  if (userId) return `${rule.namespace}:user:${userId}`;
  const clientIp = subject.clientIp?.trim() || "unknown";
  return `${rule.namespace}:ip:${clientIp}`;
}

/**
 * Consome uma tentativa no `RateLimiterPort` e converte bloqueio em `429 RATE_LIMITED`
 * (com `details.retryAfterSeconds`, que o envelope HTTP transforma em header `Retry-After`).
 *
 * @param rateLimiter Adaptador de rate limit (PostgreSQL em produção).
 * @param input Regra do endpoint, identidade (usuário/IP) e relógio opcional.
 * @returns `ok(undefined)` quando permitido; `err(AppError)` `RATE_LIMITED` quando bloqueado.
 * @throws Nada — falhas do banco propagam como exceção para o envelope da rota.
 * @example
 * const res = await enforcePublicRateLimit(container.rateLimiter, {
 *   rule: PUBLIC_RATE_LIMITS.publicMedia,
 *   subject: { clientIp: extractRequestContext(request).clientIp },
 * });
 * if (!res.ok) return errorToJsonResponse(res.error);
 */
export async function enforcePublicRateLimit(
  rateLimiter: RateLimiterPort,
  input: {
    readonly rule: RateLimitRule;
    readonly subject: RateLimitSubject;
    readonly now?: Date;
  },
): Promise<Result<void, AppError>> {
  const result = await rateLimiter.checkAndConsume({
    key: buildRateLimitKey(input.rule, input.subject),
    maxAttempts: input.rule.maxAttempts,
    windowMs: input.rule.windowMs,
    lockoutMs: input.rule.lockoutMs,
    now: input.now ?? new Date(),
  });

  if (result.allowed) return ok(undefined);

  return err(
    createAppError("RATE_LIMITED", 429, "auth.errors.rateLimited", {
      retryAfterSeconds: result.retryAfterSeconds,
    }),
  );
}
