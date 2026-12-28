import { OUTBOX_JOB_STATUSES, type CollectedMetrics } from "@/domain/ports/metrics.port";
import {
  DEFAULT_HISTOGRAM_BUCKETS,
  MetricsRegistry,
  PROMETHEUS_CONTENT_TYPE,
} from "@/infrastructure/metrics/prometheus";

export { PROMETHEUS_CONTENT_TYPE };

/** Teto de comprimento do pathname aceito no label `route` (paths maiores caem em `other`). */
const MAX_PATHNAME_LENGTH = 256;
/** Segmento acima deste tamanho é tratado como identificador dinâmico (`:id`). */
const MAX_STATIC_SEGMENT_LENGTH = 24;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const NUMERIC_ID_RE = /^\d+$/u;
/** Segmentos estáticos de rota: minúsculas, dígitos e hífen começando por letra. */
const STATIC_SEGMENT_RE = /^[a-z][a-z0-9-]*$/u;
const KNOWN_HTTP_METHODS: ReadonlySet<string> = new Set([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
]);

/**
 * Registry único de métricas da aplicação (app + worker). Em cada processo o registry
 * acumula as séries do processo; o endpoint `/api/metrics` (e o `/metrics` do worker)
 * renderiza o documento Prometheus a partir dele.
 */
export const appMetricsRegistry = new MetricsRegistry();

/** Total de requisições HTTP por método, rota normalizada e status (juliapontes#73). */
export const httpRequestsTotal = appMetricsRegistry.counter(
  "http_requests_total",
  "Total de requisicoes HTTP por metodo, rota normalizada e status.",
);

/** Histograma de latência das requisições HTTP em segundos (labels: método e rota normalizada). */
export const httpRequestDurationSeconds = appMetricsRegistry.histogram(
  "http_request_duration_seconds",
  "Duracao das requisicoes HTTP em segundos por metodo e rota normalizada.",
  DEFAULT_HISTOGRAM_BUCKETS,
);

/** Jobs na fila `outbox_jobs` por status (PENDING, RUNNING, COMPLETED, DEAD_LETTER). */
export const outboxJobsGauge = appMetricsRegistry.gauge(
  "outbox_jobs",
  "Jobs na fila outbox_jobs por status (PENDING, RUNNING, COMPLETED, DEAD_LETTER).",
);

/** Idade em segundos do último heartbeat do worker (`+Inf` quando ausente/desconhecida). */
export const workerHeartbeatAgeSecondsGauge = appMetricsRegistry.gauge(
  "worker_heartbeat_age_seconds",
  "Idade em segundos do ultimo heartbeat do worker (background-worker); +Inf quando ausente.",
);

/** Status de saúde por check (`overall`, `database`, `worker_heartbeat`): 1 = up, 0 = degraded/down. */
export const healthStatusGauge = appMetricsRegistry.gauge(
  "health_status",
  "Status de saude (1 = up, 0 = degraded/down) por check: overall, database, worker_heartbeat.",
);

/** Falhas de coleta de runtime contabilizadas por fonte (`outbox`, `heartbeat`). */
export const metricsCollectionErrorsTotal = appMetricsRegistry.counter(
  "metrics_collection_errors_total",
  "Falhas ao coletar metricas de runtime no scrape, por fonte (outbox, heartbeat).",
);

/**
 * Normaliza o método HTTP para um conjunto fechado de labels (métodos exóticos → `OTHER`).
 *
 * @param method Método bruto da requisição (ex.: `"get"`, `"POST"`).
 * @returns Método em maiúsculas quando conhecido; `"OTHER"` caso contrário.
 * @throws Nunca lança.
 * @example normalizeHttpMethod("post"); // => "POST"
 * @example normalizeHttpMethod("PROPFIND"); // => "OTHER"
 */
export function normalizeHttpMethod(method: string): string {
  const upper = method.trim().toUpperCase();
  return KNOWN_HTTP_METHODS.has(upper) ? upper : "OTHER";
}

/**
 * Normaliza o pathname da requisição em um label `route` de baixa cardinalidade
 * (substitui IDs dinâmicos — UUID, numérico, código longo/misturado — por `:id`).
 * Paths fora de `/api/`, vazios ou acima de 256 caracteres caem em `other`.
 *
 * @param pathname Pathname bruto (`request.nextUrl.pathname`, com ou sem query string).
 * @returns Rota normalizada (`/api/.../:id/...`) ou `"other"`.
 * @throws Nunca lança.
 * @example normalizeRouteLabel("/api/admin/users/3f1c2a9e-8b7d-4c1e-9f2a-1b2c3d4e5f60/role");
 * // => "/api/admin/users/:id/role"
 * @example normalizeRouteLabel("/api/booking/slots?date=2027-01-04"); // => "/api/booking/slots"
 */
export function normalizeRouteLabel(pathname: string): string {
  const path = pathname.split(/[?#]/u, 1)[0] ?? "";
  if (path.length > MAX_PATHNAME_LENGTH || !path.startsWith("/api/")) {
    return "other";
  }
  const segments = path.split("/").filter((segment) => segment.length > 0);
  if (segments.length === 0) {
    return "other";
  }
  const normalized = segments.map((segment) =>
    UUID_RE.test(segment) ||
    NUMERIC_ID_RE.test(segment) ||
    segment.length > MAX_STATIC_SEGMENT_LENGTH ||
    !STATIC_SEGMENT_RE.test(segment)
      ? ":id"
      : segment,
  );
  return `/${normalized.join("/")}`;
}

/**
 * Registra uma requisição HTTP no counter `http_requests_total` e no histograma
 * `http_request_duration_seconds`. Chamado no `finally` de `withRouteHandler`.
 *
 * @param input Método, rota normalizada, status HTTP e duração em segundos.
 * @returns Nada (efeito colateral nos gauges do registry).
 * @throws Nunca lança para entradas válidas; duração negativa/NaN é tratada como 0.
 * @example
 * recordHttpRequest({ method: "GET", route: "/api/health", status: 200, durationSeconds: 0.012 });
 */
export function recordHttpRequest(input: {
  readonly method: string;
  readonly route: string;
  readonly status: number;
  readonly durationSeconds: number;
}): void {
  const labels = { method: normalizeHttpMethod(input.method), route: input.route };
  httpRequestsTotal.inc({ ...labels, status: String(input.status) });
  const seconds =
    Number.isFinite(input.durationSeconds) && input.durationSeconds >= 0
      ? input.durationSeconds
      : 0;
  httpRequestDurationSeconds.observe(labels, seconds);
}

/**
 * Publica o gauge `outbox_jobs` para todos os status a partir da contagem coletada.
 * Quando `counts` é `null` (falha na coleta), não sobrescreve os gauges com zero falso e
 * incrementa `metrics_collection_errors_total{source="outbox"}`.
 *
 * @param counts Contagem status → total, ou `null` em falha de coleta.
 * @returns Nada (efeito colateral nos gauges do registry).
 * @throws Nunca lança.
 * @example applyOutboxJobCounts({ PENDING: 4, RUNNING: 1, COMPLETED: 10, DEAD_LETTER: 0 });
 */
export function applyOutboxJobCounts(
  counts: Readonly<Record<string, number>> | null,
): void {
  if (!counts) {
    metricsCollectionErrorsTotal.inc({ source: "outbox" });
    return;
  }
  for (const status of OUTBOX_JOB_STATUSES) {
    outboxJobsGauge.set(counts[status] ?? 0, { status });
  }
}

/**
 * Aplica um snapshot coletado por `CollectMetricsUseCase` nos gauges Prometheus:
 * `outbox_jobs{status}`, `worker_heartbeat_age_seconds` (`+Inf` quando ausente/desconhecida) e
 * `health_status{check}` (1 = up, 0 = degraded/down). Falhas de fonte incrementam
 * `metrics_collection_errors_total` sem zerar gauges de outbox.
 *
 * @param collected Snapshot retornado pelo caso de uso de coleta.
 * @returns Nada (efeito colateral nos gauges do registry).
 * @throws Nunca lança.
 * @example
 * applyCollectedMetrics(collected); // gauges atualizados; appMetricsRegistry.render() pronto
 */
export function applyCollectedMetrics(collected: CollectedMetrics): void {
  applyOutboxJobCounts(collected.outboxJobsByStatus);
  if (collected.failures.includes("heartbeat")) {
    metricsCollectionErrorsTotal.inc({ source: "heartbeat" });
  }
  workerHeartbeatAgeSecondsGauge.set(collected.workerHeartbeatAgeSeconds ?? Number.POSITIVE_INFINITY);

  const { checks, status } = collected.health;
  healthStatusGauge.set(status === "ok" ? 1 : 0, { check: "overall" });
  healthStatusGauge.set(checks.database === "up" ? 1 : 0, { check: "database" });
  healthStatusGauge.set(checks.workerHeartbeat === "up" ? 1 : 0, { check: "worker_heartbeat" });
}
