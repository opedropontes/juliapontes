import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { MAX_VIDEO_CLIP_BYTES } from "@/domain/media/media-security";
import { createNextStreamRequest, createTrackedBody } from "./helpers/body-stream";

const mocks = vi.hoisted(() => ({
  cookieGet: vi.fn(),
  resolveSession: vi.fn(),
  createAdminContainer: vi.fn(),
  uploadMediaAsset: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => mocks.cookieGet(name),
  })),
}));

vi.mock("@/infrastructure/bootstrap/identity.container", () => ({
  createIdentityContainer: () => ({
    ok: true,
    data: {
      isProductionHttps: false,
      identityService: { resolveSession: mocks.resolveSession },
    },
  }),
}));

vi.mock("@/infrastructure/bootstrap/admin.container", () => ({
  createAdminContainer: mocks.createAdminContainer,
}));

import { POST } from "@/app/api/admin/media/upload/route";

const SESSION_TOKEN = "s".repeat(32);

const ACTOR = {
  sessionId: "sess-1",
  user: { id: "user-1", role: "EDITOR", anonymizedAt: null, preferredLocale: "pt" },
  twoFactorEnabled: false,
  twoFactorVerifiedAt: null,
} as unknown as AuthenticatedActor;

function authenticate(): void {
  mocks.cookieGet.mockReturnValue({ value: SESSION_TOKEN });
  mocks.resolveSession.mockResolvedValue(ACTOR);
}

beforeEach(() => {
  mocks.cookieGet.mockReset().mockReturnValue(undefined);
  mocks.resolveSession.mockReset().mockResolvedValue(null);
  mocks.uploadMediaAsset.mockReset();
  mocks.createAdminContainer.mockReset().mockReturnValue({
    ok: true,
    data: { adminService: { uploadMediaAsset: mocks.uploadMediaAsset } },
  });
});

describe("Upload de mídia do admin: auth antes do parse + teto de corpo (issue #28)", () => {
  it("rejeita sem sessão com 401 ANTES de chamar formData/parse do multipart", async () => {
    const body = createTrackedBody(new TextEncoder().encode("--x\r\n--x--\r\n"));
    const request = createNextStreamRequest("/api/admin/media/upload", body, {
      "content-type": "multipart/form-data; boundary=x",
      origin: "http://localhost",
    });

    const response = await POST(request);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: "UNAUTHORIZED", messageKey: "auth.errors.unauthenticated" },
    });
    expect(body.pulled).toBe(0);
    expect(mocks.createAdminContainer).not.toHaveBeenCalled();
    expect(mocks.uploadMediaAsset).not.toHaveBeenCalled();
  });

  it("autenticado com Content-Length acima do teto (20 MB + folga) recebe 413 sem consumir o corpo", async () => {
    authenticate();
    const body = createTrackedBody(1024);
    const request = createNextStreamRequest("/api/admin/media/upload", body, {
      "content-type": "multipart/form-data; boundary=x",
      "content-length": String(MAX_VIDEO_CLIP_BYTES + 1024 * 1024),
      origin: "http://localhost",
    });

    const response = await POST(request);

    expect(response.status).toBe(413);
    const payload = (await response.json()) as {
      error: { code: string; messageKey: string; details?: { limitBytes?: number } };
    };
    expect(payload.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(payload.error.messageKey).toBe("auth.errors.payloadTooLarge");
    expect(payload.error.details?.limitBytes).toBeGreaterThanOrEqual(MAX_VIDEO_CLIP_BYTES);
    expect(body.pulled).toBe(0);
    expect(mocks.uploadMediaAsset).not.toHaveBeenCalled();
  });

  it("autenticado com stream chunked (sem Content-Length) acima do teto recebe 413 e leitura é cancelada", async () => {
    authenticate();
    const chunk = 1_048_576;
    const body = createTrackedBody(MAX_VIDEO_CLIP_BYTES + 4 * chunk, chunk);
    const request = createNextStreamRequest("/api/admin/media/upload", body, {
      "content-type": "multipart/form-data; boundary=x",
      origin: "http://localhost",
    });

    const response = await POST(request);

    expect(response.status).toBe(413);
    expect(body.cancelled).toBe(true);
    expect(body.emitted).toBeLessThanOrEqual(
      MAX_VIDEO_CLIP_BYTES + 65_536 + chunk,
    );
    expect(mocks.uploadMediaAsset).not.toHaveBeenCalled();
  });

  it("upload autenticado multipart válido dentro do teto chega ao adminService com os bytes e metadados", async () => {
    authenticate();
    mocks.uploadMediaAsset.mockResolvedValue({
      ok: true,
      data: { id: "asset-1", url: "/media/asset-1.webp" },
    });
    const fileBytes = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01]);
    const form = new FormData();
    form.append("file", new File([fileBytes], "foto.jpg", { type: "image/jpeg" }));
    form.append("altPt", "Foto da turma");
    form.append("altIt", "Foto della classe");
    const request = new NextRequest("http://localhost/api/admin/media/upload", {
      method: "POST",
      headers: { origin: "http://localhost" },
      body: form,
    });

    const response = await POST(request);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      asset: { id: "asset-1", url: "/media/asset-1.webp" },
    });
    expect(mocks.uploadMediaAsset).toHaveBeenCalledTimes(1);
    const call = mocks.uploadMediaAsset.mock.calls[0];
    expect(call).toBeDefined();
    if (!call) return;
    const [actorArg, inputArg, ctxArg] = call as [
      unknown,
      { bytes: Uint8Array; altPt: string; altIt: string | null; originalName: string },
      { clientIp: string; userAgent: string | null },
    ];
    expect(actorArg).toBe(ACTOR);
    expect(Array.from(inputArg.bytes)).toEqual(Array.from(fileBytes));
    expect(inputArg.altPt).toBe("Foto da turma");
    expect(inputArg.altIt).toBe("Foto della classe");
    expect(inputArg.originalName).toBe("foto.jpg");
    expect(ctxArg).toEqual({ clientIp: "127.0.0.1", userAgent: null });
  });
});
