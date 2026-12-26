import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { ContentService } from "@/application/content/content.service";
import { ok } from "@/domain/shared/result";
import { PgContentRepository } from "@/infrastructure/content/pg-content.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { consentRecords, contactMessages } from "@/infrastructure/db/schema";
import { seedInitialContent } from "@/infrastructure/db/seed-content";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("Integração PostgreSQL — Módulo content & Consentimento (Fase 4)", () => {
  const testEmail = `contact-int-${Date.now()}@juliapontes.test`;
  const testIp = `203.0.113.${Math.floor(Math.random() * 200) + 10}`;

  beforeAll(async () => {
    if (databaseUrl) {
      await seedInitialContent(databaseUrl);
    }
  });

  afterAll(async () => {
    if (databaseUrl) {
      const { db } = getDb(databaseUrl);
      await db.delete(contactMessages).where(eq(contactMessages.email, testEmail));
      const cipher = new AesSecretCipherAdapter({
        encryptionKey: "integration-content-enc-key-min-32-chars",
        sessionSecret: "integration-content-sess-key-min-32-chars",
      });
      // Remove eventual registro de consentimento anônimo de teste
      const rows = await db.select().from(consentRecords);
      for (const r of rows) {
        if (r.userId === null && r.consentTokenHash && r.policyVersion === "2026-01" && r.locale === "it" && r.analyticsAccepted === false && r.marketingAccepted === false && r.externalMediaAccepted === false) {
          void cipher;
          await db.delete(consentRecords).where(eq(consentRecords.id, r.id));
        }
      }
    }
    await closeDb();
  });

  it("consulta blog bilíngue com fallback PT→IT, aplica access_gate e grava contato/consentimento", async () => {
    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "integration-content-enc-key-min-32-chars",
      sessionSecret: "integration-content-sess-key-min-32-chars",
    });
    const service = new ContentService({
      repo: new PgContentRepository(databaseUrl!),
      storage: new CloudflareR2StorageAdapter({
        accountId: undefined,
        accessKeyId: undefined,
        secretAccessKey: undefined,
        bucket: undefined,
        isProductionHttps: false,
      }),
      botProtection: { verifyToken: async () => ok(undefined) },
      rateLimiter: new PgRateLimiterAdapter(databaseUrl!, cipher),
      cipher,
      clock: { now: () => new Date() },
    });

    const postsPt = await service.listBlogPosts({ locale: "pt" });
    expect(postsPt.length).toBeGreaterThanOrEqual(3);

    // Artigo publicado apenas em PT deve abrir em IT com isFallback=true
    const fallbackArticle = await service.getBlogPostBySlug(
      "o-ritmo-da-leitura-no-aprendizado-de-linguas",
      "it",
    );
    expect(fallbackArticle).not.toBeNull();
    expect(fallbackArticle?.isFallback).toBe(true);
    expect(fallbackArticle?.resolvedLocale).toBe("pt");

    // Área gratuita: recurso PUBLIC baixa PDF válido; recurso FREE_ACCOUNT bloqueia visitante
    const resources = await service.listFreeResources({ locale: "pt" });
    const publicPdf = resources.find((r) => r.accessGate === "PUBLIC" && r.hasDownloadableFile);
    const gatedPdf = resources.find((r) => r.accessGate === "FREE_ACCOUNT" && r.hasDownloadableFile);
    expect(publicPdf).toBeDefined();
    expect(gatedPdf).toBeDefined();

    const dlPublic = await service.downloadFreeResource(publicPdf!.id, "pt", null);
    expect(dlPublic.ok).toBe(true);
    if (dlPublic.ok && dlPublic.data.kind === "buffer") {
      expect(dlPublic.data.bytes.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    }

    const dlGated = await service.downloadFreeResource(gatedPdf!.id, "pt", null);
    expect(dlGated.ok).toBe(false);
    if (!dlGated.ok) expect(dlGated.error.code).toBe("UNAUTHORIZED");

    // Contato e consentimento persistem no PostgreSQL
    const contactRes = await service.submitContactMessage(
      {
        name: "Teste Integração",
        email: testEmail,
        locale: "pt",
        subject: "Dúvida sobre turmas",
        message: "Mensagem de teste de integração do formulário de contato.",
      },
      { clientIp: testIp, userAgent: "VitestInt" },
    );
    expect(contactRes.ok).toBe(true);

    const consentRes = await service.recordCookieConsent(
      { locale: "it", externalMedia: false, analytics: false, marketing: false },
      null,
      { clientIp: testIp, userAgent: "VitestInt" },
    );
    expect(consentRes.ok).toBe(true);
  });
});
