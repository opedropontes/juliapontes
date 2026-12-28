import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_UI_THEME } from "@/domain/content/theme";
import { createAppError, err, ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  getUiThemeSettings: vi.fn(),
  saveUiThemeSettings: vi.fn(),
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

import { GET, PUT } from "@/app/api/admin/theme/route";

const THEME = {
  ...DEFAULT_UI_THEME,
  public: {
    ...DEFAULT_UI_THEME.public,
    light: { ...DEFAULT_UI_THEME.public.light, brandPrimary: "#0055AA" },
  },
};

function putRequest(body: unknown, origin = "http://localhost"): NextRequest {
  return new NextRequest("http://localhost/api/admin/theme", {
    method: "PUT",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.getUiThemeSettings.mockReset().mockResolvedValue(ok(DEFAULT_UI_THEME));
  mocks.saveUiThemeSettings.mockReset();
  mocks.createAdminContainer.mockReset().mockReturnValue({
    ok: true,
    data: {
      adminService: {
        getUiThemeSettings: mocks.getUiThemeSettings,
        saveUiThemeSettings: mocks.saveUiThemeSettings,
      },
    },
  });
});

/**
 * Rotas `/api/admin/theme` (ADR-0011 §4): leitura/gravação do tema configurável com
 * `Cache-Control: no-store`, CSRF nas mutações, corpo validado por `uiThemeSchema` e
 * envelope de erro estável (inclui `details.violations` no 422 de contraste).
 */
describe("GET/PUT /api/admin/theme", () => {
  it("GET devolve { theme } com Cache-Control no-store", async () => {
    const response = await GET(new NextRequest("http://localhost/api/admin/theme"));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ theme: DEFAULT_UI_THEME });
    expect(mocks.getUiThemeSettings).toHaveBeenCalledWith(null);
  });

  it("GET propaga o erro canônico do serviço (ex.: EDITOR sem content:manage_site_ui → 403)", async () => {
    mocks.getUiThemeSettings.mockResolvedValue(
      err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden")),
    );

    const response = await GET(new NextRequest("http://localhost/api/admin/theme"));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", messageKey: "auth.errors.forbidden" },
    });
  });

  it("PUT recusa origem cruzada (CSRF) sem chamar o serviço", async () => {
    const response = await PUT(putRequest(THEME, "https://evil.test"));

    expect(response.status).toBe(403);
    expect(mocks.saveUiThemeSettings).not.toHaveBeenCalled();
  });

  it("PUT valida o corpo com uiThemeSchema .strict() (corpo inválido → 400 VALIDATION_ERROR)", async () => {
    const response = await PUT(
      putRequest({ ...THEME, public: { ...THEME.public, light: { ...THEME.public.light, canvas: "azul" } } }),
    );

    expect(response.status).toBe(400);
    const payload = (await response.json()) as { error: { code: string; messageKey: string } };
    expect(payload.error.code).toBe("VALIDATION_ERROR");
    expect(payload.error.messageKey).toBe("auth.errors.validationFailed");
    expect(mocks.saveUiThemeSettings).not.toHaveBeenCalled();
  });

  it("PUT salva o tema normalizado (hex minúsculo) e devolve { theme }", async () => {
    const saved = { ...THEME, public: { ...THEME.public, light: { ...THEME.public.light, brandPrimary: "#0055aa" } } };
    mocks.saveUiThemeSettings.mockResolvedValue(ok(saved));

    const response = await PUT(putRequest(THEME));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ theme: saved });
    expect(mocks.saveUiThemeSettings).toHaveBeenCalledWith(
      null,
      expect.objectContaining({
        public: expect.objectContaining({
          light: expect.objectContaining({ brandPrimary: "#0055aa" }),
        }),
      }),
      expect.objectContaining({ clientIp: expect.any(String) }),
    );
  });

  it("PUT devolve 422 com details.violations quando o contraste AA é violado", async () => {
    const violations = [{ theme: "light", pair: "primary×canvas", ratio: 1.12, min: 4.5 }];
    mocks.saveUiThemeSettings.mockResolvedValue(
      err(
        createAppError("VALIDATION_ERROR", 422, "adminStudio.appearance.errors.contrast", {
          violations,
        }),
      ),
    );

    const response = await PUT(putRequest(THEME));

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        messageKey: "adminStudio.appearance.errors.contrast",
        details: { violations },
      },
    });
  });
});
