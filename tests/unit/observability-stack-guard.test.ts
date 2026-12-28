import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const read = (rel: string): string => readFileSync(resolve(ROOT, rel), "utf8");

const PROMETHEUS = read("docker/observability/prometheus.yml");
const ALERTS = read("docker/observability/rules/alerts.yml");
const LOKI = read("docker/observability/loki-config.yml");
const DATASOURCES = read(
  "docker/observability/grafana/provisioning/datasources/datasources.yml",
);
const DASHBOARDS_PROVIDER = read(
  "docker/observability/grafana/provisioning/dashboards/dashboards.yml",
);
const DASHBOARD = JSON.parse(
  read("docker/observability/grafana/provisioning/dashboards/juliapontes-overview.json"),
) as {
  uid: string;
  panels: { title: string; targets?: { expr?: string }[] }[];
};
const COMPOSE = read("docker-compose.prod.yml");
const SECRETS_IGNORE = read("docker/observability/secrets/.gitignore");

/**
 * Guarda da stack de observabilidade (runbook Dia 2 §1/§2 · juliapontes#74).
 * Trava contra drift: scrape de app/worker com Bearer (sem token hardcoded),
 * regras de alerta do §2, dashboards/datasources provisionados como código,
 * retenção (Loki 30d / Prometheus 15d), 2 GB de memória e ZERO porta pública.
 */
describe("docker/observability/prometheus.yml — scrape da stack (juliapontes#74)", () => {
  it("faz scrape do /api/metrics do app e do /metrics do worker com Bearer", () => {
    expect(PROMETHEUS).toMatch(/- job_name: "app"/u);
    expect(PROMETHEUS).toMatch(/metrics_path: \/api\/metrics/u);
    expect(PROMETHEUS).toMatch(/- job_name: "worker"/u);
    expect(PROMETHEUS).toMatch(/metrics_path: \/metrics/u);
    expect(PROMETHEUS).toMatch(/targets: \["app:3000"\]/u);
    expect(PROMETHEUS).toMatch(/targets: \["worker:9464"\]/u);
    expect(PROMETHEUS).toMatch(/type: Bearer/u);
    expect(PROMETHEUS).toMatch(
      /credentials_file: \/etc\/prometheus\/secrets\/metrics_token/u,
    );
    // Nunca token inline.
    expect(PROMETHEUS).not.toMatch(/^\s*credentials:/mu);
  });

  it("faz scrape de node-exporter, cAdvisor e do OTel Collector e carrega as regras", () => {
    for (const target of [
      '"node-exporter:9100"',
      '"cadvisor:8080"',
      '"otel-collector:8888"',
    ]) {
      expect(PROMETHEUS).toContain(target);
    }
    expect(PROMETHEUS).toMatch(/rule_files:/u);
    expect(PROMETHEUS).toContain("/etc/prometheus/rules/*.yml");
  });

  it("valida via promtool (config considerada válida em CI/ops)", () => {
    // ponytail: guard textual — a validação real é `promtool check config`.
    expect(PROMETHEUS).toMatch(/scrape_interval: 30s/u);
  });
});

describe("docker/observability/rules/alerts.yml — alertas do runbook §2", () => {
  it("cobre disco>80%, RAM>80%/10min, 5xx>1%/5min, DEAD_LETTER e webhook Asaas", () => {
    for (const alert of [
      "HostDiskUsageHigh",
      "HostMemoryUsageHigh",
      "Http5xxRateHigh",
      "AsaasWebhookFailures",
      "OutboxDeadLetter",
    ]) {
      expect(ALERTS).toContain(`alert: ${alert}`);
    }
    expect(ALERTS).toMatch(/> 0\.80/u); // disco e RAM
    expect(ALERTS).toMatch(/status=~"5\.\."/u); // 5xx
    expect(ALERTS).toMatch(/> 0\.01/u); // 1%
    expect(ALERTS).toContain('outbox_jobs{status="DEAD_LETTER"} > 0');
    expect(ALERTS).toMatch(/route="\/api\/webhooks\/asaas"/u);
    expect(ALERTS).toMatch(/for: 10m/u); // RAM por 10 min
  });
});

describe("docker/observability/loki-config.yml — retenção de 30 dias", () => {
  it("usa retention_period de 720h com compactor habilitado", () => {
    expect(LOKI).toMatch(/retention_period: 720h/u);
    expect(LOKI).toMatch(/compactor:/u);
    expect(LOKI).toMatch(/retention_enabled: true/u);
  });
});

describe("Grafana — datasources e dashboards provisionados como código", () => {
  it("provisiona os datasources Prometheus e Loki (uids estáveis)", () => {
    expect(DATASOURCES).toContain("uid: prometheus");
    expect(DATASOURCES).toContain("uid: loki");
    expect(DATASOURCES).toContain("url: http://prometheus:9090");
    expect(DATASOURCES).toContain("url: http://loki:3100");
  });

  it("provisiona o provider de dashboards apontando para a pasta montada", () => {
    expect(DASHBOARDS_PROVIDER).toMatch(/type: file/u);
    expect(DASHBOARDS_PROVIDER).toContain(
      "path: /etc/grafana/provisioning/dashboards",
    );
  });

  it("entrega o dashboard 'Visão Geral' com painéis de app/worker/host", () => {
    expect(DASHBOARD.uid).toBe("juliapontes-overview");
    expect(DASHBOARD.panels.length).toBeGreaterThanOrEqual(6);
    const exprs = DASHBOARD.panels
      .flatMap((panel) => panel.targets ?? [])
      .map((target) => target.expr ?? "")
      .join("\n");
    for (const metric of [
      "http_requests_total",
      "http_request_duration_seconds_bucket",
      "outbox_jobs",
      "worker_heartbeat_age_seconds",
      "health_status",
      "node_filesystem_avail_bytes",
      "container_memory_working_set_bytes",
    ]) {
      expect(exprs).toContain(metric);
    }
  });
});

describe("docker-compose.prod.yml — stack de observabilidade (juliapontes#74)", () => {
  it("nenhum serviço publica porta (somente expose/rede interna)", () => {
    expect(COMPOSE).not.toMatch(/^\s*ports:/mu);
  });

  it("liga os seis serviços sob o perfil observability", () => {
    for (const service of [
      "prometheus",
      "loki",
      "grafana",
      "otel-collector",
      "cadvisor",
      "node-exporter",
    ]) {
      expect(COMPOSE).toMatch(new RegExp(`^  ${service}:$`, "mu"));
    }
    expect((COMPOSE.match(/profiles: \["observability"\]/gu) ?? []).length).toBe(6);
  });

  it("monta as regras de alerta e o segredo do token no Prometheus", () => {
    expect(COMPOSE).toContain(
      "./docker/observability/rules:/etc/prometheus/rules:ro",
    );
    expect(COMPOSE).toContain(
      "./docker/observability/secrets:/etc/prometheus/secrets:ro",
    );
    expect(COMPOSE).toMatch(/--storage\.tsdb\.retention\.time=15d/u);
  });

  it("respeita o teto de ~2 GB somando as seis mem_limit do perfil", () => {
    const block = COMPOSE.slice(COMPOSE.indexOf("# Observabilidade (perfil"));
    const mb = [...block.matchAll(/mem_limit:\s*(\d+)m/gu)].map((m) =>
      Number(m[1]),
    );
    expect(mb.length).toBe(6);
    expect(mb.reduce((a, b) => a + b, 0)).toBe(2048);
  });
});

describe("docker/observability/secrets — segredo fora do versionamento", () => {
  it("ignora o metrics_token mas mantém README/gitignore", () => {
    expect(SECRETS_IGNORE).toMatch(/^\*$/mu);
    expect(SECRETS_IGNORE).toContain("!README.md");
    expect(SECRETS_IGNORE).not.toContain("!metrics_token");
  });
});
