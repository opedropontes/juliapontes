import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ROUTE_CORRELATION_ID_HEADER,
  withRouteHandler,
} from "@/infrastructure/http/route-handler";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function makeRequest(
  path = "/api/exemplo",
  headers: Record<string, string> = {},
  method = "GET",
): NextRequest {
  return new NextRequest(`http://localhost${path}`, { method, headers });
}

describe("withRouteHandler — envelope de erro canônico nas rotas (juliapontes#39)", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("devolve a resposta do handler sem alterar quando não há exceção", async () => {
    const GET = withRouteHandler(async () =>
      NextResponse.json({ ok: true }, { status: 201, headers: { "Cache-Control": "no-store" } }),
    );

    const response = await GET(makeRequest());

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("captura exceção inesperada → 500 {error:{code,messageKey,details.correlationId}} + header + log estruturado", async () => {
    const POST = withRouteHandler(async (): Promise<Response> => {
      throw new Error("boom no banco");
    });

    const response = await POST(makeRequest("/api/admin/exemplo?token=segredo", {}, "POST"));

    expect(response.status).toBe(500);
    const body = (await response.json()) as {
      error: { code: string; messageKey: string; details?: { correlationId?: string } };
    };
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.messageKey).toBe("errors.generic");
    expect(body.error.details?.correlationId).toMatch(UUID_V4);
    expect(response.headers.get(ROUTE_CORRELATION_ID_HEADER)).toBe(
      body.error.details?.correlationId,
    );
    expect(response.headers.get("cache-control")).toBe("no-store");

    // Nunca vaza mensagem/stack do erro interno para o cliente.
    expect(JSON.stringify(body)).not.toContain("boom no banco");

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(String(errorSpy.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(logged).toMatchObject({
      level: "error",
      msg: "route.handler_unhandled_error",
      context: {
        correlationId: body.error.details?.correlationId,
        method: "POST",
        path: "/api/admin/exemplo",
        errorName: "Error",
        errorMessage: "boom no banco",
      },
    });
    expect(String(logged.time)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u);
    // A query string (possível segredo) não entra no log.
    expect(JSON.stringify(logged)).not.toContain("token=segredo");
  });

  it("reaproveita x-correlation-id válido e ignora valor inseguro (anti log injection)", async () => {
    const GET = withRouteHandler(async (): Promise<Response> => {
      throw new Error("falha");
    });

    const withHeader = await GET(
      makeRequest("/api/x", { [ROUTE_CORRELATION_ID_HEADER]: "req-abc-123" }),
    );
    expect(withHeader.headers.get(ROUTE_CORRELATION_ID_HEADER)).toBe("req-abc-123");

    const insecure = await GET(
      makeRequest("/api/x", { [ROUTE_CORRELATION_ID_HEADER]: "abc forjado<script>" }),
    );
    expect(insecure.headers.get(ROUTE_CORRELATION_ID_HEADER)).toMatch(UUID_V4);

    const tooLong = await GET(
      makeRequest("/api/x", { [ROUTE_CORRELATION_ID_HEADER]: "x".repeat(200) }),
    );
    expect(tooLong.headers.get(ROUTE_CORRELATION_ID_HEADER)).toMatch(UUID_V4);
  });

  it("trata exceção que não é Error (string/objeto) sem relançar", async () => {
    const GET = withRouteHandler(async (): Promise<Response> => {
      throw "string qualquer";
    });

    const response = await GET(makeRequest());

    expect(response.status).toBe(500);
    const body = (await response.json()) as {
      error: { code: string; messageKey: string };
    };
    expect(body.error).toMatchObject({ code: "INTERNAL_ERROR", messageKey: "errors.generic" });

    const logged = JSON.parse(String(errorSpy.mock.calls[0]?.[0])) as {
      context: { errorName?: string; errorMessage?: string };
    };
    expect(logged.context.errorName).toBe("NonErrorThrown");
    expect(logged.context.errorMessage).toBe("string qualquer");
  });

  it("repassa o contexto (params dinâmicos) ao handler e captura exceções dele", async () => {
    const PUT = withRouteHandler(
      async (_request, context: { readonly params: Promise<{ id: string }> }) => {
        const { id } = await context.params;
        if (id === "falha") throw new Error("id inválido disparou exceção");
        return NextResponse.json({ id });
      },
    );

    const okRes = await PUT(makeRequest("/api/exemplo/abc", {}, "PUT"), {
      params: Promise.resolve({ id: "abc" }),
    });
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ id: "abc" });

    const errRes = await PUT(makeRequest("/api/exemplo/falha", {}, "PUT"), {
      params: Promise.resolve({ id: "falha" }),
    });
    expect(errRes.status).toBe(500);
    const body = (await errRes.json()) as { error: { code: string } };
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});
