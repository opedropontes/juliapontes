// Spec: docs/specs/0018-estudio-v3-fase-h-acoes-em-lote.md
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok, type Result } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  setBlogPostStatus: vi.fn(),
  deleteBlogPost: vi.fn(),
  createAdminContainer: vi.fn(),
  actor: {
    sessionId: "01950000-0000-7000-8000-000000000010",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: new Date("2026-12-30T01:00:00.000Z"),
    user: {
      id: "01950000-0000-7000-8000-000000000011",
      name: "Júlia Pontes",
      email: "julia@juliapontes.test",
      role: "ADMIN",
      preferredLocale: "pt",
      anonymizedAt: null,
    },
  },
}));

vi.mock("@/infrastructure/bootstrap/admin.container", () => ({
  createAdminContainer: mocks.createAdminContainer,
}));

vi.mock("@/infrastructure/http/auth-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/http/auth-http")>();
  return {
    ...actual,
    getServerSessionActor: vi.fn(async () => ({ container: null, actor: mocks.actor })),
  };
});

import { POST } from "@/app/api/admin/blog/bulk/route";
import { ROUTE_CORRELATION_ID_HEADER } from "@/infrastructure/http/route-handler";

const POST_A = "01950800-0000-7000-8000-000000000001";
const POST_B = "01950800-0000-7000-8000-000000000002";
const POST_MISSING = "01950800-0000-7000-8000-000000000099";

const FORBIDDEN = createAppError("FORBIDDEN", 403, "auth.errors.forbidden");
const TWO_FACTOR_REQUIRED = createAppError("TWO_FACTOR_REQUIRED", 403, "auth.errors.twoFactorRequired");
const UNAUTHORIZED = createAppError("UNAUTHORIZED", 401, "auth.errors.unauthorized");
const NOT_FOUND = createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

/** Constrói a requisição POST de lote com same-origin por padrão. */
function bulkRequest(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost/api/admin/blog/bulk", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost", ...headers },
    body: JSON.stringify(body),
  });
}

/** Simula o serviço: ids em `failing` devolvem `failure`; os demais respondem `ok`. */
function mockService(failing: ReadonlyMap<string, ReturnType<typeof createAppError>> = new Map()): void {
  const respond = async (
    _actor: unknown,
    id: string,
  ): Promise<Result<void>> => {
    const failure = failing.get(id);
    return failure ? err(failure) : ok(undefined);
  };
  mocks.setBlogPostStatus.mockImplementation(respond);
  mocks.deleteBlogPost.mockImplementation(respond);
}

describe("POST /api/admin/blog/bulk — lote de artigos (FR-002)", () => {
  beforeEach(() => {
    mocks.setBlogPostStatus.mockReset();
    mocks.deleteBlogPost.mockReset();
    mockService();
    mocks.createAdminContainer.mockReset().mockReturnValue({
      ok: true,
      data: {
        adminService: {
          setBlogPostStatus: mocks.setBlogPostStatus,
          deleteBlogPost: mocks.deleteBlogPost,
        },
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // FR-002
  it("rejeita requisição cross-site (sem same-origin) com 403 antes de tocar no serviço", async () => {
    const response = await POST(
      bulkRequest({ ids: [POST_A], action: "publish" }, { origin: "https://evil.test" }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.setBlogPostStatus).not.toHaveBeenCalled();
    expect(mocks.deleteBlogPost).not.toHaveBeenCalled();
  });

  // FR-002
  it("rejeita action inválida, ids vazios, id não-uuid e campo extra com 400 VALIDATION_ERROR", async () => {
    for (const body of [
      { ids: [POST_A], action: "restore" },
      { ids: [POST_A] },
      { ids: [], action: "publish" },
      { ids: ["nao-e-uuid"], action: "publish" },
      { ids: [POST_A], action: "publish", force: true },
    ]) {
      const response = await POST(bulkRequest(body));

      expect(response.status, JSON.stringify(body)).toBe(400);
      const json = (await response.json()) as {
        error: { code: string; messageKey: string; details?: { fields?: unknown[] } };
      };
      expect(json.error.code).toBe("VALIDATION_ERROR");
      expect(json.error.messageKey).toBe("auth.errors.validationFailed");
      expect(Array.isArray(json.error.details?.fields)).toBe(true);
    }
    expect(mocks.setBlogPostStatus).not.toHaveBeenCalled();
  });

  // FR-002
  it("action publish publica cada id (PUBLISHED) → { updated: 2, failed: [] } com Cache-Control no-store", async () => {
    const response = await POST(bulkRequest({ ids: [POST_A, POST_B], action: "publish" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ updated: 2, failed: [] });
    expect(mocks.setBlogPostStatus).toHaveBeenCalledTimes(2);
    expect(mocks.setBlogPostStatus).toHaveBeenCalledWith(
      mocks.actor,
      POST_A,
      "PUBLISHED",
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
    expect(mocks.setBlogPostStatus).toHaveBeenCalledWith(
      mocks.actor,
      POST_B,
      "PUBLISHED",
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
    expect(mocks.deleteBlogPost).not.toHaveBeenCalled();
  });

  // FR-002
  it("action unpublish volta para DRAFT sem chamar a exclusão", async () => {
    const response = await POST(bulkRequest({ ids: [POST_A], action: "unpublish" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 1, failed: [] });
    expect(mocks.setBlogPostStatus).toHaveBeenCalledWith(
      mocks.actor,
      POST_A,
      "DRAFT",
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
  });

  // FR-002
  it("action trash chama deleteBlogPost (lixeira) e não altera status", async () => {
    const response = await POST(bulkRequest({ ids: [POST_A, POST_B], action: "trash" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 2, failed: [] });
    expect(mocks.deleteBlogPost).toHaveBeenCalledTimes(2);
    expect(mocks.deleteBlogPost).toHaveBeenCalledWith(
      mocks.actor,
      POST_A,
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
    expect(mocks.setBlogPostStatus).not.toHaveBeenCalled();
  });

  // FR-002
  it("id inexistente não derruba o lote: devolve updated parcial e o id em failed", async () => {
    mockService(new Map([[POST_MISSING, NOT_FOUND]]));

    const response = await POST(
      bulkRequest({ ids: [POST_A, POST_MISSING, POST_B], action: "publish" }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 2, failed: [POST_MISSING] });
    expect(mocks.setBlogPostStatus).toHaveBeenCalledTimes(3);
  });

  // FR-002
  it("quando todos os ids não existem (não é erro de RBAC/2FA) devolve 200 com todos em failed", async () => {
    mockService(new Map([[POST_A, NOT_FOUND], [POST_MISSING, NOT_FOUND]]));

    const response = await POST(bulkRequest({ ids: [POST_A, POST_MISSING], action: "unpublish" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 0, failed: [POST_A, POST_MISSING] });
  });

  // FR-002
  it("RBAC negado (todos falham com FORBIDDEN) → devolve o primeiro erro com 403", async () => {
    mockService(new Map([[POST_A, FORBIDDEN], [POST_B, FORBIDDEN]]));

    const response = await POST(bulkRequest({ ids: [POST_A, POST_B], action: "trash" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
  });

  // FR-002
  it("2FA ausente → TWO_FACTOR_REQUIRED (403); UNAUTHORIZED → 401", async () => {
    mockService(new Map([[POST_A, TWO_FACTOR_REQUIRED]]));
    const no2fa = await POST(bulkRequest({ ids: [POST_A], action: "publish" }));
    expect(no2fa.status).toBe(403);
    expect(await no2fa.json()).toEqual({
      error: { code: "TWO_FACTOR_REQUIRED", messageKey: "auth.errors.twoFactorRequired" },
    });

    mockService(new Map([[POST_A, UNAUTHORIZED]]));
    const anon = await POST(bulkRequest({ ids: [POST_A], action: "unpublish" }));
    expect(anon.status).toBe(401);
    expect(await anon.json()).toEqual({
      error: { code: "UNAUTHORIZED", messageKey: "auth.errors.unauthorized" },
    });
  });

  // FR-002
  it("falha ao montar o container propaga o erro canônico sem chamar o serviço", async () => {
    mocks.createAdminContainer.mockReturnValue(err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv")));

    const response = await POST(bulkRequest({ ids: [POST_A], action: "publish" }));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "INTERNAL_ERROR", messageKey: "errors.invalidEnv" },
    });
    expect(mocks.setBlogPostStatus).not.toHaveBeenCalled();
  });

  // FR-002
  it("exceção inesperada do serviço vira 500 com envelope e correlationId (rota embrulhada)", async () => {
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      mocks.setBlogPostStatus.mockRejectedValue(new Error("connection terminated"));

      const response = await POST(bulkRequest({ ids: [POST_A], action: "publish" }));

      expect(response.status).toBe(500);
      const body = (await response.json()) as {
        error: { code: string; messageKey: string; details?: { correlationId?: string } };
      };
      expect(body.error.code).toBe("INTERNAL_ERROR");
      expect(body.error.messageKey).toBe("errors.generic");
      expect(response.headers.get(ROUTE_CORRELATION_ID_HEADER)).toBe(body.error.details?.correlationId);
      expect(JSON.stringify(body)).not.toContain("connection terminated");
    } finally {
      stderrSpy.mockRestore();
    }
  });
});
