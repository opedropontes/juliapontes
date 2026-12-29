import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  subscribe: vi.fn(),
  confirm: vi.fn(),
  unsubscribe: vi.fn(),
  listAdmin: vi.fn(),
  exportCsv: vi.fn(),
  checkAndConsume: vi.fn(),
  reset: vi.fn(),
  createNewsletterContainer: vi.fn(),
  actor: {
    sessionId: "01950000-0000-7000-8000-000000000010",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: new Date("2026-12-29T01:00:00.000Z"),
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

const rateLimiter = { checkAndConsume: mocks.checkAndConsume, reset: mocks.reset };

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

import { GET as GET_ADMIN_NEWSLETTER } from "@/app/api/admin/newsletter/route";
import { GET as GET_ADMIN_EXPORT } from "@/app/api/admin/newsletter/export/route";
import { GET as GET_CONFIRM } from "@/app/api/newsletter/confirm/route";
import { POST as POST_SUBSCRIBE } from "@/app/api/newsletter/subscribe/route";
import { POST as POST_UNSUBSCRIBE } from "@/app/api/newsletter/unsubscribe/route";

const TOKEN = "t".repeat(40);
const SUBSCRIBER = {
  id: "01950900-0000-7000-8000-000000000001",
  email: "leitora@juliapontes.test",
  locale: "pt",
  status: "PENDING",
  consentAt: "2026-12-29T01:00:00.000Z",
  confirmedAt: null,
  unsubscribedAt: null,
  source: "footer",
};

function jsonPost(path: string, body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function get(path: string): NextRequest {
  return new NextRequest(`http://localhost${path}`, { method: "GET" });
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

describe("Rotas /api/newsletter/* (issue #113)", () => {
  beforeEach(() => {
    mocks.subscribe.mockReset().mockResolvedValue(ok({ status: "PENDING", confirmationSent: true }));
    mocks.confirm.mockReset().mockResolvedValue(ok({ status: "CONFIRMED", unsubscribeToken: TOKEN }));
    mocks.unsubscribe.mockReset().mockResolvedValue(ok({ status: "UNSUBSCRIBED" }));
    mocks.listAdmin.mockReset().mockResolvedValue(
      ok({
        items: [SUBSCRIBER],
        total: 1,
        page: 1,
        pageSize: 20,
        counts: { total: 1, pending: 1, confirmed: 0, unsubscribed: 0 },
      }),
    );
    mocks.exportCsv.mockReset().mockResolvedValue(
      ok({
        filename: "newsletter-inscritos-20261229.csv",
        contentType: "text/csv; charset=utf-8",
        csv: "email,locale,status,source,consent_at,confirmed_at,unsubscribed_at\r\nleitora@juliapontes.test,pt,PENDING,footer,2026-12-29T01:00:00.000Z,,\r\n",
      }),
    );
    mocks.checkAndConsume.mockReset().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mocks.createNewsletterContainer.mockReset().mockReturnValue({
      ok: true,
      data: {
        newsletterService: {
          subscribe: mocks.subscribe,
          confirm: mocks.confirm,
          unsubscribe: mocks.unsubscribe,
          listAdmin: mocks.listAdmin,
          exportCsv: mocks.exportCsv,
        },
        rateLimiter,
      },
    });
  });

  describe("POST /api/newsletter/subscribe", () => {
    it("valida o corpo, chama o serviço e responde 201 neutro com no-store", async () => {
      const res = await POST_SUBSCRIBE(
        jsonPost("/api/newsletter/subscribe", { email: "  leitora@juliapontes.test ", source: "footer" }),
      );

      expect(res.status).toBe(201);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await readJson(res)).toEqual({ received: true });
      expect(mocks.subscribe).toHaveBeenCalledWith({
        email: "leitora@juliapontes.test",
        locale: "pt",
        source: "footer",
      });
      expect(mocks.checkAndConsume).toHaveBeenCalledWith(
        expect.objectContaining({ key: "newsletter-subscribe:ip:127.0.0.1", maxAttempts: 10 }),
      );
    });

    it("rejeita e-mail inválido com 400 VALIDATION_ERROR sem chamar o serviço", async () => {
      const res = await POST_SUBSCRIBE(
        jsonPost("/api/newsletter/subscribe", { email: "invalido" }),
      );

      expect(res.status).toBe(400);
      const body = await readJson(res);
      expect((body.error as { code: string }).code).toBe("VALIDATION_ERROR");
      expect(mocks.subscribe).not.toHaveBeenCalled();
      expect(mocks.checkAndConsume).not.toHaveBeenCalled();
    });

    it("bloqueia mutação cross-site com 403 FORBIDDEN", async () => {
      const res = await POST_SUBSCRIBE(
        jsonPost(
          "/api/newsletter/subscribe",
          { email: "leitora@juliapontes.test" },
          { "sec-fetch-site": "cross-site" },
        ),
      );

      expect(res.status).toBe(403);
      expect(mocks.subscribe).not.toHaveBeenCalled();
    });

    it("converte bloqueio de rate limit em 429 com Retry-After", async () => {
      mocks.checkAndConsume.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 120 });

      const res = await POST_SUBSCRIBE(
        jsonPost("/api/newsletter/subscribe", { email: "leitora@juliapontes.test" }),
      );

      expect(res.status).toBe(429);
      expect(res.headers.get("retry-after")).toBe("120");
      const body = await readJson(res);
      expect((body.error as { code: string }).code).toBe("RATE_LIMITED");
      expect(mocks.subscribe).not.toHaveBeenCalled();
    });

    it("propaga erro do provedor de e-mail (502) sem mascarar", async () => {
      mocks.subscribe.mockResolvedValueOnce(
        err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable")),
      );

      const res = await POST_SUBSCRIBE(
        jsonPost("/api/newsletter/subscribe", { email: "leitora@juliapontes.test" }),
      );

      expect(res.status).toBe(502);
      const body = await readJson(res);
      expect(body.error).toMatchObject({ code: "EXTERNAL_PROVIDER_ERROR", messageKey: "errors.unavailable" });
    });
  });

  describe("GET /api/newsletter/confirm", () => {
    it("confirma com token válido e devolve status + token de descadastro", async () => {
      const res = await GET_CONFIRM(get(`/api/newsletter/confirm?token=${TOKEN}`));

      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await readJson(res)).toEqual({ status: "CONFIRMED", unsubscribeToken: TOKEN });
      expect(mocks.confirm).toHaveBeenCalledWith(TOKEN);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith(
        expect.objectContaining({ key: "newsletter-confirm:ip:127.0.0.1", maxAttempts: 30 }),
      );
    });

    it("responde 400 quando o token está ausente ou curto, sem chamar o serviço", async () => {
      for (const path of ["/api/newsletter/confirm", "/api/newsletter/confirm?token=curto"]) {
        const res = await GET_CONFIRM(get(path));
        expect(res.status).toBe(400);
        const body = await readJson(res);
        expect(body.error).toMatchObject({ code: "VALIDATION_ERROR" });
      }
      expect(mocks.confirm).not.toHaveBeenCalled();
      expect(mocks.checkAndConsume).not.toHaveBeenCalled();
    });

    it("propaga token inválido do serviço como 400 com a messageKey estável", async () => {
      mocks.confirm.mockResolvedValueOnce(
        err(createAppError("VALIDATION_ERROR", 400, "newsletter.errors.invalidToken")),
      );

      const res = await GET_CONFIRM(get(`/api/newsletter/confirm?token=${TOKEN}`));

      expect(res.status).toBe(400);
      const body = await readJson(res);
      expect(body.error).toMatchObject({
        code: "VALIDATION_ERROR",
        messageKey: "newsletter.errors.invalidToken",
      });
    });
  });

  describe("POST /api/newsletter/unsubscribe", () => {
    it("descadastra com token válido e responde 200 { status: UNSUBSCRIBED }", async () => {
      const res = await POST_UNSUBSCRIBE(
        jsonPost("/api/newsletter/unsubscribe", { token: TOKEN }),
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await readJson(res)).toEqual({ status: "UNSUBSCRIBED" });
      expect(mocks.unsubscribe).toHaveBeenCalledWith(TOKEN);
      expect(mocks.checkAndConsume).toHaveBeenCalledWith(
        expect.objectContaining({ key: "newsletter-unsubscribe:ip:127.0.0.1", maxAttempts: 20 }),
      );
    });

    it("rejeita token curto com 400 e mutação cross-site com 403", async () => {
      const shortToken = await POST_UNSUBSCRIBE(
        jsonPost("/api/newsletter/unsubscribe", { token: "x" }),
      );
      expect(shortToken.status).toBe(400);

      const crossSite = await POST_UNSUBSCRIBE(
        jsonPost(
          "/api/newsletter/unsubscribe",
          { token: TOKEN },
          { "sec-fetch-site": "cross-site" },
        ),
      );
      expect(crossSite.status).toBe(403);
      expect(mocks.unsubscribe).not.toHaveBeenCalled();
    });
  });

  describe("GET /api/admin/newsletter", () => {
    it("lista com paginação/busca/filtro validados e responde o payload do serviço", async () => {
      const res = await GET_ADMIN_NEWSLETTER(
        get("/api/admin/newsletter?search=maria&status=CONFIRMED&page=2&pageSize=10"),
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      const body = await readJson(res);
      expect(body.total).toBe(1);
      expect(body.counts).toEqual({ total: 1, pending: 1, confirmed: 0, unsubscribed: 0 });
      expect(mocks.listAdmin).toHaveBeenCalledWith(mocks.actor, {
        search: "maria",
        status: "CONFIRMED",
        page: 2,
        pageSize: 10,
      });
    });

    it("aplica defaults de paginação quando a query está vazia", async () => {
      await GET_ADMIN_NEWSLETTER(get("/api/admin/newsletter"));
      const call = mocks.listAdmin.mock.calls[0] as [unknown, Record<string, unknown>];
      expect(call[0]).toBe(mocks.actor);
      expect(call[1].page).toBe(1);
      expect(call[1].pageSize).toBe(20);
      expect(call[1].search ?? undefined).toBeUndefined();
      expect(call[1].status ?? undefined).toBeUndefined();
    });

    it("rejeita status inválido/pageSize > 100 com 400 e propaga RBAC (403)", async () => {
      const bad = await GET_ADMIN_NEWSLETTER(get("/api/admin/newsletter?status=ACTIVE"));
      expect(bad.status).toBe(400);
      expect(mocks.listAdmin).not.toHaveBeenCalled();

      mocks.listAdmin.mockResolvedValueOnce(
        err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden")),
      );
      const forbidden = await GET_ADMIN_NEWSLETTER(get("/api/admin/newsletter"));
      expect(forbidden.status).toBe(403);
    });
  });

  describe("GET /api/admin/newsletter/export", () => {
    it("responde CSV com cabeçalhos de download seguro e filtros repassados", async () => {
      const res = await GET_ADMIN_EXPORT(get("/api/admin/newsletter/export?status=CONFIRMED&search=ana"));

      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
      expect(res.headers.get("content-disposition")).toBe(
        'attachment; filename="newsletter-inscritos-20261229.csv"',
      );
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(await res.text()).toContain("email,locale,status,source,consent_at,confirmed_at,unsubscribed_at");
      expect(mocks.exportCsv).toHaveBeenCalledWith(mocks.actor, {
        status: "CONFIRMED",
        search: "ana",
      });
    });

    it("rejeita query inválida com 400 e propaga erro de permissão (403) em JSON", async () => {
      const bad = await GET_ADMIN_EXPORT(get("/api/admin/newsletter/export?status=ACTIVE"));
      expect(bad.status).toBe(400);

      mocks.exportCsv.mockResolvedValueOnce(
        err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden")),
      );
      const forbidden = await GET_ADMIN_EXPORT(get("/api/admin/newsletter/export"));
      expect(forbidden.status).toBe(403);
      const body = await readJson(forbidden);
      expect(body.error).toMatchObject({ code: "FORBIDDEN" });
    });
  });
});
