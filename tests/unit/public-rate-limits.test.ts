import { describe, expect, it } from "vitest";
import {
  buildRateLimitKey,
  enforcePublicRateLimit,
  PUBLIC_RATE_LIMITS,
  type RateLimitRule,
} from "@/application/security/public-rate-limits";
import type { RateLimiterPort } from "@/domain/ports/security.ports";

function createLimiter(result: { readonly allowed: boolean; readonly retryAfterSeconds: number }): {
  readonly limiter: RateLimiterPort;
  readonly calls: Parameters<RateLimiterPort["checkAndConsume"]>[0][];
} {
  const calls: Parameters<RateLimiterPort["checkAndConsume"]>[0][] = [];
  const limiter: RateLimiterPort = {
    checkAndConsume: async (input) => {
      calls.push(input);
      return result;
    },
    reset: async () => undefined,
  };
  return { limiter, calls };
}

const RULE: RateLimitRule = {
  namespace: "demo-endpoint",
  maxAttempts: 7,
  windowMs: 60_000,
  lockoutMs: 30_000,
};

const NOW = new Date("2026-12-27T12:00:00.000Z");

describe("Rate limit compartilhado dos endpoints públicos (juliapontes#40)", () => {
  it("consome a tentativa no RateLimiterPort com a política da regra e o relógio informado", async () => {
    const { limiter, calls } = createLimiter({ allowed: true, retryAfterSeconds: 0 });

    const result = await enforcePublicRateLimit(limiter, {
      rule: RULE,
      subject: { clientIp: "203.0.113.7" },
      now: NOW,
    });

    expect(result.ok).toBe(true);
    expect(calls).toEqual([
      {
        key: "demo-endpoint:ip:203.0.113.7",
        maxAttempts: 7,
        windowMs: 60_000,
        lockoutMs: 30_000,
        now: NOW,
      },
    ]);
  });

  it("converte bloqueio do limitador em 429 RATE_LIMITED com retryAfterSeconds e messageKey existente", async () => {
    const { limiter } = createLimiter({ allowed: false, retryAfterSeconds: 240 });

    const result = await enforcePublicRateLimit(limiter, {
      rule: RULE,
      subject: { clientIp: "203.0.113.7" },
      now: NOW,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("RATE_LIMITED");
      expect(result.error.httpStatus).toBe(429);
      expect(result.error.messageKey).toBe("auth.errors.rateLimited");
      expect(result.error.details).toEqual({ retryAfterSeconds: 240 });
    }
  });

  it("prioriza a chave por usuário autenticado e cai para o IP quando anônimo ou sem IP", () => {
    expect(buildRateLimitKey(RULE, { userId: "user-1", clientIp: "203.0.113.7" })).toBe(
      "demo-endpoint:user:user-1",
    );
    expect(buildRateLimitKey(RULE, { userId: null, clientIp: "203.0.113.7" })).toBe(
      "demo-endpoint:ip:203.0.113.7",
    );
    expect(buildRateLimitKey(RULE, {})).toBe("demo-endpoint:ip:unknown");
    expect(buildRateLimitKey(RULE, { userId: "  ", clientIp: "  " })).toBe("demo-endpoint:ip:unknown");
  });

  it("define regra própria e namespace único para cada endpoint listado na issue", () => {
    expect(Object.keys(PUBLIC_RATE_LIMITS).sort()).toEqual([
      "assessmentStart",
      "assessmentSubmit",
      "certificateVerify",
      "checkoutPreview",
      "freeResourceDownload",
      "newsletterConfirm",
      "newsletterSubscribe",
      "newsletterUnsubscribe",
      "privacyConsent",
      "publicMedia",
    ]);

    expect(PUBLIC_RATE_LIMITS).toMatchObject({
      checkoutPreview: { namespace: "checkout-preview" },
      assessmentStart: { namespace: "assessment-start-daily" },
      assessmentSubmit: { namespace: "assessment-submit-daily" },
      certificateVerify: { namespace: "certificate-verify" },
      freeResourceDownload: { namespace: "free-resource-download" },
      newsletterConfirm: { namespace: "newsletter-confirm" },
      newsletterSubscribe: { namespace: "newsletter-subscribe" },
      newsletterUnsubscribe: { namespace: "newsletter-unsubscribe" },
      publicMedia: { namespace: "public-media" },
      privacyConsent: { namespace: "privacy-consent" },
    });

    const namespaces = Object.values(PUBLIC_RATE_LIMITS).map((rule) => rule.namespace);
    expect(new Set(namespaces).size).toBe(namespaces.length);

    for (const rule of Object.values(PUBLIC_RATE_LIMITS)) {
      expect(rule.maxAttempts).toBeGreaterThan(0);
      expect(rule.windowMs).toBeGreaterThanOrEqual(60_000);
      expect(rule.lockoutMs).toBeGreaterThan(0);
    }
  });

  it("limita tentativas de avaliação por usuário/dia com janela de 24h", () => {
    for (const rule of [PUBLIC_RATE_LIMITS.assessmentStart, PUBLIC_RATE_LIMITS.assessmentSubmit]) {
      expect(rule.windowMs).toBe(24 * 60 * 60 * 1000);
      expect(rule.lockoutMs).toBe(24 * 60 * 60 * 1000);
      expect(rule.maxAttempts).toBeLessThanOrEqual(20);
    }
  });

  it("mantém o teto de mídia pública compatível com uma página com várias imagens", () => {
    expect(PUBLIC_RATE_LIMITS.publicMedia.maxAttempts).toBeGreaterThanOrEqual(120);
    expect(PUBLIC_RATE_LIMITS.publicMedia.windowMs).toBeLessThanOrEqual(60_000);
  });
});
