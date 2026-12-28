import { describe, expect, it } from "vitest";
import {
  Counter,
  Gauge,
  Histogram,
  MetricsRegistry,
  PROMETHEUS_CONTENT_TYPE,
} from "@/infrastructure/metrics/prometheus";

describe("Prometheus text exposition — primitivas do registry (juliapontes#73)", () => {
  it("expoene o content-type do formato Prometheus 0.0.4", () => {
    expect(PROMETHEUS_CONTENT_TYPE).toBe("text/plain; version=0.0.4; charset=utf-8");
  });

  it("Counter soma incrementos por conjunto de labels e renderiza HELP/TYPE/série", () => {
    const counter = new Counter("http_requests_total", "Total de requisições HTTP.");
    counter.inc({ method: "GET", route: "/api/health", status: "200" });
    counter.inc({ method: "GET", route: "/api/health", status: "200" }, 2);
    counter.inc({ method: "POST", route: "/api/login", status: "401" });

    expect(counter.get({ method: "GET", route: "/api/health", status: "200" })).toBe(3);
    expect(counter.get({ method: "DELETE", route: "/api/x", status: "500" })).toBe(0);
    expect(counter.render()).toBe(
      [
        "# HELP http_requests_total Total de requisições HTTP.",
        "# TYPE http_requests_total counter",
        'http_requests_total{method="GET",route="/api/health",status="200"} 3',
        'http_requests_total{method="POST",route="/api/login",status="401"} 1',
        "",
      ].join("\n"),
    );
  });

  it("Counter rejeita incremento negativo (métrica monotônica)", () => {
    const counter = new Counter("c_total", "Contador.");
    expect(() => counter.inc({}, -1)).toThrow(RangeError);
  });

  it("Gauge sobrescreve o valor, aceita zero/float e formata +Inf/NaN", () => {
    const gauge = new Gauge("outbox_jobs", "Jobs por status.");
    gauge.set(0, { status: "PENDING" });
    gauge.set(12.5, { status: "DEAD_LETTER" });
    gauge.set(Number.POSITIVE_INFINITY, { status: "RUNNING" });
    gauge.set(Number.NaN, { status: "COMPLETED" });

    expect(gauge.get({ status: "DEAD_LETTER" })).toBe(12.5);
    expect(gauge.render()).toBe(
      [
        "# HELP outbox_jobs Jobs por status.",
        "# TYPE outbox_jobs gauge",
        'outbox_jobs{status="PENDING"} 0',
        'outbox_jobs{status="DEAD_LETTER"} 12.5',
        'outbox_jobs{status="RUNNING"} +Inf',
        'outbox_jobs{status="COMPLETED"} NaN',
        "",
      ].join("\n"),
    );
  });

  it("Histogram acumula buckets (le), soma e contagem por labels", () => {
    const histogram = new Histogram("http_request_duration_seconds", "Latência.", [0.1, 1]);
    histogram.observe({ route: "/a" }, 0.05);
    histogram.observe({ route: "/a" }, 0.5);
    histogram.observe({ route: "/a" }, 2);

    expect(histogram.render()).toBe(
      [
        "# HELP http_request_duration_seconds Latência.",
        "# TYPE http_request_duration_seconds histogram",
        'http_request_duration_seconds_bucket{route="/a",le="0.1"} 1',
        'http_request_duration_seconds_bucket{route="/a",le="1"} 2',
        'http_request_duration_seconds_bucket{route="/a",le="+Inf"} 3',
        'http_request_duration_seconds_sum{route="/a"} 2.55',
        'http_request_duration_seconds_count{route="/a"} 3',
        "",
      ].join("\n"),
    );
  });

  it("Histogram sem observações renderiza somente HELP/TYPE", () => {
    const histogram = new Histogram("sem_dados_seconds", "Vazio.", [1]);
    expect(histogram.render()).toBe(
      ["# HELP sem_dados_seconds Vazio.", "# TYPE sem_dados_seconds histogram", ""].join("\n"),
    );
  });

  it("escapa barras, aspas e quebras de linha em valores de label", () => {
    const gauge = new Gauge("g", "Escapes.");
    gauge.set(1, { path: 'a\\b "c"\nd' });
    expect(gauge.render()).toContain('g{path="a\\\\b \\"c\\"\\nd"} 1');
  });

  it("valida nome de métrica/label e buckets crescentes", () => {
    expect(() => new Counter("1invalido", "x")).toThrow();
    expect(() => new Counter("valido", "x").inc({ "label-ruim": "v" })).toThrow();
    expect(() => new Histogram("h", "x", [1, 0.5])).toThrow();
    expect(() => new Histogram("h", "x", [1, 1])).toThrow();
  });

  it("MetricsRegistry registra métricas, renderiza em ordem e reseta séries sem perder definições", () => {
    const registry = new MetricsRegistry();
    const counter = registry.counter("app_events_total", "Eventos.");
    const gauge = registry.gauge("app_up", "Up.");
    registry.histogram("app_seconds", "Tempo.", [1]);

    expect(registry.render()).toBe(
      [
        "# HELP app_events_total Eventos.",
        "# TYPE app_events_total counter",
        "# HELP app_up Up.",
        "# TYPE app_up gauge",
        "# HELP app_seconds Tempo.",
        "# TYPE app_seconds histogram",
        "",
      ].join("\n"),
    );

    counter.inc({ kind: "a" });
    gauge.set(1);
    expect(registry.render()).toContain('app_events_total{kind="a"} 1');

    registry.reset();
    expect(counter.get({ kind: "a" })).toBe(0);
    expect(gauge.get()).toBe(0);
    expect(registry.render()).not.toContain('app_events_total{kind="a"}');

    expect(() => registry.counter("app_up", "Duplicada.")).toThrow();
    expect(() => new MetricsRegistry().render()).not.toContain("# HELP");
  });
});
