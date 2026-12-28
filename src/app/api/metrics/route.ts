import { NextResponse, type NextRequest } from "next/server";
import { parseEnv } from "@/application/env";
import { CheckHealthUseCase } from "@/application/health/check-health";
import { CollectMetricsUseCase } from "@/application/metrics/collect-metrics";
import { createAppError } from "@/domain/shared/result";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { PgHealthCheckAdapter } from "@/infrastructure/health/pg-health-check.adapter";
import { errorToJsonResponse } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";
import {
  appMetricsRegistry,
  applyCollectedMetrics,
  PROMETHEUS_CONTENT_TYPE,
} from "@/infrastructure/metrics/app-metrics";
import { isMetricsTokenValid } from "@/infrastructure/metrics/metrics-auth";
import { PgMetricsAdapter } from "@/infrastructure/metrics/pg-metrics.adapter";

export const dynamic = "force-dynamic";

/**
 * Resposta canônica de não autorizado do endpoint de métricas (`401` + `WWW-Authenticate: Bearer`).
 * Nunca revela corpo de métricas nem indica se `METRICS_TOKEN` está configurado.
 */
function unauthorizedMetricsResponse(): NextResponse {
  const response = errorToJsonResponse(
    createAppError("UNAUTHORIZED", 401, "auth.errors.unauthorized"),
  );
  response.headers.set("WWW-Authenticate", 'Bearer realm="metrics"');
  return response;
}

/**
 * Endpoint Prometheus (`GET /api/metrics`) — juliapontes#73.
 *
 * Protegido por `METRICS_TOKEN` (`Authorization: Bearer <token>` ou `?token=<token>`,
 * comparação em tempo constante); sem token configurado ou token inválido responde `401`
 * (fail closed). Em scrape válido coleta em paralelo as métricas de runtime no PostgreSQL
 * (`outbox_jobs` por status, idade do heartbeat do worker, status do health), aplica os
 * gauges e devolve o documento Prometheus 0.0.4 (`text/plain; version=0.0.4`) com as
 * métricas HTTP instrumentadas em `withRouteHandler`. Falha de coleta não derruba o scrape:
 * incrementa `metrics_collection_errors_total{source}` e mantém os gauges anteriores.
 *
 * @example
 * // scrape interno (rede do compose — nunca na borda pública sem Cloudflare Access):
 * // GET http://app:3000/api/metrics  Authorization: Bearer <METRICS_TOKEN>
 */
export const GET = withRouteHandler(async (request: NextRequest): Promise<NextResponse> => {
  const envResult = parseEnv(process.env);
  if (!envResult.ok) {
    return unauthorizedMetricsResponse();
  }
  const env = envResult.data;

  const authorized = isMetricsTokenValid(
    request.headers.get("authorization"),
    request.nextUrl.searchParams.get("token"),
    env.METRICS_TOKEN,
  );
  if (!authorized) {
    return unauthorizedMetricsResponse();
  }

  const clock = new SystemClockAdapter();
  const healthAdapter = new PgHealthCheckAdapter(env.DATABASE_URL);
  const metricsAdapter = new PgMetricsAdapter(env.DATABASE_URL, clock);
  const useCase = new CollectMetricsUseCase(
    metricsAdapter,
    new CheckHealthUseCase(healthAdapter, clock),
    clock,
  );
  const collected = await useCase.execute({
    workerMaxAgeMs: env.WORKER_HEARTBEAT_MAX_AGE_MS,
  });
  applyCollectedMetrics(collected);

  return new NextResponse(appMetricsRegistry.render(), {
    status: 200,
    headers: {
      "Content-Type": PROMETHEUS_CONTENT_TYPE,
      "Cache-Control": "no-store",
    },
  });
});
