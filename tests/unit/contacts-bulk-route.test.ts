import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok, type Result } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  markContactMessageRead: vi.fn(),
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

import { POST } from "@/app/api/admin/contacts/bulk/route";
import { ROUTE_CORRELATION_ID_HEADER } from "@/infrastructure/http/route-handler";

const MSG_A = "01950700-0000-7000-8000-000000000001";
const MSG_B = "01950700-0000-7000-8000-000000000002";
const MSG_MISSING = "01950700-0000-7000-8000-000000000099";

const FORBIDDEN = createAppError("FORBIDDEN", 403, "auth.errors.forbidden");
const TWO_FACTOR_REQUIRED = createAppError("TWO_FACTOR_REQUIRED", 403, "auth.errors.twoFactorRequired");
const UNAUTHORIZED = createAppError("UNAUTHORIZED", 401, "auth.errors.unauthorized");
const NOT_FOUND = createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

/** Constrói a requisição POST de lote com same-origin por padrão. */
function bulkRequest(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost/api/admin/contacts/bulk", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost", ...headers },
    body: JSON.stringify(body),
  });
}

/** Simula o serviço: ids em `failing` devolvem `failure`; os demais marcam como lidos. */
function mockService(failing: ReadonlyMap<string, ReturnType<typeof createAppError>> = new Map()): void {
  mocks.markContactMessageRead.mockImplementation(
    async (_actor: unknown, id: string): Promise<Result<{ readonly updated: true }>> => {
      const failure = failing.get(id);
      return failure ? err(failure) : ok({ updated: true });
    },
  );
}

describe("POST /api/admin/contacts/bulk — lote de mensagens de contato (#123 C1)", () => {
  beforeEach(() => {
    mocks.markContactMessageRead.mockReset();
    mockService();
    mocks.createAdminContainer.mockReset().mockReturnValue({
      ok: true,
      data: { adminService: { markContactMessageRead: mocks.markContactMessageRead } },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejeita requisição cross-site (sem same-origin) com 403 antes de tocar no serviço", async () => {
    const response = await POST(
      bulkRequest({ ids: [MSG_A], action: "mark_read" }, { origin: "https://evil.test" }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.markContactMessageRead).not.toHaveBeenCalled();
  });

  it("rejeita action inválida e ids vazios com 400 VALIDATION_ERROR sem chamar o serviço", async () => {
    for (const body of [
      { ids: [MSG_A], action: "delete_all" },
      { ids: [MSG_A] },
      { ids: [], action: "mark_read" },
      { ids: ["nao-e-uuid"], action: "mark_read" },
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
    expect(mocks.markContactMessageRead).not.toHaveBeenCalled();
  });

  it("marca todas como lidas → { updated: 2, failed: [] } com Cache-Control no-store", async () => {
    const response = await POST(bulkRequest({ ids: [MSG_A, MSG_B], action: "mark_read" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ updated: 2, failed: [] });
    expect(mocks.markContactMessageRead).toHaveBeenCalledTimes(2);
    expect(mocks.markContactMessageRead).toHaveBeenCalledWith(
      mocks.actor,
      MSG_A,
      true,
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
    expect(mocks.markContactMessageRead).toHaveBeenCalledWith(
      mocks.actor,
      MSG_B,
      true,
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
  });

  it("action mark_unread passa read=false ao serviço", async () => {
    const response = await POST(bulkRequest({ ids: [MSG_A], action: "mark_unread" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 1, failed: [] });
    expect(mocks.markContactMessageRead).toHaveBeenCalledWith(
      mocks.actor,
      MSG_A,
      false,
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
  });

  it("id inexistente não derruba o lote: devolve updated parcial e o id em failed", async () => {
    mockService(new Map([[MSG_MISSING, NOT_FOUND]]));

    const response = await POST(
      bulkRequest({ ids: [MSG_A, MSG_MISSING, MSG_B], action: "mark_read" }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 2, failed: [MSG_MISSING] });
    expect(mocks.markContactMessageRead).toHaveBeenCalledTimes(3);
  });

  it("quando todos os ids não existem (não é erro de RBAC/2FA) devolve 200 com todos em failed", async () => {
    mockService(new Map([[MSG_A, NOT_FOUND], [MSG_MISSING, NOT_FOUND]]));

    const response = await POST(bulkRequest({ ids: [MSG_A, MSG_MISSING], action: "mark_read" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 0, failed: [MSG_A, MSG_MISSING] });
  });

  it("RBAC negado (todos falham com FORBIDDEN) → devolve o primeiro erro com 403", async () => {
    mockService(new Map([[MSG_A, FORBIDDEN], [MSG_B, FORBIDDEN]]));

    const response = await POST(bulkRequest({ ids: [MSG_A, MSG_B], action: "mark_read" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
  });

  it("2FA ausente → TWO_FACTOR_REQUIRED (403); UNAUTHORIZED → 401", async () => {
    mockService(new Map([[MSG_A, TWO_FACTOR_REQUIRED]]));
    const no2fa = await POST(bulkRequest({ ids: [MSG_A], action: "mark_read" }));
    expect(no2fa.status).toBe(403);
    expect(await no2fa.json()).toEqual({
      error: { code: "TWO_FACTOR_REQUIRED", messageKey: "auth.errors.twoFactorRequired" },
    });

    mockService(new Map([[MSG_A, UNAUTHORIZED]]));
    const anon = await POST(bulkRequest({ ids: [MSG_A], action: "mark_unread" }));
    expect(anon.status).toBe(401);
    expect(await anon.json()).toEqual({
      error: { code: "UNAUTHORIZED", messageKey: "auth.errors.unauthorized" },
    });
  });

  it("falha ao montar o container propaga o erro canônico sem chamar o serviço", async () => {
    mocks.createAdminContainer.mockReturnValue(err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv")));

    const response = await POST(bulkRequest({ ids: [MSG_A], action: "mark_read" }));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "INTERNAL_ERROR", messageKey: "errors.invalidEnv" },
    });
    expect(mocks.markContactMessageRead).not.toHaveBeenCalled();
  });

  it("exceção inesperada do serviço vira 500 com envelope e correlationId (rota embrulhada)", async () => {
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      mocks.markContactMessageRead.mockRejectedValue(new Error("connection terminated"));

      const response = await POST(bulkRequest({ ids: [MSG_A], action: "mark_read" }));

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
