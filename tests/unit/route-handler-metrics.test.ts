import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withRouteHandler } from "@/infrastructure/http/route-handler";
import { appMetricsRegistry } from "@/infrastructure/metrics/app-metrics";

function makeRequest(path: string, method = "GET"): NextRequest {
  return new NextRequest(`http://localhost${path}`, { method });
}

describe("withRouteHandler — instrumentação HTTP Prometheus (juliapontes#73)", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    appMetricsRegistry.reset();
    errorSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("conta sucesso por método/rota normalizada/status e observa a latência no histograma", async () => {
    const GET = withRouteHandler(async () =>
      NextResponse.json({ ok: true }, { status: 201 }),
    );

    await GET(makeRequest("/api/admin/users/3f1c2a9e-8b7d-4c1e-9f2a-1b2c3d4e5f60/role"));

    const text = appMetricsRegistry.render();
    expect(text).toContain(
      'http_requests_total{method="GET",route="/api/admin/users/:id/role",status="201"} 1',
    );
    expect(text).toContain(
      'http_request_duration_seconds_count{method="GET",route="/api/admin/users/:id/role"} 1',
    );
    expect(text).toContain(
      'http_request_duration_seconds_bucket{method="GET",route="/api/admin/users/:id/role",le="+Inf"} 1',
    );
  });

  it("conta exceção não tratada como 500 sem vazar a query string no label", async () => {
    const POST = withRouteHandler(async (): Promise<Response> => {
      throw new Error("boom");
    });

    const response = await POST(makeRequest("/api/webhooks/asaas?token=segredo", "POST"));

    expect(response.status).toBe(500);
    const text = appMetricsRegistry.render();
    expect(text).toContain('http_requests_total{method="POST",route="/api/webhooks/asaas",status="500"} 1');
    expect(text).toContain('http_request_duration_seconds_count{method="POST",route="/api/webhooks/asaas"} 1');
    expect(text).not.toContain("segredo");
  });

  it("acumula requisições na mesma série e separa métodos e status distintos", async () => {
    const GET = withRouteHandler(async () =>
      NextResponse.json({ ok: true }, { status: 200 }),
    );
    const OTHER = withRouteHandler(async () =>
      NextResponse.json({ erro: true }, { status: 404 }),
    );

    await GET(makeRequest("/api/booking/slots?date=2027-01-04"));
    await GET(makeRequest("/api/booking/slots?date=2027-01-05"));
    await OTHER(makeRequest("/api/booking/slots", "PROPFIND"));

    const text = appMetricsRegistry.render();
    expect(text).toContain(
      'http_requests_total{method="GET",route="/api/booking/slots",status="200"} 2',
    );
    expect(text).toContain(
      'http_requests_total{method="OTHER",route="/api/booking/slots",status="404"} 1',
    );
    expect(text).toContain('http_request_duration_seconds_count{method="GET",route="/api/booking/slots"} 2');
  });

  it("agrupa rotas fora de /api/ sob o label other", async () => {
    const GET = withRouteHandler(async () => new Response(null, { status: 204 }));

    const response = await GET(makeRequest("/pagina-qualquer"));

    expect(response.status).toBe(204);
    expect(appMetricsRegistry.render()).toContain(
      'http_requests_total{method="GET",route="other",status="204"} 1',
    );
  });
});
