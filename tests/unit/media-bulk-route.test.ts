// Spec: docs/specs/0018-estudio-v3-fase-h-acoes-em-lote.md
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok, type Result } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  deleteMediaAsset: vi.fn(),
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

import { POST } from "@/app/api/admin/media/bulk/route";

const ASSET_A = "01950820-0000-7000-8000-000000000001";
const ASSET_B = "01950820-0000-7000-8000-000000000002";
const ASSET_MISSING = "01950820-0000-7000-8000-000000000099";

const FORBIDDEN = createAppError("FORBIDDEN", 403, "auth.errors.forbidden");
const NOT_FOUND = createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

/** Constrói a requisição POST de lote com same-origin por padrão. */
function bulkRequest(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost/api/admin/media/bulk", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost", ...headers },
    body: JSON.stringify(body),
  });
}

/** Simula o serviço: ids em `failing` devolvem `failure`; os demais respondem `ok`. */
function mockService(failing: ReadonlyMap<string, ReturnType<typeof createAppError>> = new Map()): void {
  mocks.deleteMediaAsset.mockImplementation(
    async (_actor: unknown, id: string): Promise<Result<void>> => {
      const failure = failing.get(id);
      return failure ? err(failure) : ok(undefined);
    },
  );
}

describe("POST /api/admin/media/bulk — lote da Biblioteca de Mídias (FR-004)", () => {
  beforeEach(() => {
    mocks.deleteMediaAsset.mockReset();
    mockService();
    mocks.createAdminContainer.mockReset().mockReturnValue({
      ok: true,
      data: { adminService: { deleteMediaAsset: mocks.deleteMediaAsset } },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // FR-004
  it("rejeita requisição cross-site (sem same-origin) com 403 antes de tocar no serviço", async () => {
    const response = await POST(
      bulkRequest({ ids: [ASSET_A], action: "delete" }, { origin: "https://evil.test" }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
    expect(mocks.deleteMediaAsset).not.toHaveBeenCalled();
  });

  // FR-004
  it("rejeita action inválida, ids vazios e id não-uuid com 400 VALIDATION_ERROR", async () => {
    for (const body of [
      { ids: [ASSET_A], action: "restore" },
      { ids: [ASSET_A] },
      { ids: [], action: "delete" },
      { ids: ["nao-e-uuid"], action: "delete" },
    ]) {
      const response = await POST(bulkRequest(body));

      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
        "VALIDATION_ERROR",
      );
    }
    expect(mocks.deleteMediaAsset).not.toHaveBeenCalled();
  });

  // FR-004
  it("action delete chama deleteMediaAsset por id → { updated: 2, failed: [] } com Cache-Control no-store", async () => {
    const response = await POST(bulkRequest({ ids: [ASSET_A, ASSET_B], action: "delete" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ updated: 2, failed: [] });
    expect(mocks.deleteMediaAsset).toHaveBeenCalledTimes(2);
    expect(mocks.deleteMediaAsset).toHaveBeenCalledWith(
      mocks.actor,
      ASSET_A,
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
    expect(mocks.deleteMediaAsset).toHaveBeenCalledWith(
      mocks.actor,
      ASSET_B,
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
  });

  // FR-004
  it("id inexistente ou já excluído não derruba o lote: volta em failed", async () => {
    mockService(new Map([[ASSET_MISSING, NOT_FOUND]]));

    const response = await POST(
      bulkRequest({ ids: [ASSET_A, ASSET_MISSING, ASSET_B], action: "delete" }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 2, failed: [ASSET_MISSING] });
  });

  // FR-004
  it("quando todos os ids não existem devolve 200 com todos em failed", async () => {
    mockService(new Map([[ASSET_A, NOT_FOUND], [ASSET_MISSING, NOT_FOUND]]));

    const response = await POST(bulkRequest({ ids: [ASSET_A, ASSET_MISSING], action: "delete" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 0, failed: [ASSET_A, ASSET_MISSING] });
  });

  // FR-004
  it("RBAC negado (todos falham com FORBIDDEN) → devolve o primeiro erro com 403", async () => {
    mockService(new Map([[ASSET_A, FORBIDDEN], [ASSET_B, FORBIDDEN]]));

    const response = await POST(bulkRequest({ ids: [ASSET_A, ASSET_B], action: "delete" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
  });

  // FR-004
  it("falha ao montar o container propaga o erro canônico sem chamar o serviço", async () => {
    mocks.createAdminContainer.mockReturnValue(err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv")));

    const response = await POST(bulkRequest({ ids: [ASSET_A], action: "delete" }));

    expect(response.status).toBe(500);
    expect(mocks.deleteMediaAsset).not.toHaveBeenCalled();
  });
});
