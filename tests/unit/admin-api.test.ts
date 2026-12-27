import { afterEach, describe, expect, it, vi } from "vitest";
import {
  adminApiErrorKey,
  adminApiFetch,
  type AdminApiResult,
} from "@/components/admin/ui/admin-api";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("adminApiFetch — cliente HTTP comum do Estúdio Administrativo (DT-07)", () => {
  it("envia corpo JSON com Content-Type e devolve data tipada em 2xx", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ providers: [{ configured: true }] }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await adminApiFetch<{ providers: Array<{ configured: boolean }> }>(
      "/api/admin/integrations/media/UNSPLASH",
      { method: "PUT", body: { apiKey: "chave-segura" } },
    );

    expect(result).toEqual<AdminApiResult<{ providers: Array<{ configured: boolean }> }>>({
      ok: true,
      status: 200,
      data: { providers: [{ configured: true }] },
      messageKey: null,
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/integrations/media/UNSPLASH", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: "chave-segura" }),
    });
  });

  it("não injeta Content-Type/corpo quando não há body (DELETE/GET)", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await adminApiFetch("/api/admin/questions/q-1", { method: "DELETE" });

    expect(result).toEqual({ ok: true, status: 204, data: null, messageKey: null });
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/questions/q-1", { method: "DELETE" });
  });

  it("encaminha cache e signal ao fetch", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();

    await adminApiFetch("/api/admin/taxonomy", { cache: "no-store", signal: controller.signal });

    expect(fetchMock).toHaveBeenCalledWith("/api/admin/taxonomy", {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
  });

  it("em erro HTTP extrai error.messageKey e devolve ok=false sem lançar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ error: { code: "VALIDATION_ERROR", messageKey: "adminStudio.slugInvalid" } }, 422),
      ),
    );

    const result = await adminApiFetch("/api/admin/products", { method: "POST", body: { a: 1 } });

    expect(result).toEqual({
      ok: false,
      status: 422,
      data: null,
      messageKey: "adminStudio.slugInvalid",
    });
  });

  it("em erro HTTP sem corpo JSON devolve messageKey null", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("gateway down", { status: 502 })));

    const result = await adminApiFetch("/api/admin/orders");

    expect(result).toEqual({ ok: false, status: 502, data: null, messageKey: null });
  });

  it("falha de rede vira ok=false com status 0 (nunca propaga exceção)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    const result = await adminApiFetch("/api/admin/settings", { method: "PUT", body: {} });

    expect(result).toEqual({ ok: false, status: 0, data: null, messageKey: null });
  });

  it("adminApiErrorKey cai em errors.generic quando a resposta não traz messageKey", () => {
    expect(adminApiErrorKey({ ok: false, status: 500, data: null, messageKey: "x.y" })).toBe("x.y");
    expect(adminApiErrorKey({ ok: false, status: 500, data: null, messageKey: null })).toBe(
      "errors.generic",
    );
    expect(adminApiErrorKey({ ok: false, status: 0, data: null, messageKey: undefined })).toBe(
      "errors.generic",
    );
  });
});
