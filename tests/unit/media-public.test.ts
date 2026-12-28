import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import { PUBLIC_RATE_LIMITS } from "@/application/security/public-rate-limits";
import type { MediaAssetRecord } from "@/domain/admin/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type {
  AdminRepositoryPort,
  ImageOptimizerPort,
  StockMediaProviderPort,
} from "@/domain/ports/admin.ports";
import type { ObjectStoragePort } from "@/domain/ports/content.ports";
import type { SecretCipherPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  createAdminContainer: vi.fn(),
  getPublicMediaAssetBytes: vi.fn(),
  getMediaAssetBytesForManager: vi.fn(),
  getServerSessionActor: vi.fn(),
  checkAndConsume: vi.fn(),
  reset: vi.fn(),
}));

vi.mock("@/infrastructure/bootstrap/admin.container", () => ({
  createAdminContainer: mocks.createAdminContainer,
}));

vi.mock("@/infrastructure/http/auth-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/http/auth-http")>();
  return { ...actual, getServerSessionActor: mocks.getServerSessionActor };
});

import { GET } from "@/app/api/media/[assetId]/route";

const ASSET_ID = "01950000-0000-7000-8000-000000000101";
const BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
const NOT_FOUND = createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

const EDITOR = {
  sessionId: "sess-editor",
  twoFactorEnabled: false,
  twoFactorVerifiedAt: null,
  user: {
    id: "01950000-0000-7000-8000-0000000000e1",
    name: "Editora",
    email: "editora@juliapontes.test",
    role: "EDITOR",
    preferredLocale: "pt",
    anonymizedAt: null,
  },
} as unknown as AuthenticatedActor;

const MANAGED_BYTES = {
  bytes: BYTES,
  mimeType: "image/webp",
  fileName: "foto.webp",
};

function mediaRequest(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://localhost/api/media/${ASSET_ID}`, {
    method: "GET",
    headers,
  });
}

const ROUTE_CONTEXT = { params: Promise.resolve({ assetId: ASSET_ID }) };

describe("GET /api/media/[assetId] — asset público com cache curto, rate limit e fallback de gestor (juliapontes#40)", () => {
  beforeEach(() => {
    mocks.createAdminContainer.mockReset();
    mocks.getPublicMediaAssetBytes.mockReset();
    mocks.getMediaAssetBytesForManager.mockReset();
    mocks.getServerSessionActor.mockReset().mockResolvedValue({ container: null, actor: null });
    mocks.checkAndConsume.mockReset().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mocks.reset.mockReset();

    mocks.createAdminContainer.mockReturnValue({
      ok: true,
      data: {
        adminService: {
          getPublicMediaAssetBytes: mocks.getPublicMediaAssetBytes,
          getMediaAssetBytesForManager: mocks.getMediaAssetBytesForManager,
        },
        rateLimiter: {
          checkAndConsume: mocks.checkAndConsume,
          reset: mocks.reset,
        },
      },
    });
  });

  it("serve asset público com Cache-Control curto e privado (nunca immutable de 1 ano)", async () => {
    mocks.getPublicMediaAssetBytes.mockResolvedValue(
      ok({ bytes: BYTES, mimeType: "image/webp", fileName: "foto.webp" }),
    );

    const response = await GET(mediaRequest({ "cf-connecting-ip": "203.0.113.10" }), ROUTE_CONTEXT);

    expect(response.status).toBe(200);
    const cacheControl = response.headers.get("cache-control") ?? "";
    expect(cacheControl).toBe("private, max-age=300");
    expect(cacheControl).not.toContain("immutable");
    expect(cacheControl).not.toContain("31536000");
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("accept-ranges")).toBe("bytes");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(BYTES);
  });

  it("SVG (logo/favicon) sai com CSP própria e nosniff, e imagens raster não recebem CSP", async () => {
    const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
    mocks.getPublicMediaAssetBytes.mockResolvedValue(
      ok({ bytes: svgBytes, mimeType: "image/svg+xml", fileName: "logo.svg" }),
    );

    const svgResponse = await GET(mediaRequest({ "cf-connecting-ip": "203.0.113.15" }), ROUTE_CONTEXT);

    expect(svgResponse.status).toBe(200);
    expect(svgResponse.headers.get("content-type")).toBe("image/svg+xml");
    expect(svgResponse.headers.get("content-security-policy")).toBe(
      "default-src 'none'; style-src 'unsafe-inline'",
    );
    expect(svgResponse.headers.get("x-content-type-options")).toBe("nosniff");

    mocks.getPublicMediaAssetBytes.mockResolvedValue(
      ok({ bytes: BYTES, mimeType: "image/webp", fileName: "foto.webp" }),
    );
    const rasterResponse = await GET(
      mediaRequest({ "cf-connecting-ip": "203.0.113.16" }),
      ROUTE_CONTEXT,
    );
    expect(rasterResponse.headers.get("content-security-policy")).toBeNull();
  });

  it("aplica o rate limit por IP antes de consultar o serviço", async () => {
    mocks.getPublicMediaAssetBytes.mockResolvedValue(
      ok({ bytes: BYTES, mimeType: "image/webp", fileName: "foto.webp" }),
    );

    await GET(mediaRequest({ "cf-connecting-ip": "203.0.113.10" }), ROUTE_CONTEXT);

    expect(mocks.checkAndConsume).toHaveBeenCalledTimes(1);
    expect(mocks.checkAndConsume).toHaveBeenCalledWith({
      key: "public-media:ip:203.0.113.10",
      maxAttempts: PUBLIC_RATE_LIMITS.publicMedia.maxAttempts,
      windowMs: PUBLIC_RATE_LIMITS.publicMedia.windowMs,
      lockoutMs: PUBLIC_RATE_LIMITS.publicMedia.lockoutMs,
      now: expect.any(Date),
    });
  });

  it("responde 429 RATE_LIMITED com Retry-After quando o limite é atingido, sem ler o asset", async () => {
    mocks.checkAndConsume.mockResolvedValue({ allowed: false, retryAfterSeconds: 90 });

    const response = await GET(mediaRequest({ "cf-connecting-ip": "203.0.113.11" }), ROUTE_CONTEXT);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("90");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      error: {
        code: "RATE_LIMITED",
        messageKey: "auth.errors.rateLimited",
        details: { retryAfterSeconds: 90 },
      },
    });
    expect(mocks.getPublicMediaAssetBytes).not.toHaveBeenCalled();
    expect(mocks.getMediaAssetBytesForManager).not.toHaveBeenCalled();
  });

  it("rejeita UUID inválido com 404 sem consumir rate limit nem chamar o container", async () => {
    const response = await GET(mediaRequest(), {
      params: Promise.resolve({ assetId: "nao-e-uuid" }),
    });

    expect(response.status).toBe(404);
    expect(mocks.createAdminContainer).not.toHaveBeenCalled();
    expect(mocks.checkAndConsume).not.toHaveBeenCalled();
  });

  it("asset soft-deleted ou não referenciado (404 do serviço público) responde 404 sem fallback quando anônimo", async () => {
    mocks.getPublicMediaAssetBytes.mockResolvedValue(err(NOT_FOUND));

    const response = await GET(mediaRequest({ "cf-connecting-ip": "203.0.113.12" }), ROUTE_CONTEXT);

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      error: { code: "NOT_FOUND", messageKey: "adminStudio.errors.notFound" },
    });
    expect(mocks.getServerSessionActor).not.toHaveBeenCalled();
    expect(mocks.getMediaAssetBytesForManager).not.toHaveBeenCalled();
  });

  it("com cookie de sessão e asset ainda não referenciado por conteúdo publicado, serve pelo fallback de gestor de mídia", async () => {
    mocks.getPublicMediaAssetBytes.mockResolvedValue(err(NOT_FOUND));
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: EDITOR });
    mocks.getMediaAssetBytesForManager.mockResolvedValue(ok(MANAGED_BYTES));

    const response = await GET(
      mediaRequest({ "cf-connecting-ip": "203.0.113.13", cookie: "jp_session=token-de-teste" }),
      ROUTE_CONTEXT,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, max-age=300");
    expect(mocks.getServerSessionActor).toHaveBeenCalledTimes(1);
    expect(mocks.getMediaAssetBytesForManager).toHaveBeenCalledWith(EDITOR, ASSET_ID);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(BYTES);
  });

  it("fallback de gestor negado mantém 404 (não vaza 401/403 para visitante com cookie de aluno)", async () => {
    mocks.getPublicMediaAssetBytes.mockResolvedValue(err(NOT_FOUND));
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: EDITOR });
    mocks.getMediaAssetBytesForManager.mockResolvedValue(
      err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden")),
    );

    const response = await GET(
      mediaRequest({ "cf-connecting-ip": "203.0.113.14", cookie: "jp_session=token-de-aluno" }),
      ROUTE_CONTEXT,
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: "NOT_FOUND", messageKey: "adminStudio.errors.notFound" },
    });
  });
});

describe("AdminService — mídia pública filtra soft-deleted e referência em conteúdo publicado (juliapontes#40)", () => {
  interface FakeRepo {
    findMediaAssetById: ReturnType<typeof vi.fn>;
    isMediaAssetReferencedByPublishedContent: ReturnType<typeof vi.fn>;
  }

  function makeAsset(overrides: Partial<MediaAssetRecord> = {}): MediaAssetRecord {
    return {
      id: ASSET_ID,
      kind: "IMAGE",
      sourceProvider: "UPLOAD",
      externalId: null,
      r2ObjectKey: "media/asset.webp",
      publicUrl: `/api/media/${ASSET_ID}`,
      fileName: "foto.webp",
      mimeType: "image/webp",
      fileSizeBytes: 1234,
      width: 800,
      height: 600,
      altPt: "Foto de teste",
      altIt: null,
      authorName: null,
      authorUrl: null,
      licenseLabel: "Acervo próprio Júlia Pontes",
      createdAt: "2026-12-20T10:00:00.000Z",
      deletedAt: null,
      ...overrides,
    };
  }

  function createService(
    repo: FakeRepo,
    storage: { readObjectBytes: ReturnType<typeof vi.fn> },
  ): AdminService {
    return new AdminService({
      repo: repo as unknown as AdminRepositoryPort,
      storage: storage as unknown as ObjectStoragePort,
      optimizer: {} as ImageOptimizerPort,
      stockMedia: {} as StockMediaProviderPort,
      cipher: {} as SecretCipherPort,
      clock: { now: () => new Date("2026-12-27T12:00:00.000Z") },
      envMediaKeys: {},
      resendConfigured: false,
    });
  }

  function createMocks(): {
    repo: FakeRepo;
    storage: { readObjectBytes: ReturnType<typeof vi.fn> };
  } {
    return {
      repo: {
        findMediaAssetById: vi.fn(),
        isMediaAssetReferencedByPublishedContent: vi.fn(),
      },
      storage: {
        readObjectBytes: vi.fn().mockResolvedValue(ok(BYTES)),
      },
    };
  }

  it("asset soft-deleted responde 404 sem consultar referência nem ler o arquivo", async () => {
    const { repo, storage } = createMocks();
    repo.findMediaAssetById.mockResolvedValue(makeAsset({ deletedAt: "2026-12-26T00:00:00.000Z" }));
    const service = createService(repo, storage);

    const res = await service.getPublicMediaAssetBytes(ASSET_ID);

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("NOT_FOUND");
      expect(res.error.httpStatus).toBe(404);
    }
    expect(repo.isMediaAssetReferencedByPublishedContent).not.toHaveBeenCalled();
    expect(storage.readObjectBytes).not.toHaveBeenCalled();
  });

  it("asset inexistente responde 404", async () => {
    const { repo, storage } = createMocks();
    repo.findMediaAssetById.mockResolvedValue(null);
    const service = createService(repo, storage);

    const res = await service.getPublicMediaAssetBytes(ASSET_ID);

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND");
    expect(storage.readObjectBytes).not.toHaveBeenCalled();
  });

  it("asset ativo sem referência em conteúdo publicado responde 404 (DRAFT não é servido publicamente)", async () => {
    const { repo, storage } = createMocks();
    repo.findMediaAssetById.mockResolvedValue(makeAsset());
    repo.isMediaAssetReferencedByPublishedContent.mockResolvedValue(false);
    const service = createService(repo, storage);

    const res = await service.getPublicMediaAssetBytes(ASSET_ID);

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.httpStatus).toBe(404);
    expect(repo.isMediaAssetReferencedByPublishedContent).toHaveBeenCalledWith(ASSET_ID);
    expect(storage.readObjectBytes).not.toHaveBeenCalled();
  });

  it("asset ativo referenciado por conteúdo publicado retorna bytes, MIME e nome do arquivo", async () => {
    const { repo, storage } = createMocks();
    repo.findMediaAssetById.mockResolvedValue(makeAsset());
    repo.isMediaAssetReferencedByPublishedContent.mockResolvedValue(true);
    const service = createService(repo, storage);

    const res = await service.getPublicMediaAssetBytes(ASSET_ID);

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual({ bytes: BYTES, mimeType: "image/webp", fileName: "foto.webp" });
    }
    expect(storage.readObjectBytes).toHaveBeenCalledWith({
      objectKey: "media/asset.webp",
      fallbackTitle: "Foto de teste",
    });
  });

  it("getMediaAssetBytesForManager exige permissão content:manage_media e nunca serve soft-deleted", async () => {
    const { repo, storage } = createMocks();
    repo.findMediaAssetById.mockResolvedValue(makeAsset());
    const service = createService(repo, storage);

    const anonymous = await service.getMediaAssetBytesForManager(null, ASSET_ID);
    expect(anonymous.ok).toBe(false);
    if (!anonymous.ok) expect(anonymous.error.code).toBe("UNAUTHORIZED");

    const student = {
      ...EDITOR,
      user: { ...EDITOR.user, role: "STUDENT" },
    } as unknown as AuthenticatedActor;
    const forbidden = await service.getMediaAssetBytesForManager(student, ASSET_ID);
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) expect(forbidden.error.code).toBe("FORBIDDEN");

    const adminWithout2fa = {
      ...EDITOR,
      twoFactorVerifiedAt: null,
      user: { ...EDITOR.user, role: "ADMIN" },
    } as unknown as AuthenticatedActor;
    const twoFactorRequired = await service.getMediaAssetBytesForManager(adminWithout2fa, ASSET_ID);
    expect(twoFactorRequired.ok).toBe(false);
    if (!twoFactorRequired.ok) expect(twoFactorRequired.error.code).toBe("TWO_FACTOR_REQUIRED");

    const editor = await service.getMediaAssetBytesForManager(EDITOR, ASSET_ID);
    expect(editor.ok).toBe(true);
    expect(storage.readObjectBytes).toHaveBeenCalledTimes(1);

    repo.findMediaAssetById.mockResolvedValue(makeAsset({ deletedAt: "2026-12-26T00:00:00.000Z" }));
    const deleted = await service.getMediaAssetBytesForManager(EDITOR, ASSET_ID);
    expect(deleted.ok).toBe(false);
    if (!deleted.ok) expect(deleted.error.httpStatus).toBe(404);
    expect(storage.readObjectBytes).toHaveBeenCalledTimes(1);
  });
});
