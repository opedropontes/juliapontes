import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { LoggerPort } from "@/domain/ports/logger.port";
import type { MetricsSourcePort } from "@/domain/ports/metrics.port";
import {
  appMetricsRegistry,
  applyOutboxJobCounts,
  PROMETHEUS_CONTENT_TYPE,
} from "@/infrastructure/metrics/app-metrics";
import { isMetricsTokenValid } from "@/infrastructure/metrics/metrics-auth";

/** Opções do servidor HTTP interno de métricas do worker (juliapontes#73). */
export interface WorkerMetricsServerOptions {
  /** Porta de escuta no container (`WORKER_METRICS_PORT`; 0 só em testes → porta efêmera). */
  readonly port: number;
  /** Conteúdo de `METRICS_TOKEN`; ausente/vazio → toda requisição recebe 401 (fail closed). */
  readonly token: string | undefined;
  /** Callback assíncrono executado antes de cada render (ex.: refresh dos gauges de outbox). */
  readonly collect?: () => Promise<void>;
  /** Interface de escuta (padrão `0.0.0.0`; o compose não publica portas no host). */
  readonly host?: string;
  /** Logger estruturado para falhas de coleta/erros do servidor. */
  readonly logger?: LoggerPort;
}

function sendText(
  response: ServerResponse,
  status: number,
  body: string,
  extraHeaders: Readonly<Record<string, string>> = {},
): void {
  response.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  response.end(body);
}

async function handleMetricsRequest(
  request: IncomingMessage,
  response: ServerResponse,
  options: WorkerMetricsServerOptions,
): Promise<void> {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (url.pathname !== "/metrics") {
    sendText(response, 404, "Not Found\n");
    return;
  }
  if ((request.method ?? "GET").toUpperCase() !== "GET") {
    sendText(response, 405, "Method Not Allowed\n", { Allow: "GET" });
    return;
  }
  const authorized = isMetricsTokenValid(
    request.headers.authorization ?? null,
    url.searchParams.get("token"),
    options.token,
  );
  if (!authorized) {
    sendText(response, 401, "Unauthorized\n", { "WWW-Authenticate": 'Bearer realm="metrics"' });
    return;
  }

  if (options.collect) {
    try {
      await options.collect();
    } catch (error) {
      applyOutboxJobCounts(null);
      options.logger?.warn("worker.metrics_collect_failed", { error });
    }
  }

  response.writeHead(200, {
    "Content-Type": PROMETHEUS_CONTENT_TYPE,
    "Cache-Control": "no-store",
  });
  response.end(appMetricsRegistry.render());
}

/**
 * Cria a função de refresh dos gauges de `outbox_jobs` a partir da fonte PostgreSQL.
 * Nunca lança: em falha incrementa `metrics_collection_errors_total{source="outbox"}`,
 * mantém os gauges anteriores e registra `worker.metrics_collect_failed` (warn).
 *
 * @param source Porta de leitura das métricas de runtime (`PgMetricsAdapter` no worker).
 * @param logger Logger estruturado injetado.
 * @returns Callback assíncrono idempotente para usar no scrape e após cada ciclo do outbox.
 * @throws Nunca lança (erros da fonte viram métrica + log).
 * @example
 * const refresh = createOutboxGaugeRefresher(new PgMetricsAdapter(url, clock), logger);
 * await refresh(); // outbox_jobs{status="..."} atualizado no registry do worker
 */
export function createOutboxGaugeRefresher(
  source: MetricsSourcePort,
  logger?: LoggerPort,
): () => Promise<void> {
  return async (): Promise<void> => {
    try {
      applyOutboxJobCounts(await source.countOutboxJobsByStatus());
    } catch (error) {
      applyOutboxJobCounts(null);
      logger?.warn("worker.metrics_collect_failed", { error });
    }
  };
}

/**
 * Sobe o servidor HTTP interno do worker (`GET /metrics`, formato Prometheus 0.0.4) protegido
 * por `METRICS_TOKEN` (`Authorization: Bearer` ou `?token=`, comparação em tempo constante).
 * Escuta apenas na rede interna do compose (`WORKER_METRICS_PORT`, padrão 9464; nenhuma porta
 * publicada no host). `404` para outros paths, `405` para métodos ≠ GET.
 *
 * @param options Porta, token, callback de coleta, host e logger.
 * @returns Instância `Server` já em processo de escuta (chame `server.close()` no shutdown).
 * @throws Erro de bind é emitido como evento `"error"` no `Server` retornado (não síncrono).
 * @example
 * const server = startWorkerMetricsServer({
 *   port: 9464,
 *   token: env.METRICS_TOKEN,
 *   collect: refreshOutboxGauges,
 *   logger,
 * });
 * // Prometheus (rede interna): GET http://worker:9464/metrics  Authorization: Bearer <token>
 */
export function startWorkerMetricsServer(options: WorkerMetricsServerOptions): Server {
  const server = createServer((request, response) => {
    void handleMetricsRequest(request, response, options).catch((error: unknown) => {
      options.logger?.error("worker.metrics_request_failed", { error });
      if (!response.headersSent) {
        sendText(response, 500, "Internal Server Error\n");
      } else {
        response.end();
      }
    });
  });
  server.listen(options.port, options.host ?? "0.0.0.0");
  return server;
}
