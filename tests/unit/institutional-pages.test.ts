import { describe, expect, it } from "vitest";
import { ContentService } from "@/application/content/content.service";
import type { ContentRepositoryPort } from "@/domain/ports/content.ports";
import { ok } from "@/domain/shared/result";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";

const NOW = new Date("2026-12-28T12:00:00.000Z");

const PAGE = {
  slug: "imprensa",
  status: "PUBLISHED" as const,
  title: "Imprensa",
  summary: "Materiais e contatos para jornalistas.",
  richContent: { type: "doc", content: [] },
  seoTitle: "Imprensa — Júlia Pontes",
  seoDescription: "Fale com a assessoria.",
  updatedAt: NOW,
};

function makeRepo(overrides: Partial<ContentRepositoryPort> = {}): ContentRepositoryPort {
  return {
    listPublishedBlogPosts: async () => [],
    findPublishedBlogPostBySlug: async () => null,
    listPublishedBlogSitemapEntries: async () => [],
    listPublishedFreeResources: async () => [],
    findFreeResourceForDownload: async () => null,
    incrementFreeResourceDownloadCount: async () => {},
    getPublicSiteSettings: async () => ({
      whatsappEnabled: false,
      whatsappNumber: null,
      whatsappMessagePt: "",
      whatsappMessageIt: "",
      contactEmail: "contato@juliapontes.com.br",
    }),
    saveContactMessage: async () => {},
    appendConsentRecord: async () => {},
    getPublishedInstitutionalPage: async () => null,
    listPublishedInstitutionalPageSlugs: async () => [],
    ...overrides,
  };
}

function makeService(repo: ContentRepositoryPort): ContentService {
  return new ContentService({
    repo,
    storage: {
      resolveFileDownload: async () =>
        ok({
          kind: "buffer" as const,
          bytes: Buffer.from(""),
          contentType: "application/pdf",
          fileName: "x.pdf",
        }),
      readObjectBytes: async () => ok(new Uint8Array()),
      putObjectBytes: async () => ok(undefined),
    },
    botProtection: { verifyToken: async () => ok(undefined) },
    rateLimiter: {
      checkAndConsume: async () => ({ allowed: true, retryAfterSeconds: 0 }),
      reset: async () => {},
    },
    cipher: new AesSecretCipherAdapter({
      encryptionKey: "unit-content-encryption-key-min-32-chars",
      sessionSecret: "unit-content-session-secret-min-32-chars",
    }),
    clock: { now: () => NOW },
  });
}

describe("Páginas institucionais — leitura pública (item 2 do PO)", () => {
  it("normaliza o slug, delega ao repositório e devolve null para slug vazio ou longo demais", async () => {
    const calls: Array<{ readonly locale: string; readonly slug: string }> = [];
    const service = makeService(
      makeRepo({
        getPublishedInstitutionalPage: async (locale, slug) => {
          calls.push({ locale, slug });
          return slug === "imprensa" ? PAGE : null;
        },
      }),
    );

    const found = await service.getPublishedInstitutionalPage("it", "  imprensa  ");
    expect(found?.title).toBe("Imprensa");
    expect(found?.seoTitle).toBe("Imprensa — Júlia Pontes");
    expect(calls).toEqual([{ locale: "it", slug: "imprensa" }]);

    expect(await service.getPublishedInstitutionalPage("pt", "nao-existe")).toBeNull();
    expect(await service.getPublishedInstitutionalPage("pt", "   ")).toBeNull();
    expect(await service.getPublishedInstitutionalPage("pt", "x".repeat(101))).toBeNull();
    expect(calls).toHaveLength(2);
  });

  it("listPublishedInstitutionalPageSlugs delega ao repositório", async () => {
    const service = makeService(
      makeRepo({ listPublishedInstitutionalPageSlugs: async () => ["imprensa", "sobre"] }),
    );
    await expect(service.listPublishedInstitutionalPageSlugs()).resolves.toEqual([
      "imprensa",
      "sobre",
    ]);
  });
});
