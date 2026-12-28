import { describe, expect, it } from "vitest";
import { ContentService } from "@/application/content/content.service";
import { DEFAULT_UI_THEME } from "@/domain/content/theme";
import {
  COOKIE_CONSENT_MAX_AGE_SECONDS,
  COOKIE_CONSENT_POLICY_VERSION,
  createConsentDecision,
  parseConsentCookie,
  serializeConsentCookie,
  shouldShowConsentBanner,
} from "@/domain/content/consent";
import { selectTranslationWithFallback } from "@/domain/content/locale-fallback";
import type { ContentRepositoryPort, ObjectStoragePort } from "@/domain/ports/content.ports";
import type { BotProtectionPort, RateLimiterPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok } from "@/domain/shared/result";
import { YouTubeVideoAdapter } from "@/infrastructure/content/youtube-video.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";

describe("Domínio de conteúdo, fallback bilíngue e consentimento ANPD/Garante (Fase 4)", () => {
  it("seleciona tradução exata ou aplica fallback transparente preservando idioma original", () => {
    const ptOnly = [{ locale: "pt" as const, title: "Crônica" }];
    const inPt = selectTranslationWithFallback(ptOnly, "pt");
    expect(inPt?.isFallback).toBe(false);
    expect(inPt?.resolvedLocale).toBe("pt");

    const inIt = selectTranslationWithFallback(ptOnly, "it");
    expect(inIt?.isFallback).toBe(true);
    expect(inIt?.resolvedLocale).toBe("pt");
    expect(inIt?.translation.title).toBe("Crônica");

    expect(selectTranslationWithFallback([], "pt")).toBeNull();
  });

  it("serializa/interpreta cookie de consentimento com retenção de 6 meses e reavaliação em nova versão", () => {
    const t0 = new Date("2026-12-26T10:00:00.000Z");
    const decision = createConsentDecision(
      { externalMedia: false, analytics: false, marketing: false },
      t0,
    );
    const raw = serializeConsentCookie(decision);
    const parsed = parseConsentCookie(raw);

    expect(parsed).not.toBeNull();
    expect(parsed?.policyVersion).toBe(COOKIE_CONSENT_POLICY_VERSION);
    expect(parsed?.categories.necessary).toBe(true);
    expect(parsed?.categories.externalMedia).toBe(false);

    // Dentro de 6 meses: banner não deve reaparecer
    expect(shouldShowConsentBanner(parsed, new Date(t0.getTime() + 60 * 24 * 60 * 60 * 1000))).toBe(
      false,
    );

    // Após 6 meses (180 dias + 1s): banner volta a aparecer
    expect(
      shouldShowConsentBanner(
        parsed,
        new Date(t0.getTime() + (COOKIE_CONSENT_MAX_AGE_SECONDS + 1) * 1000),
      ),
    ).toBe(true);

    // Política antiga exige novo consentimento
    expect(
      shouldShowConsentBanner({ ...decision, policyVersion: "2025-01" }, t0),
    ).toBe(true);

    expect(parseConsentCookie("malformed{json")).toBeNull();
  });

  it("YouTubeVideoAdapter valida ID estritamente e usa youtube-nocookie.com", () => {
    const adapter = new YouTubeVideoAdapter();
    const valid = adapter.buildPrivacyEmbedUrl("YOUTUBE", "M7lc1UVf-VE");
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data).toContain("https://www.youtube-nocookie.com/embed/M7lc1UVf-VE");
    }

    expect(adapter.buildPrivacyEmbedUrl("YOUTUBE", "bad/id?<script>").ok).toBe(false);
    expect(adapter.buildPrivacyEmbedUrl("BUNNY_STREAM", "M7lc1UVf-VE").ok).toBe(false);
  });

  it("ContentService aplica access_gate PUBLIC vs FREE_ACCOUNT e rate limit no contato", async () => {
    const incremented: string[] = [];
    const savedContacts: string[] = [];

    const repo: ContentRepositoryPort = {
      listPublishedBlogPosts: async () => [],
      findPublishedBlogPostBySlug: async () => null,
      listPublishedBlogSitemapEntries: async () => [],
      listPublishedFreeResources: async () => [],
      findFreeResourceForDownload: async (id) => {
        if (id === "01950200-0000-7000-8000-000000000002") {
          return {
            id,
            accessGate: "PUBLIC",
            r2ObjectKey: "free/public.pdf",
            downloadFileName: "public.pdf",
            title: "Guia Público",
          };
        }
        if (id === "01950200-0000-7000-8000-000000000003") {
          return {
            id,
            accessGate: "FREE_ACCOUNT",
            r2ObjectKey: "free/gated.pdf",
            downloadFileName: "gated.pdf",
            title: "Caderno Conta Gratuita",
          };
        }
        return null;
      },
      incrementFreeResourceDownloadCount: async (id) => {
        incremented.push(id);
      },
      getUiTheme: async () => DEFAULT_UI_THEME,
      getPublicSiteSettings: async () => ({
        whatsappEnabled: false,
        whatsappNumber: null,
        whatsappMessagePt: "",
        whatsappMessageIt: "",
        contactEmail: "contato@juliapontes.com.br",
      }),
      saveContactMessage: async (msg) => {
        savedContacts.push(msg.id);
      },
      appendConsentRecord: async () => {},
      getPublishedInstitutionalPage: async () => null,
      listPublishedInstitutionalPageSlugs: async () => [],
      listVisibleNavigationItems: async () => [],
    };

    const storage: ObjectStoragePort = {
      resolveFileDownload: async ({ fileName }) =>
        ok({ kind: "buffer", bytes: Buffer.from("%PDF-1.4"), contentType: "application/pdf", fileName }),
      readObjectBytes: async () => ok(new Uint8Array(Buffer.from("%PDF-1.4"))),
      putObjectBytes: async () => ok(undefined),
    };

    let contactCount = 0;
    const rateLimiter: RateLimiterPort = {
      checkAndConsume: async ({ maxAttempts }) => {
        contactCount += 1;
        return contactCount > maxAttempts
          ? { allowed: false, retryAfterSeconds: 900 }
          : { allowed: true, retryAfterSeconds: 0 };
      },
      reset: async () => {},
    };

    const botOk: BotProtectionPort = { verifyToken: async () => ok(undefined) };
    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "unit-content-encryption-key-min-32-chars",
      sessionSecret: "unit-content-session-secret-min-32-chars",
    });

    const service = new ContentService({
      repo,
      storage,
      botProtection: botOk,
      rateLimiter,
      cipher,
      clock: { now: () => new Date("2026-12-26T12:00:00.000Z") },
    });

    // PUBLIC funciona sem login
    const pub = await service.downloadFreeResource(
      "01950200-0000-7000-8000-000000000002",
      "pt",
      null,
    );
    expect(pub.ok).toBe(true);
    expect(incremented).toHaveLength(1);

    // FREE_ACCOUNT bloqueia visitante anônimo
    const gatedAnon = await service.downloadFreeResource(
      "01950200-0000-7000-8000-000000000003",
      "pt",
      null,
    );
    expect(gatedAnon.ok).toBe(false);
    if (!gatedAnon.ok) {
      expect(gatedAnon.error.code).toBe("UNAUTHORIZED");
      expect(gatedAnon.error.httpStatus).toBe(401);
    }

    // Contato aceita e aplica rate limit após 5 envios
    for (let i = 0; i < 5; i += 1) {
      const sent = await service.submitContactMessage(
        {
          name: "Aluno",
          email: "aluno@exemplo.com",
          locale: "pt",
          subject: "Aulas particulares",
          message: "Gostaria de informações sobre horários.",
        },
        { clientIp: "198.51.100.1", userAgent: "Vitest" },
      );
      expect(sent.ok).toBe(true);
    }
    expect(savedContacts).toHaveLength(5);

    const rateBlocked = await service.submitContactMessage(
      {
        name: "Aluno",
        email: "aluno@exemplo.com",
        locale: "pt",
        subject: "Spam",
        message: "Mensagem acima do limite permitido.",
      },
      { clientIp: "198.51.100.1", userAgent: "Vitest" },
    );
    expect(rateBlocked.ok).toBe(false);
    if (!rateBlocked.ok) expect(rateBlocked.error.code).toBe("RATE_LIMITED");

    // Bot check falhando bloqueia contato
    const botFailService = new ContentService({
      repo,
      storage,
      botProtection: {
        verifyToken: async () =>
          err(createAppError("BOT_CHECK_FAILED", 403, "auth.errors.botCheckFailed")),
      },
      rateLimiter: { checkAndConsume: async () => ({ allowed: true, retryAfterSeconds: 0 }), reset: async () => {} },
      cipher,
      clock: { now: () => new Date() },
    });
    const botRejected = await botFailService.submitContactMessage(
      {
        name: "Bot",
        email: "bot@exemplo.com",
        locale: "pt",
        subject: "Teste",
        message: "Mensagem enviada sem Turnstile válido.",
      },
      { clientIp: "198.51.100.2", userAgent: "Bot" },
    );
    expect(botRejected.ok).toBe(false);
    if (!botRejected.ok) expect(botRejected.error.code).toBe("BOT_CHECK_FAILED");
  });
});
