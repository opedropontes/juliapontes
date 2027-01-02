// Spec: docs/specs/0018-estudio-v3-fase-h-acoes-em-lote.md
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok, type Result } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  setInstitutionalPageStatus: vi.fn(),
  deleteInstitutionalPage: vi.fn(),
  restoreInstitutionalPage: vi.fn(),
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

import { POST } from "@/app/api/admin/pages/bulk/route";

const PAGE_A = "01950810-0000-7000-8000-000000000001";
const PAGE_B = "01950810-0000-7000-8000-000000000002";
const PAGE_MISSING = "01950810-0000-7000-8000-000000000099";

const FORBIDDEN = createAppError("FORBIDDEN", 403, "auth.errors.forbidden");
const TWO_FACTOR_REQUIRED = createAppError("TWO_FACTOR_REQUIRED", 403, "auth.errors.twoFactorRequired");
const NOT_FOUND = createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

/** Constrói a requisição POST de lote com same-origin por padrão. */
function bulkRequest(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost/api/admin/pages/bulk", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost", ...headers },
    body: JSON.stringify(body),
  });
}

/** Simula os métodos do serviço: ids em `failing` devolvem `failure`; os demais respondem `ok`. */
function mockService(failing: ReadonlyMap<string, ReturnType<typeof createAppError>> = new Map()): void {
  const respond = async (_actor: unknown, id: string): Promise<Result<void>> => {
    const failure = failing.get(id);
    return failure ? err(failure) : ok(undefined);
  };
  mocks.setInstitutionalPageStatus.mockImplementation(respond);
  mocks.deleteInstitutionalPage.mockImplementation(respond);
  mocks.restoreInstitutionalPage.mockImplementation(respond);
}

describe("POST /api/admin/pages/bulk — lote de páginas institucionais (FR-003)", () => {
  beforeEach(() => {
    mockService();
    mocks.setInstitutionalPageStatus.mockClear();
    mocks.deleteInstitutionalPage.mockClear();
    mocks.restoreInstitutionalPage.mockClear();
    mocks.createAdminContainer.mockReset().mockReturnValue({
      ok: true,
      data: {
        adminService: {
          setInstitutionalPageStatus: mocks.setInstitutionalPageStatus,
          deleteInstitutionalPage: mocks.deleteInstitutionalPage,
          restoreInstitutionalPage: mocks.restoreInstitutionalPage,
        },
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // FR-003
  it("rejeita requisição cross-site (sem same-origin) com 403 antes de tocar no serviço", async () => {
    const response = await POST(
      bulkRequest({ ids: [PAGE_A], action: "publish" }, { origin: "https://evil.test" }),
    );

    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
    expect(mocks.setInstitutionalPageStatus).not.toHaveBeenCalled();
  });

  // FR-003
  it("rejeita action inválida, ids vazios e id não-uuid com 400 VALIDATION_ERROR", async () => {
    for (const body of [
      { ids: [PAGE_A], action: "delete" },
      { ids: [PAGE_A] },
      { ids: [], action: "publish" },
      { ids: ["nao-e-uuid"], action: "restore" },
    ]) {
      const response = await POST(bulkRequest(body));

      expect(response.status, JSON.stringify(body)).toBe(400);
      const json = (await response.json()) as { error: { code: string } };
      expect(json.error.code).toBe("VALIDATION_ERROR");
    }
    expect(mocks.setInstitutionalPageStatus).not.toHaveBeenCalled();
    expect(mocks.deleteInstitutionalPage).not.toHaveBeenCalled();
    expect(mocks.restoreInstitutionalPage).not.toHaveBeenCalled();
  });

  // FR-003
  it("action publish publica cada id (PUBLISHED) com Cache-Control no-store", async () => {
    const response = await POST(bulkRequest({ ids: [PAGE_A, PAGE_B], action: "publish" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ updated: 2, failed: [] });
    expect(mocks.setInstitutionalPageStatus).toHaveBeenCalledTimes(2);
    expect(mocks.setInstitutionalPageStatus).toHaveBeenCalledWith(
      mocks.actor,
      PAGE_A,
      "PUBLISHED",
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
    expect(mocks.setInstitutionalPageStatus).toHaveBeenCalledWith(
      mocks.actor,
      PAGE_B,
      "PUBLISHED",
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
  });

  // FR-003
  it("action unpublish volta para DRAFT", async () => {
    const response = await POST(bulkRequest({ ids: [PAGE_A], action: "unpublish" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 1, failed: [] });
    expect(mocks.setInstitutionalPageStatus).toHaveBeenCalledWith(
      mocks.actor,
      PAGE_A,
      "DRAFT",
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
  });

  // FR-003
  it("action trash chama deleteInstitutionalPage (soft delete) e action restore chama restoreInstitutionalPage", async () => {
    const trashed = await POST(bulkRequest({ ids: [PAGE_A], action: "trash" }));
    expect(trashed.status).toBe(200);
    expect(await trashed.json()).toEqual({ updated: 1, failed: [] });
    expect(mocks.deleteInstitutionalPage).toHaveBeenCalledWith(
      mocks.actor,
      PAGE_A,
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
    expect(mocks.setInstitutionalPageStatus).not.toHaveBeenCalled();

    const restored = await POST(bulkRequest({ ids: [PAGE_A, PAGE_B], action: "restore" }));
    expect(restored.status).toBe(200);
    expect(await restored.json()).toEqual({ updated: 2, failed: [] });
    expect(mocks.restoreInstitutionalPage).toHaveBeenCalledTimes(2);
    expect(mocks.restoreInstitutionalPage).toHaveBeenCalledWith(
      mocks.actor,
      PAGE_B,
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
  });

  // FR-003
  it("id inexistente não derruba o lote: devolve updated parcial e o id em failed", async () => {
    mockService(new Map([[PAGE_MISSING, NOT_FOUND]]));

    const response = await POST(
      bulkRequest({ ids: [PAGE_A, PAGE_MISSING, PAGE_B], action: "restore" }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 2, failed: [PAGE_MISSING] });
  });

  // FR-003
  it("quando todos os ids não existem (não é erro de RBAC/2FA) devolve 200 com todos em failed", async () => {
    mockService(new Map([[PAGE_A, NOT_FOUND], [PAGE_MISSING, NOT_FOUND]]));

    const response = await POST(bulkRequest({ ids: [PAGE_A, PAGE_MISSING], action: "trash" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 0, failed: [PAGE_A, PAGE_MISSING] });
  });

  // FR-003
  it("RBAC negado (todos falham com FORBIDDEN) → devolve o primeiro erro com 403", async () => {
    mockService(new Map([[PAGE_A, FORBIDDEN], [PAGE_B, FORBIDDEN]]));

    const response = await POST(bulkRequest({ ids: [PAGE_A, PAGE_B], action: "publish" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
  });

  // FR-003
  it("2FA ausente → TWO_FACTOR_REQUIRED (403)", async () => {
    mockService(new Map([[PAGE_A, TWO_FACTOR_REQUIRED]]));

    const response = await POST(bulkRequest({ ids: [PAGE_A], action: "publish" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "TWO_FACTOR_REQUIRED", messageKey: "auth.errors.twoFactorRequired" },
    });
  });

  // FR-003
  it("falha ao montar o container propaga o erro canônico sem chamar o serviço", async () => {
    mocks.createAdminContainer.mockReturnValue(err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv")));

    const response = await POST(bulkRequest({ ids: [PAGE_A], action: "publish" }));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "INTERNAL_ERROR", messageKey: "errors.invalidEnv" },
    });
    expect(mocks.setInstitutionalPageStatus).not.toHaveBeenCalled();
  });
});
