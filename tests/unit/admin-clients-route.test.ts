import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  listClients: vi.fn(),
  getClientDetail: vi.fn(),
  createClient: vi.fn(),
  createAdminContainer: vi.fn(),
  actor: {
    sessionId: "01950000-0000-7000-8000-000000000010",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: new Date("2026-12-28T02:00:00.000Z"),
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

import { GET, POST } from "@/app/api/admin/clients/route";
import { GET as GET_DETAIL } from "@/app/api/admin/clients/[userId]/route";

const CLIENT_ID = "01950600-0000-7000-8000-000000000001";

const sampleClient = {
  id: CLIENT_ID,
  name: "Maria Cliente",
  email: "maria@juliapontes.test",
  phone: null,
  preferredLocale: "pt",
  kind: "FREE",
  activeEntitlementsCount: 0,
  creditBalance: 0,
  createdAt: "2026-12-28T12:00:00.000Z",
};

describe("Rotas /api/admin/clients (item 6 do PO)", () => {
  beforeEach(() => {
    mocks.listClients.mockReset().mockResolvedValue(
      ok({ items: [sampleClient], total: 1, page: 1, pageSize: 20 }),
    );
    mocks.getClientDetail.mockReset().mockResolvedValue(
      ok({ ...sampleClient, contactEmail: null, entitlements: [], orders: [] }),
    );
    mocks.createClient.mockReset().mockResolvedValue(ok(sampleClient));
    mocks.createAdminContainer.mockReset().mockReturnValue({
      ok: true,
      data: {
        adminService: {
          listClients: mocks.listClients,
          getClientDetail: mocks.getClientDetail,
          createClient: mocks.createClient,
        },
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("GET lista com query tipada (q → search, type, page, pageSize) e Cache-Control no-store", async () => {
    const request = new NextRequest(
      "http://localhost/api/admin/clients?q=maria&type=FREE&page=2&pageSize=10",
    );
    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ items: [sampleClient], total: 1, page: 1, pageSize: 20 });
    expect(mocks.listClients).toHaveBeenCalledWith(mocks.actor, {
      search: "maria",
      type: "FREE",
      page: 2,
      pageSize: 10,
    });
  });

  it("GET rejeita type/page/pageSize inválidos com 400 antes de chamar o serviço", async () => {
    const badType = await GET(new NextRequest("http://localhost/api/admin/clients?type=PAID"));
    expect(badType.status).toBe(400);
    const badSize = await GET(new NextRequest("http://localhost/api/admin/clients?pageSize=101"));
    expect(badSize.status).toBe(400);
    expect(mocks.listClients).not.toHaveBeenCalled();
  });

  it("GET propaga erro de permissão do serviço (403)", async () => {
    mocks.listClients.mockResolvedValue(err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden")));
    const response = await GET(new NextRequest("http://localhost/api/admin/clients"));
    expect(response.status).toBe(403);
  });

  it("POST cria cliente (201) com corpo validado e locale default pt", async () => {
    const request = new NextRequest("http://localhost/api/admin/clients", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Maria Cliente",
        email: "maria@juliapontes.test",
        cpf: "529.982.247-25",
      }),
    });
    const response = await POST(request);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(sampleClient);
    expect(mocks.createClient).toHaveBeenCalledWith(
      mocks.actor,
      { name: "Maria Cliente", email: "maria@juliapontes.test", cpf: "529.982.247-25", locale: "pt" },
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
  });

  it("POST rejeita CPF ausente/inválido com 400 sem chamar o serviço", async () => {
    for (const body of [
      { name: "Maria", email: "maria@juliapontes.test" },
      { name: "Maria", email: "maria@juliapontes.test", cpf: "111.111.111-11" },
    ]) {
      const request = new NextRequest("http://localhost/api/admin/clients", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const response = await POST(request);
      expect(response.status).toBe(400);
    }
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("GET detalhe passa userId + locale e propaga 404", async () => {
    const request = new NextRequest(`http://localhost/api/admin/clients/${CLIENT_ID}?locale=it`);
    const response = await GET_DETAIL(request, {
      params: Promise.resolve({ userId: CLIENT_ID }),
    });
    expect(response.status).toBe(200);
    expect(mocks.getClientDetail).toHaveBeenCalledWith(mocks.actor, CLIENT_ID, "it");

    mocks.getClientDetail.mockResolvedValue(
      err(createAppError("NOT_FOUND", 404, "adminStudio.clients.errors.notFound")),
    );
    const missing = await GET_DETAIL(
      new NextRequest("http://localhost/api/admin/clients/inexistente"),
      { params: Promise.resolve({ userId: "inexistente" }) },
    );
    expect(missing.status).toBe(404);
  });
});
