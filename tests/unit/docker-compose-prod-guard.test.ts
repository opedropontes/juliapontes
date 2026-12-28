import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const PROD = readFileSync(resolve(ROOT, "docker-compose.prod.yml"), "utf8");
const DEV = readFileSync(resolve(ROOT, "docker-compose.yml"), "utf8");

/** Remove linhas de comentário (`#`) preservando a indentação estrutural do YAML. */
function stripComments(source: string): string {
  return source
    .split(/\r?\n/u)
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
}

/**
 * Guarda da topologia de produção (runbook Dia 2 §1 · juliapontes#67).
 * Trava contra drift: nenhuma porta publicada, limites de RAM e logging
 * rotacionado do runbook, observabilidade atrás de `profiles`, e o
 * `docker-compose.yml` de desenvolvimento intacto.
 */
describe("docker-compose.prod.yml — topologia completa (juliapontes#67)", () => {
  const prodCode = stripComments(PROD);

  it("declara os serviços essenciais e a stack de observabilidade", () => {
    const required = [
      "app:",
      "worker:",
      "postgres:",
      "cloudflared:",
      "prometheus:",
      "loki:",
      "grafana:",
      "otel-collector:",
      "cadvisor:",
      "node-exporter:",
    ];
    for (const svc of required) {
      expect(PROD, `serviço ${svc} ausente`).toContain(`\n  ${svc}\n`);
    }
  });

  it("NUNCA publica portas: a borda é o cloudflared (nunca 5432 exposta)", () => {
    expect(prodCode).not.toMatch(/^\s*ports:/mu);
    // Acesso interno documentado via `expose:` (não publica no host).
    expect(prodCode).toMatch(/^\s*expose:/mu);
    expect(prodCode).toContain('expose:\n      - "5432"');
  });

  it("aplica os limites de RAM do runbook §1", () => {
    expect(prodCode).toMatch(/app:[\s\S]*?mem_limit: 2g/u);
    expect(prodCode).toMatch(/worker:[\s\S]*?mem_limit: 1536m/u);
    expect(prodCode).toMatch(/postgres:[\s\S]*?mem_limit: 4g/u);
    expect(prodCode).toMatch(/cloudflared:[\s\S]*?mem_limit: 128m/u);
  });

  it("rotaciona logs (json-file 10m × 3) em todos os containers", () => {
    expect(PROD).toMatch(/x-logging: &default-logging[\s\S]*?driver: "json-file"/u);
    expect(PROD).toContain('max-size: "10m"');
    expect(PROD).toContain('max-file: "3"');
    // Um `logging: *default-logging` por serviço (10 no total).
    const logRefs = PROD.match(/logging: \*default-logging/gu) ?? [];
    expect(logRefs).toHaveLength(10);
  });

  it("mantém a stack de observabilidade atrás do profile `observability`", () => {
    const profileRefs = PROD.match(/profiles: \["observability"\]/gu) ?? [];
    expect(profileRefs).toHaveLength(6);
  });

  it("injeta segredos por variável de ambiente, sem hardcode, com DATABASE_URL interna", () => {
    expect(prodCode).toContain("TUNNEL_TOKEN: ${TUNNEL_TOKEN}");
    expect(prodCode).toContain("DATABASE_URL: postgresql://");
    expect(prodCode).toContain("@postgres:5432/");
    // Sem host `127.0.0.1` como destino de banco em produção.
    expect(prodCode).not.toMatch(/DATABASE_URL:[\s\S]*?127\.0\.0\.1/u);
  });

  it("deixa o docker-compose.yml de desenvolvimento intacto", () => {
    expect(DEV).toContain("postgres:");
    expect(DEV).toContain("127.0.0.1:5432:5432");
    for (const svc of ["app:", "worker:", "cloudflared:", "prometheus:"]) {
      expect(DEV, `dev não deveria conter ${svc}`).not.toContain(`\n  ${svc}\n`);
    }
  });
});
