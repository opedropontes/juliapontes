import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  getGeneralSettings: vi.fn(),
  updateGeneralSettings: vi.fn(),
  createAdminContainer: vi.fn(),
}));

vi.mock("@/infrastructure/bootstrap/admin.container", () => ({
  createAdminContainer: mocks.createAdminContainer,
}));

vi.mock("@/infrastructure/http/auth-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/http/auth-http")>();
  return {
    ...actual,
    getServerSessionActor: vi.fn(async () => ({ container: null, actor: null })),
  };
});

import { GET, PATCH } from "@/app/api/admin/settings/general/route";

function patchRequest(body: unknown, origin = "http://localhost"): NextRequest {
  return new NextRequest("http://localhost/api/admin/settings/general", {
    method: "PATCH",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.getGeneralSettings.mockReset().mockResolvedValue(ok({ correctionDeadlineDays: 7 }));
  mocks.updateGeneralSettings.mockReset();
  mocks.createAdminContainer.mockReset().mockReturnValue({
    ok: true,
    data: {
      adminService: {
        getGeneralSettings: mocks.getGeneralSettings,
        updateGeneralSettings: mocks.updateGeneralSettings,
      },
    },
  });
});

/**
 * Rotas `/api/admin/settings/general` (Fase D — Estúdio IA v3): leitura/gravação do
 * setting "Gerais" (prazo de correção em dias), com `Cache-Control: no-store`, CSRF nas
 * mutações e corpo validado por `generalSettingsContractSchema`.
 */
describe("GET/PATCH /api/admin/settings/general", () => {
  it("GET devolve o setting (default 7) com Cache-Control no-store", async () => {
    const response = await GET(new NextRequest("http://localhost/api/admin/settings/general"));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ correctionDeadlineDays: 7 });
    expect(mocks.getGeneralSettings).toHaveBeenCalledWith(null);
  });

  it("GET propaga o erro canônico do serviço (ADMIN sem 2FA → 403)", async () => {
    mocks.getGeneralSettings.mockResolvedValue(
      err(createAppError("TWO_FACTOR_REQUIRED", 403, "auth.errors.twoFactorRequired")),
    );

    const response = await GET(new NextRequest("http://localhost/api/admin/settings/general"));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "TWO_FACTOR_REQUIRED", messageKey: "auth.errors.twoFactorRequired" },
    });
  });

  it("PATCH recusa origem cruzada (CSRF) sem chamar o serviço", async () => {
    const response = await PATCH(patchRequest({ correctionDeadlineDays: 5 }, "https://evil.test"));

    expect(response.status).toBe(403);
    expect(mocks.updateGeneralSettings).not.toHaveBeenCalled();
  });

  it("PATCH rejeita corpo fora de 1..90 e chaves extras (400 VALIDATION_ERROR)", async () => {
    for (const body of [
      { correctionDeadlineDays: 0 },
      { correctionDeadlineDays: 91 },
      { correctionDeadlineDays: 1.5 },
      { correctionDeadlineDays: "7" },
      { correctionDeadlineDays: 7, extra: true },
      {},
    ]) {
      const response = await PATCH(patchRequest(body));
      expect(response.status).toBe(400);
      const payload = (await response.json()) as { error: { code: string; messageKey: string } };
      expect(payload.error.code).toBe("VALIDATION_ERROR");
      expect(payload.error.messageKey).toBe("auth.errors.validationFailed");
    }
    expect(mocks.updateGeneralSettings).not.toHaveBeenCalled();
  });

  it("PATCH persiste o valor válido e devolve o setting salvo com no-store", async () => {
    mocks.updateGeneralSettings.mockResolvedValue(ok({ correctionDeadlineDays: 21 }));

    const response = await PATCH(patchRequest({ correctionDeadlineDays: 21 }));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ correctionDeadlineDays: 21 });
    expect(mocks.updateGeneralSettings).toHaveBeenCalledWith(
      null,
      { correctionDeadlineDays: 21 },
      expect.objectContaining({ clientIp: expect.any(String) }),
    );
  });

  it("PATCH propaga o erro do serviço (EDITOR → 403 FORBIDDEN)", async () => {
    mocks.updateGeneralSettings.mockResolvedValue(
      err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden")),
    );

    const response = await PATCH(patchRequest({ correctionDeadlineDays: 15 }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
  });
});
