import { describe, expect, it, vi } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { UpsertInstitutionalPageInput } from "@/application/contracts/admin.contracts";
import { ContentService } from "@/application/content/content.service";
import { DEFAULT_UI_THEME } from "@/domain/content/theme";
import type { AdminInstitutionalPageRecord } from "@/domain/admin/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AdminRepositoryPort } from "@/domain/ports/admin.ports";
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
    getUiTheme: async () => DEFAULT_UI_THEME,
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
    listVisibleNavigationItems: async () => [],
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

const RECORD: AdminInstitutionalPageRecord = {
  id: "01950300-0000-7000-8000-000000000501",
  slug: "imprensa",
  status: "PUBLISHED",
  createdAt: "2026-12-28T12:00:00.000Z",
  updatedAt: "2026-12-28T12:00:00.000Z",
  deletedAt: null,
  translations: {
    pt: {
      title: "Imprensa",
      summary: "Materiais e contatos para jornalistas.",
      richContent: null,
      seoTitle: null,
      seoDescription: null,
    },
  },
};

function makeActor(
  role: AuthenticatedActor["user"]["role"],
  twoFactorVerified = true,
): AuthenticatedActor {
  return {
    sessionId: "01950000-0000-7000-8000-000000000010",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: twoFactorVerified ? NOW : null,
    user: {
      id: "01950000-0000-7000-8000-000000000011",
      name: "Júlia Pontes",
      email: "julia@juliapontes.test",
      passwordHash: "hash",
      emailVerifiedAt: NOW,
      role,
      preferredLocale: "pt",
      phone: null,
      birthDate: null,
      guardianName: null,
      guardianEmail: null,
      guardianConsentAt: null,
      acceptedTermsAt: NOW,
      marketingConsentAt: null,
      anonymizedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
  };
}

function setupAdmin() {
  const listInstitutionalPages = vi.fn().mockResolvedValue({
    items: [RECORD],
    total: 1,
    page: 1,
    pageSize: 10,
  });
  const upsertInstitutionalPage = vi.fn().mockResolvedValue(ok(RECORD));
  const deleteInstitutionalPage = vi.fn().mockResolvedValue(true);
  const restoreInstitutionalPage = vi.fn().mockResolvedValue(true);
  const appendAuditLog = vi.fn().mockResolvedValue(undefined);
  const repo = {
    listInstitutionalPages,
    upsertInstitutionalPage,
    deleteInstitutionalPage,
    restoreInstitutionalPage,
    appendAuditLog,
  } as unknown as AdminRepositoryPort;
  const service = new AdminService({
    repo,
    storage: {} as never,
    optimizer: {} as never,
    stockMedia: {} as never,
    cipher: { hmacHex: () => "ip-hash" } as never,
    clock: { now: () => NOW },
    envMediaKeys: {},
    resendConfigured: false,
  });
  return {
    service,
    listInstitutionalPages,
    upsertInstitutionalPage,
    deleteInstitutionalPage,
    restoreInstitutionalPage,
    appendAuditLog,
  };
}

const CTX = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest" };

describe("AdminService — páginas institucionais (item 2 do PO)", () => {
  it("exige content:manage_pages: EDITOR acessa, ADMIN exige 2FA e STUDENT é negado", async () => {
    const { service, listInstitutionalPages } = setupAdmin();

    const student = await service.listInstitutionalPages(makeActor("STUDENT"));
    expect(student.ok).toBe(false);
    if (!student.ok) expect(student.error.code).toBe("FORBIDDEN");

    const adminNo2fa = await service.listInstitutionalPages(makeActor("ADMIN", false));
    expect(adminNo2fa.ok).toBe(false);
    if (!adminNo2fa.ok) expect(adminNo2fa.error.code).toBe("TWO_FACTOR_REQUIRED");

    expect(listInstitutionalPages).not.toHaveBeenCalled();

    const editor = await service.listInstitutionalPages(makeActor("EDITOR"), {
      search: "imprensa",
      page: 2,
      pageSize: 20,
      includeDeleted: true,
    });
    expect(editor.ok).toBe(true);
    if (editor.ok) expect(editor.data.total).toBe(1);
    expect(listInstitutionalPages).toHaveBeenCalledWith({
      search: "imprensa",
      page: 2,
      pageSize: 20,
      includeDeleted: true,
    });

    expect((await service.listInstitutionalPages(makeActor("ADMIN"))).ok).toBe(true);
  });

  it("cria página com id gerado, normaliza SEO vazio para null e audita INSTITUTIONAL_PAGE_CREATED", async () => {
    const { service, upsertInstitutionalPage, appendAuditLog } = setupAdmin();
    const input: UpsertInstitutionalPageInput = {
      slug: "imprensa",
      status: "PUBLISHED",
      pt: {
        title: "  Imprensa  ",
        summary: "  Materiais e contatos para jornalistas.  ",
        richContent: { type: "doc", content: [{ type: "paragraph" }] },
        seoTitle: "   ",
        seoDescription: null,
      },
    };

    const res = await service.upsertInstitutionalPage(makeActor("EDITOR"), input, CTX);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.id).toBe(RECORD.id);

    expect(upsertInstitutionalPage).toHaveBeenCalledTimes(1);
    const arg = upsertInstitutionalPage.mock.calls[0]![0] as {
      readonly id: string;
      readonly slug: string;
      readonly status: string;
      readonly now: Date;
      readonly pt?: { readonly title: string; readonly summary: string; readonly seoTitle: string | null; readonly seoDescription: string | null; readonly richContent: unknown };
      readonly it?: unknown;
    };
    expect(arg.id).toMatch(/^[0-9a-f-]{36}$/u);
    expect(arg.slug).toBe("imprensa");
    expect(arg.status).toBe("PUBLISHED");
    expect(arg.now).toBe(NOW);
    expect(arg.it).toBeUndefined();
    expect(arg.pt).toMatchObject({
      title: "Imprensa",
      summary: "Materiais e contatos para jornalistas.",
      seoTitle: null,
      seoDescription: null,
      richContent: { type: "doc", content: [{ type: "paragraph" }] },
    });

    expect(appendAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "INSTITUTIONAL_PAGE_CREATED",
        resourceType: "institutional_page",
        resourceId: RECORD.id,
        actorUserId: makeActor("EDITOR").user.id,
        metadataSafe: { status: "PUBLISHED", slug: "imprensa" },
      }),
    );
  });

  it("atualiza página existente com INSTITUTIONAL_PAGE_UPDATED e não audita quando o repositório falha", async () => {
    const { service, upsertInstitutionalPage, appendAuditLog } = setupAdmin();
    const actor = makeActor("ADMIN");

    const updated = await service.upsertInstitutionalPage(
      actor,
      { id: RECORD.id, slug: "imprensa", status: "DRAFT", it: { title: "Stampa", summary: "Materiali per i giornalisti." } },
      CTX,
    );
    expect(updated.ok).toBe(true);
    expect(upsertInstitutionalPage.mock.calls[0]![0]).toMatchObject({ id: RECORD.id, status: "DRAFT" });
    expect(appendAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "INSTITUTIONAL_PAGE_UPDATED", resourceId: RECORD.id }),
    );

    appendAuditLog.mockClear();
    upsertInstitutionalPage.mockResolvedValueOnce({
      ok: false,
      error: { code: "VALIDATION_ERROR", httpStatus: 409, messageKey: "adminStudio.errors.slugAlreadyExists", details: {} },
    });
    const conflict = await service.upsertInstitutionalPage(
      actor,
      {
        slug: "imprensa",
        status: "DRAFT",
        pt: { title: "Imprensa", summary: "Resumo com mais de dez caracteres." },
      },
      CTX,
    );
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.error.httpStatus).toBe(409);
    expect(appendAuditLog).not.toHaveBeenCalled();
  });

  it("exclui (soft delete) e restaura com auditoria; id inválido ou inexistente retorna 404", async () => {
    const { service, deleteInstitutionalPage, restoreInstitutionalPage, appendAuditLog } = setupAdmin();
    const editor = makeActor("EDITOR");

    expect((await service.deleteInstitutionalPage(editor, RECORD.id, CTX)).ok).toBe(true);
    expect(deleteInstitutionalPage).toHaveBeenCalledWith(RECORD.id, NOW);
    expect(appendAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "INSTITUTIONAL_PAGE_DELETED", resourceId: RECORD.id }),
    );

    expect((await service.restoreInstitutionalPage(editor, RECORD.id, CTX)).ok).toBe(true);
    expect(restoreInstitutionalPage).toHaveBeenCalledWith(RECORD.id, NOW);
    expect(appendAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "INSTITUTIONAL_PAGE_RESTORED", resourceId: RECORD.id }),
    );

    appendAuditLog.mockClear();
    const invalid = await service.deleteInstitutionalPage(editor, "nao-e-uuid", CTX);
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error.httpStatus).toBe(404);
    expect(deleteInstitutionalPage).toHaveBeenCalledTimes(1);

    deleteInstitutionalPage.mockResolvedValueOnce(false);
    const missing = await service.deleteInstitutionalPage(editor, RECORD.id, CTX);
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.code).toBe("NOT_FOUND");
    expect(appendAuditLog).not.toHaveBeenCalled();

    restoreInstitutionalPage.mockResolvedValueOnce(false);
    const missingRestore = await service.restoreInstitutionalPage(editor, RECORD.id, CTX);
    expect(missingRestore.ok).toBe(false);
    if (!missingRestore.ok) expect(missingRestore.error.code).toBe("NOT_FOUND");
    expect(appendAuditLog).not.toHaveBeenCalled();
  });
});
