// Spec: docs/specs/0018-estudio-v3-fase-h-acoes-em-lote.md
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok, type Result } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  unsubscribeAdmin: vi.fn(),
  deleteAdmin: vi.fn(),
  createNewsletterContainer: vi.fn(),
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

vi.mock("@/infrastructure/bootstrap/newsletter.container", () => ({
  createNewsletterContainer: mocks.createNewsletterContainer,
}));

vi.mock("@/infrastructure/http/auth-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/http/auth-http")>();
  return {
    ...actual,
    getServerSessionActor: vi.fn(async () => ({ container: null, actor: mocks.actor })),
  };
});

import { POST } from "@/app/api/admin/newsletter/bulk/route";

const SUB_A = "01950830-0000-7000-8000-000000000001";
const SUB_B = "01950830-0000-7000-8000-000000000002";
const SUB_MISSING = "01950830-0000-7000-8000-000000000099";

const FORBIDDEN = createAppError("FORBIDDEN", 403, "auth.errors.forbidden");
const TWO_FACTOR_REQUIRED = createAppError("TWO_FACTOR_REQUIRED", 403, "auth.errors.twoFactorRequired");
const NOT_FOUND = createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

/** Constrói a requisição POST de lote com same-origin por padrão. */
function bulkRequest(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost/api/admin/newsletter/bulk", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost", ...headers },
    body: JSON.stringify(body),
  });
}

/** Simula o serviço: ids em `failing` devolvem `failure`; os demais respondem `ok`. */
function mockService(failing: ReadonlyMap<string, ReturnType<typeof createAppError>> = new Map()): void {
  const respond = async (_actor: unknown, id: string): Promise<Result<void>> => {
    const failure = failing.get(id);
    return failure ? err(failure) : ok(undefined);
  };
  mocks.unsubscribeAdmin.mockImplementation(respond);
  mocks.deleteAdmin.mockImplementation(respond);
}

describe("POST /api/admin/newsletter/bulk — lote da Newsletter (FR-005)", () => {
  beforeEach(() => {
    mockService();
    mocks.unsubscribeAdmin.mockClear();
    mocks.deleteAdmin.mockClear();
    mocks.createNewsletterContainer.mockReset().mockReturnValue({
      ok: true,
      data: {
        newsletterService: {
          unsubscribeAdmin: mocks.unsubscribeAdmin,
          deleteAdmin: mocks.deleteAdmin,
        },
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // FR-005
  it("rejeita requisição cross-site (sem same-origin) com 403 antes de tocar no serviço", async () => {
    const response = await POST(
      bulkRequest({ ids: [SUB_A], action: "unsubscribe" }, { origin: "https://evil.test" }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
    expect(mocks.unsubscribeAdmin).not.toHaveBeenCalled();
  });

  // FR-005
  it("rejeita action inválida, ids vazios e id não-uuid com 400 VALIDATION_ERROR", async () => {
    for (const body of [
      { ids: [SUB_A], action: "mark_read" },
      { ids: [SUB_A] },
      { ids: [], action: "unsubscribe" },
      { ids: ["nao-e-uuid"], action: "delete" },
    ]) {
      const response = await POST(bulkRequest(body));

      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
        "VALIDATION_ERROR",
      );
    }
    expect(mocks.unsubscribeAdmin).not.toHaveBeenCalled();
    expect(mocks.deleteAdmin).not.toHaveBeenCalled();
  });

  // FR-005
  it("action unsubscribe chama unsubscribeAdmin por id → { updated: 2, failed: [] } com Cache-Control no-store", async () => {
    const response = await POST(bulkRequest({ ids: [SUB_A, SUB_B], action: "unsubscribe" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ updated: 2, failed: [] });
    expect(mocks.unsubscribeAdmin).toHaveBeenCalledTimes(2);
    expect(mocks.unsubscribeAdmin).toHaveBeenCalledWith(
      mocks.actor,
      SUB_A,
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
    expect(mocks.deleteAdmin).not.toHaveBeenCalled();
  });

  // FR-005
  it("action delete chama deleteAdmin por id", async () => {
    const response = await POST(bulkRequest({ ids: [SUB_A], action: "delete" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 1, failed: [] });
    expect(mocks.deleteAdmin).toHaveBeenCalledWith(
      mocks.actor,
      SUB_A,
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
    expect(mocks.unsubscribeAdmin).not.toHaveBeenCalled();
  });

  // FR-005
  it("id inexistente não derruba o lote: devolve updated parcial e o id em failed", async () => {
    mockService(new Map([[SUB_MISSING, NOT_FOUND]]));

    const response = await POST(
      bulkRequest({ ids: [SUB_A, SUB_MISSING, SUB_B], action: "unsubscribe" }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 2, failed: [SUB_MISSING] });
  });

  // FR-005
  it("quando todos os ids não existem devolve 200 com todos em failed", async () => {
    mockService(new Map([[SUB_A, NOT_FOUND], [SUB_MISSING, NOT_FOUND]]));

    const response = await POST(bulkRequest({ ids: [SUB_A, SUB_MISSING], action: "delete" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 0, failed: [SUB_A, SUB_MISSING] });
  });

  // FR-005
  it("RBAC negado (todos falham com FORBIDDEN) → devolve o primeiro erro com 403", async () => {
    mockService(new Map([[SUB_A, FORBIDDEN], [SUB_B, FORBIDDEN]]));

    const response = await POST(bulkRequest({ ids: [SUB_A, SUB_B], action: "delete" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
  });

  // FR-005
  it("ADMIN sem 2FA → TWO_FACTOR_REQUIRED (403)", async () => {
    mockService(new Map([[SUB_A, TWO_FACTOR_REQUIRED]]));

    const response = await POST(bulkRequest({ ids: [SUB_A], action: "unsubscribe" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "TWO_FACTOR_REQUIRED", messageKey: "auth.errors.twoFactorRequired" },
    });
  });

  // FR-005
  it("falha ao montar o container propaga o erro canônico sem chamar o serviço", async () => {
    mocks.createNewsletterContainer.mockReturnValue(
      err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv")),
    );

    const response = await POST(bulkRequest({ ids: [SUB_A], action: "unsubscribe" }));

    expect(response.status).toBe(500);
    expect(mocks.unsubscribeAdmin).not.toHaveBeenCalled();
  });
});
