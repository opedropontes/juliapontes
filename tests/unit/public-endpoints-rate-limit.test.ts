import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_RATE_LIMITS } from "@/application/security/public-rate-limits";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  checkAndConsume: vi.fn(),
  reset: vi.fn(),
  previewCheckout: vi.fn(),
  startAssessment: vi.fn(),
  submitAssessment: vi.fn(),
  verifyPublicCertificate: vi.fn(),
  downloadFreeResource: vi.fn(),
  recordCookieConsent: vi.fn(),
  cookieGet: vi.fn(),
  resolveSession: vi.fn(),
  getServerSessionActor: vi.fn(),
}));

const rateLimiter = { checkAndConsume: mocks.checkAndConsume, reset: mocks.reset };

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => mocks.cookieGet(name),
  })),
}));

vi.mock("@/infrastructure/bootstrap/identity.container", () => ({
  createIdentityContainer: () => ({
    ok: true,
    data: {
      isProductionHttps: false,
      identityService: { resolveSession: mocks.resolveSession },
    },
  }),
}));

vi.mock("@/infrastructure/bootstrap/billing.container", () => ({
  createCatalogBillingContainer: () => ({
    ok: true,
    data: {
      catalogBillingService: { previewCheckout: mocks.previewCheckout },
      rateLimiter,
    },
  }),
}));

vi.mock("@/infrastructure/bootstrap/assessments.container", () => ({
  createAssessmentsContainer: () => ({
    ok: true,
    data: {
      assessmentsService: {
        startAssessment: mocks.startAssessment,
        submitAssessment: mocks.submitAssessment,
      },
      rateLimiter,
    },
  }),
}));

vi.mock("@/infrastructure/bootstrap/lms.container", () => ({
  createLmsContainer: () => ({
    ok: true,
    data: {
      lmsService: { verifyPublicCertificate: mocks.verifyPublicCertificate },
      rateLimiter,
    },
  }),
}));

vi.mock("@/infrastructure/bootstrap/content.container", () => ({
  createContentContainer: () => ({
    ok: true,
    data: {
      contentService: {
        downloadFreeResource: mocks.downloadFreeResource,
        recordCookieConsent: mocks.recordCookieConsent,
      },
      rateLimiter,
    },
  }),
}));

vi.mock("@/infrastructure/http/auth-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/http/auth-http")>();
  return { ...actual, getServerSessionActor: mocks.getServerSessionActor };
});

import { POST as checkoutPreviewPost } from "@/app/api/checkout/preview/route";
import { POST as assessmentStartPost } from "@/app/api/assessments/[assessmentId]/start/route";
import { POST as assessmentSubmitPost } from "@/app/api/assessments/[assessmentId]/submit/route";
import { GET as certificateVerifyGet } from "@/app/api/certificates/verify/[verificationCode]/route";
import { GET as freeDownloadGet } from "@/app/api/free-resources/[id]/download/route";
import { POST as privacyConsentPost } from "@/app/api/privacy/consent/route";

const PRODUCT_ID = "123e4567-e89b-42d3-a456-426614174000";
const ASSESSMENT_ID = "123e4567-e89b-42d3-a456-426614174001";
const RESOURCE_ID = "01950200-0000-7000-8000-000000000002";
const VERIFICATION_CODE = "JP-2026-ABC123";
const SESSION_TOKEN = "t".repeat(32);

const ACTOR = {
  sessionId: "sess-1",
  twoFactorEnabled: false,
  twoFactorVerifiedAt: null,
  user: {
    id: "01950000-0000-7000-8000-0000000000aa",
    name: "Aluno Teste",
    email: "aluno@juliapontes.test",
    role: "STUDENT",
    preferredLocale: "pt",
    anonymizedAt: null,
  },
} as unknown as AuthenticatedActor;

const ASSESSMENT_CONTEXT = { params: Promise.resolve({ assessmentId: ASSESSMENT_ID }) };

function jsonPost(path: string, body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function authenticateContentSession(): void {
  mocks.cookieGet.mockReturnValue({ value: SESSION_TOKEN });
  mocks.resolveSession.mockResolvedValue(ACTOR);
}

function authenticateRouteSession(): void {
  mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: ACTOR });
}

beforeEach(() => {
  mocks.checkAndConsume.mockReset().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  mocks.reset.mockReset();
  mocks.previewCheckout.mockReset().mockResolvedValue(
    ok({
      product: {
        id: PRODUCT_ID,
        slug: "italiano-a1",
        title: "Italiano A1",
        productType: "RECORDED_COURSE",
        billingInterval: "ONE_TIME",
      },
      cohort: null,
      pricing: { maxInstallments: 1, acceptedPaymentMethods: ["PIX"], pixDiscountPct: 0 },
    }),
  );
  mocks.startAssessment.mockReset().mockResolvedValue(
    ok({
      attemptId: null,
      assessmentId: ASSESSMENT_ID,
      kind: "QUIZ",
      contextMode: "FREE_AREA",
      titlePt: "Simulado",
      titleIt: null,
      descriptionPt: null,
      descriptionIt: null,
      passingScorePct: 70,
      questions: [],
    }),
  );
  mocks.submitAssessment.mockReset().mockResolvedValue(
    ok({
      attemptId: null,
      objectiveScorePct: 100,
      passed: true,
      totalObjective: 0,
      correctObjective: 0,
      hasEssayQuestions: false,
      essayMode: "SELF_ASSESSMENT",
      results: [],
    }),
  );
  mocks.verifyPublicCertificate.mockReset().mockResolvedValue(
    ok({
      valid: true,
      verificationCode: VERIFICATION_CODE,
      studentName: "Aluno Teste",
      courseTitle: "Italiano A1",
      workloadHours: 10,
      issuedAt: new Date("2026-12-01T00:00:00.000Z"),
      issuer: "Júlia Pontes",
    }),
  );
  mocks.downloadFreeResource.mockReset().mockResolvedValue(
    ok({
      kind: "bytes",
      bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      contentType: "application/pdf",
      fileName: "guia.pdf",
    }),
  );
  mocks.recordCookieConsent.mockReset().mockResolvedValue(
    ok({
      policyVersion: "2026-01",
      decidedAtUtc: "2026-12-27T12:00:00.000Z",
      categories: { necessary: true, externalMedia: false, analytics: false, marketing: false },
    }),
  );
  mocks.cookieGet.mockReset().mockReturnValue(undefined);
  mocks.resolveSession.mockReset().mockResolvedValue(null);
  mocks.getServerSessionActor.mockReset().mockResolvedValue({ container: null, actor: null });
});

describe("Rate limit nos endpoints públicos (juliapontes#40)", () => {
  describe("POST /api/checkout/preview", () => {
    it("usa chave por usuário autenticado quando há sessão", async () => {
      authenticateRouteSession();

      const response = await checkoutPreviewPost(
        jsonPost("/api/checkout/preview", { productId: PRODUCT_ID }, { "cf-connecting-ip": "203.0.113.20" }),
      );

      expect(response.status).toBe(200);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith({
        key: `checkout-preview:user:${ACTOR.user.id}`,
        maxAttempts: PUBLIC_RATE_LIMITS.checkoutPreview.maxAttempts,
        windowMs: PUBLIC_RATE_LIMITS.checkoutPreview.windowMs,
        lockoutMs: PUBLIC_RATE_LIMITS.checkoutPreview.lockoutMs,
        now: expect.any(Date),
      });
      expect(mocks.previewCheckout).toHaveBeenCalledTimes(1);
    });

    it("usa chave por IP quando anônimo", async () => {
      const response = await checkoutPreviewPost(
        jsonPost("/api/checkout/preview", { productId: PRODUCT_ID }, { "cf-connecting-ip": "203.0.113.21" }),
      );

      expect(response.status).toBe(200);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith(
        expect.objectContaining({ key: "checkout-preview:ip:203.0.113.21" }),
      );
    });

    it("bloqueado responde 429 RATE_LIMITED com Retry-After e não chama o serviço", async () => {
      mocks.checkAndConsume.mockResolvedValue({ allowed: false, retryAfterSeconds: 120 });

      const response = await checkoutPreviewPost(
        jsonPost("/api/checkout/preview", { productId: PRODUCT_ID }, { "cf-connecting-ip": "203.0.113.22" }),
      );

      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("120");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({
        error: {
          code: "RATE_LIMITED",
          messageKey: "auth.errors.rateLimited",
          details: { retryAfterSeconds: 120 },
        },
      });
      expect(mocks.previewCheckout).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/assessments/[assessmentId]/start", () => {
    it("aplica o limite diário por usuário (janela de 24h)", async () => {
      authenticateRouteSession();

      const response = await assessmentStartPost(
        jsonPost(`/api/assessments/${ASSESSMENT_ID}/start`, {}, { "cf-connecting-ip": "203.0.113.23" }),
        ASSESSMENT_CONTEXT,
      );

      expect(response.status).toBe(200);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith({
        key: `assessment-start-daily:user:${ACTOR.user.id}`,
        maxAttempts: PUBLIC_RATE_LIMITS.assessmentStart.maxAttempts,
        windowMs: 24 * 60 * 60 * 1000,
        lockoutMs: PUBLIC_RATE_LIMITS.assessmentStart.lockoutMs,
        now: expect.any(Date),
      });
      expect(mocks.startAssessment).toHaveBeenCalledTimes(1);
    });

    it("anônimo usa o IP como chave", async () => {
      const response = await assessmentStartPost(
        jsonPost(`/api/assessments/${ASSESSMENT_ID}/start`, {}, { "cf-connecting-ip": "203.0.113.24" }),
        ASSESSMENT_CONTEXT,
      );

      expect(response.status).toBe(200);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith(
        expect.objectContaining({ key: "assessment-start-daily:ip:203.0.113.24" }),
      );
    });

    it("bloqueado responde 429 com Retry-After e não inicia a tentativa", async () => {
      authenticateRouteSession();
      mocks.checkAndConsume.mockResolvedValue({ allowed: false, retryAfterSeconds: 3600 });

      const response = await assessmentStartPost(
        jsonPost(`/api/assessments/${ASSESSMENT_ID}/start`, {}, { "cf-connecting-ip": "203.0.113.25" }),
        ASSESSMENT_CONTEXT,
      );

      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("3600");
      expect(await response.json()).toEqual({
        error: {
          code: "RATE_LIMITED",
          messageKey: "auth.errors.rateLimited",
          details: { retryAfterSeconds: 3600 },
        },
      });
      expect(mocks.startAssessment).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/assessments/[assessmentId]/submit", () => {
    it("aplica o limite diário por usuário (janela de 24h)", async () => {
      authenticateRouteSession();

      const response = await assessmentSubmitPost(
        jsonPost(
          `/api/assessments/${ASSESSMENT_ID}/submit`,
          { answers: {} },
          { "cf-connecting-ip": "203.0.113.26" },
        ),
        ASSESSMENT_CONTEXT,
      );

      expect(response.status).toBe(200);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith({
        key: `assessment-submit-daily:user:${ACTOR.user.id}`,
        maxAttempts: PUBLIC_RATE_LIMITS.assessmentSubmit.maxAttempts,
        windowMs: 24 * 60 * 60 * 1000,
        lockoutMs: PUBLIC_RATE_LIMITS.assessmentSubmit.lockoutMs,
        now: expect.any(Date),
      });
      expect(mocks.submitAssessment).toHaveBeenCalledTimes(1);
    });

    it("bloqueado responde 429 com Retry-After e não envia respostas", async () => {
      authenticateRouteSession();
      mocks.checkAndConsume.mockResolvedValue({ allowed: false, retryAfterSeconds: 86400 });

      const response = await assessmentSubmitPost(
        jsonPost(
          `/api/assessments/${ASSESSMENT_ID}/submit`,
          { answers: {} },
          { "cf-connecting-ip": "203.0.113.27" },
        ),
        ASSESSMENT_CONTEXT,
      );

      expect(response.status).toBe(429);
      expect(await response.json()).toEqual({
        error: {
          code: "RATE_LIMITED",
          messageKey: "auth.errors.rateLimited",
          details: { retryAfterSeconds: 86400 },
        },
      });
      expect(mocks.submitAssessment).not.toHaveBeenCalled();
    });
  });

  describe("GET /api/certificates/verify/[verificationCode]", () => {
    it("aplica o rate limit por IP e depois verifica o certificado", async () => {
      const response = await certificateVerifyGet(
        new NextRequest(`http://localhost/api/certificates/verify/${VERIFICATION_CODE}`, {
          headers: { "cf-connecting-ip": "203.0.113.30" },
        }),
        { params: Promise.resolve({ verificationCode: VERIFICATION_CODE }) },
      );

      expect(response.status).toBe(200);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith({
        key: "certificate-verify:ip:203.0.113.30",
        maxAttempts: PUBLIC_RATE_LIMITS.certificateVerify.maxAttempts,
        windowMs: PUBLIC_RATE_LIMITS.certificateVerify.windowMs,
        lockoutMs: PUBLIC_RATE_LIMITS.certificateVerify.lockoutMs,
        now: expect.any(Date),
      });
      expect(mocks.verifyPublicCertificate).toHaveBeenCalledWith(VERIFICATION_CODE);
    });

    it("bloqueado responde 429 sem consultar o certificado", async () => {
      mocks.checkAndConsume.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });

      const response = await certificateVerifyGet(
        new NextRequest(`http://localhost/api/certificates/verify/${VERIFICATION_CODE}`, {
          headers: { "cf-connecting-ip": "203.0.113.31" },
        }),
        { params: Promise.resolve({ verificationCode: VERIFICATION_CODE }) },
      );

      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("60");
      expect(mocks.verifyPublicCertificate).not.toHaveBeenCalled();
    });
  });

  describe("GET /api/free-resources/[id]/download", () => {
    const routeContext = { params: Promise.resolve({ id: RESOURCE_ID }) };

    it("autenticado usa a chave por usuário", async () => {
      authenticateContentSession();

      const response = await freeDownloadGet(
        new NextRequest(`http://localhost/api/free-resources/${RESOURCE_ID}/download?locale=pt`, {
          headers: { "cf-connecting-ip": "203.0.113.40" },
        }),
        routeContext,
      );

      expect(response.status).toBe(200);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith({
        key: `free-resource-download:user:${ACTOR.user.id}`,
        maxAttempts: PUBLIC_RATE_LIMITS.freeResourceDownload.maxAttempts,
        windowMs: PUBLIC_RATE_LIMITS.freeResourceDownload.windowMs,
        lockoutMs: PUBLIC_RATE_LIMITS.freeResourceDownload.lockoutMs,
        now: expect.any(Date),
      });
      expect(mocks.downloadFreeResource).toHaveBeenCalledWith(RESOURCE_ID, "pt", ACTOR);
    });

    it("anônimo usa a chave por IP", async () => {
      const response = await freeDownloadGet(
        new NextRequest(`http://localhost/api/free-resources/${RESOURCE_ID}/download?locale=pt`, {
          headers: { "cf-connecting-ip": "203.0.113.41" },
        }),
        routeContext,
      );

      expect(response.status).toBe(200);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith(
        expect.objectContaining({ key: "free-resource-download:ip:203.0.113.41" }),
      );
      expect(mocks.downloadFreeResource).toHaveBeenCalledWith(RESOURCE_ID, "pt", null);
    });

    it("bloqueado responde 429 sem iniciar o download", async () => {
      mocks.checkAndConsume.mockResolvedValue({ allowed: false, retryAfterSeconds: 900 });

      const response = await freeDownloadGet(
        new NextRequest(`http://localhost/api/free-resources/${RESOURCE_ID}/download?locale=pt`, {
          headers: { "cf-connecting-ip": "203.0.113.42" },
        }),
        routeContext,
      );

      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("900");
      expect(mocks.downloadFreeResource).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/privacy/consent", () => {
    it("autenticado usa a chave por usuário e mantém o IP no contexto de auditoria", async () => {
      authenticateContentSession();

      const response = await privacyConsentPost(
        jsonPost(
          "/api/privacy/consent",
          { locale: "pt", externalMedia: false },
          { "cf-connecting-ip": "203.0.113.50" },
        ),
      );

      expect(response.status).toBe(200);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith({
        key: `privacy-consent:user:${ACTOR.user.id}`,
        maxAttempts: PUBLIC_RATE_LIMITS.privacyConsent.maxAttempts,
        windowMs: PUBLIC_RATE_LIMITS.privacyConsent.windowMs,
        lockoutMs: PUBLIC_RATE_LIMITS.privacyConsent.lockoutMs,
        now: expect.any(Date),
      });
      expect(mocks.recordCookieConsent).toHaveBeenCalledWith(
        { locale: "pt", externalMedia: false, analytics: false, marketing: false },
        ACTOR,
        { clientIp: "203.0.113.50", userAgent: null },
      );
    });

    it("anônimo usa a chave por IP", async () => {
      const response = await privacyConsentPost(
        jsonPost(
          "/api/privacy/consent",
          { locale: "pt", externalMedia: true },
          { "cf-connecting-ip": "203.0.113.51" },
        ),
      );

      expect(response.status).toBe(200);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith(
        expect.objectContaining({ key: "privacy-consent:ip:203.0.113.51" }),
      );
    });

    it("bloqueado responde 429 sem gravar consentimento nem definir cookie", async () => {
      mocks.checkAndConsume.mockResolvedValue({ allowed: false, retryAfterSeconds: 300 });

      const response = await privacyConsentPost(
        jsonPost(
          "/api/privacy/consent",
          { locale: "pt", externalMedia: false },
          { "cf-connecting-ip": "203.0.113.52" },
        ),
      );

      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("300");
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(mocks.recordCookieConsent).not.toHaveBeenCalled();
    });
  });
});
