import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { afterAll, describe, expect, it } from "vitest";
import {
  BLOCKING_RISK_CODE,
  DastReportError,
  assertScanCovered,
  evaluateReport,
  runGate,
} from "../../scripts/ops/dast-gate.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
const read = (rel: string): string => readFileSync(resolve(ROOT, rel), "utf8");

const DAST = read(".github/workflows/dast.yml");
const GITIGNORE = read(".gitignore");

/** Remove linhas de comentário (`#`) preservando a estrutura do YAML. */
function stripComments(source: string): string {
  return source
    .split(/\r?\n/u)
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
}

const CODE = stripComments(DAST);

/**
 * Guarda do DAST (juliapontes#75 · Fase 10/#11).
 * Trava contra drift: YAML válido, disparo manual + semanal, target LOCAL (loopback,
 * sem staging externo), Postgres + migrations + seed + build antes do scan, relatório
 * como artifact, actions pinadas por SHA, permissões mínimas e ZERO segredo hardcoded.
 */
describe(".github/workflows/dast.yml — DAST OWASP ZAP baseline (juliapontes#75)", () => {
  it("é YAML válido e dispara por workflow_dispatch + agendamento semanal", () => {
    const doc = parseYaml(DAST) as { on?: Record<string, unknown>; name?: string; jobs?: unknown };
    expect(doc.name).toBe("DAST (OWASP ZAP Baseline)");
    expect(Object.keys(doc.on ?? {}).sort()).toEqual(["schedule", "workflow_dispatch"]);
    const schedule = (doc.on as { schedule: { cron: string }[] }).schedule;
    expect(schedule).toHaveLength(1);
    // Semanal (dia da semana fixo), não diário.
    expect(schedule[0]?.cron).toMatch(/^\d+ \d+ \* \* \d+$/u);
    // Não roda em push/pull_request (não é gate de PR).
    expect(CODE).not.toMatch(/^ {2}push:/mu);
    expect(CODE).not.toMatch(/pull_request/u);
  });

  it("roda em menor privilégio e sem nenhum segredo", () => {
    expect(CODE).toMatch(/permissions:\n {2}contents: read/u);
    expect(CODE).not.toMatch(/\$\{\{ secrets\./u);
    // Nenhum token/credencial em claro no workflow.
    expect(CODE).not.toMatch(/ghp_[A-Za-z0-9]{20,}/u);
    expect(CODE).not.toMatch(/Bearer [A-Za-z0-9._-]{16,}/u);
  });

  it("sobe o app REAL local: Postgres + migrate + seed + build standalone", () => {
    expect(CODE).toContain("pgvector/pgvector:0.8.0-pg16");
    expect(CODE).toMatch(/DATABASE_URL: postgresql:\/\//u);
    for (const step of ["npm ci", "npm run db:migrate", "npm run db:seed", "npm run build"]) {
      expect(CODE, `step ausente: ${step}`).toContain(step);
    }
    // Sobe o mesmo artefato de produção (standalone) e espera prontidão na home PT.
    expect(CODE).toContain("node scripts/serve-standalone.mjs");
    expect(CODE).toContain("http://127.0.0.1:3000");
  });

  it("escaneia apenas o alvo local (127.0.0.1) com a imagem do ZAP pinada por digest", () => {
    // Nenhum host externo pode ser alvo do scan.
    const externalHosts = DAST.match(/https?:\/\/(?!127\.0\.0\.1|api-sandbox\.asaas\.com)[\w.-]+/gu) ?? [];
    expect(externalHosts).toEqual([]);
    expect(CODE).toMatch(/-t "http:\/\/127\.0\.0\.1:3000"/u);
    expect(CODE).toMatch(/ghcr\.io\/zaproxy\/zaproxy@sha256:[0-9a-f]{64}/u);
    expect(CODE).not.toContain("zaproxy:stable");
    // Acesso loopback via rede host, sem publicar portas.
    expect(CODE).toContain("--network host");
    expect(CODE).toMatch(/report_json\.json/u);
  });

  it("publica o relatório como artifact mesmo em falha do gate", () => {
    expect(CODE).toContain("actions/upload-artifact@");
    expect(CODE).toMatch(/if: \$\{\{ !cancelled\(\) \}\}/u);
    expect(CODE).toMatch(/path: \$\{\{ env\.ZAP_REPORT_DIR \}\}\//u);
    expect(CODE).toContain("retention-days: 14");
  });

  it("documenta e aplica o critério de falha pelo gate em Node", () => {
    // O critério está documentado no cabeçalho do workflow …
    expect(DAST).toMatch(/Critério de falha/u);
    expect(DAST).toMatch(/risco ALTO \(riskcode >= 3\)/u);
    // … e é aplicado por dois passos: auto-verificação + relatório real.
    expect(CODE).toContain("node scripts/ops/dast-gate.mjs --self-test");
    expect(CODE).toContain('node scripts/ops/dast-gate.mjs "$ZAP_REPORT_DIR/report_json.json"');
    expect(CODE).toContain('--summary-file "$GITHUB_STEP_SUMMARY"');
  });

  it("pina todas as actions por SHA de 40 hex (padrão do ci.yml)", () => {
    const uses = CODE.match(/^\s*(?:- )?uses: .+$/gmu) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(3);
    for (const line of uses) {
      expect(line, `action sem pin por SHA: ${line.trim()}`).toMatch(
        /uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d+/u,
      );
    }
    expect(CODE).toContain("actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7");
    expect(CODE).toContain("actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7");
    expect(CODE).toContain("actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7");
  });

  it("não versiona o diretório de relatórios do DAST", () => {
    expect(GITIGNORE).toMatch(/^dast-reports\/$/mu);
  });
});

describe("scripts/ops/dast-gate.mjs — critério de falha (juliapontes#75)", () => {
  const scratch = mkdtempSync(join(tmpdir(), "dast-gate-"));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));

  const writeReport = (name: string, content: unknown): string => {
    const path = join(scratch, name);
    writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
    return path;
  };

  const zapReport = (alerts: { riskcode: string; alert?: string; count?: string }[]) => ({
    "@version": "2.16.1",
    site: [{ "@name": "http://127.0.0.1:3000", alerts }],
  });

  it("reprova (exit 1) quando há alerta de risco ALTO", () => {
    expect(BLOCKING_RISK_CODE).toBe(3);
    const path = writeReport("high.json", zapReport([{ riskcode: "3", alert: "X" }]));
    expect(runGate(path)).toBe(1);
  });

  it("aprova (exit 0) quando só há MÉDIO/BAIXO/INFO", () => {
    const path = writeReport(
      "medium.json",
      zapReport([
        { riskcode: "2", alert: "Médio" },
        { riskcode: "1", alert: "Baixo" },
        { riskcode: "0", alert: "Info" },
      ]),
    );
    expect(runGate(path)).toBe(0);
  });

  it("falha fechado (exit 2) quando o relatório está ausente, vazio ou inválido", () => {
    expect(runGate(join(scratch, "ausente.json"))).toBe(2);
    expect(runGate(writeReport("vazio.json", "   \n"))).toBe(2);
    expect(runGate(writeReport("truncado.json", '{"site": ['))).toBe(2);
    expect(runGate(undefined)).toBe(2);
  });

  it("falha fechado (exit 2) quando nenhum site foi escaneado (gate não pode ser vazio)", () => {
    const path = writeReport("sem-site.json", { site: [] });
    expect(runGate(path)).toBe(2);
    expect(() => assertScanCovered(evaluateReport({ site: [] }))).toThrow(DastReportError);
  });

  it("agrega risco/instâncias por alerta e anexa o resumo em Markdown", () => {
    const report = evaluateReport(
      zapReport([
        { riskcode: "3", alert: "Alto", count: "2" },
        { riskcode: "2", alert: "Médio", count: "3" },
      ]),
    );
    expect(report.sites).toBe(1);
    expect(report.blocking.map((alert) => alert.name)).toEqual(["Alto"]);
    expect(report.byRisk).toMatchObject({ 3: 1, 2: 1 });
    expect(report.instances).toBe(5);

    const summaryPath = join(scratch, "summary.md");
    writeFileSync(summaryPath, "");
    const path = writeReport("mixed.json", zapReport([{ riskcode: "3", alert: "Alto", count: "2" }]));
    expect(runGate(path, { summaryFile: summaryPath })).toBe(1);
    const summary = readFileSync(summaryPath, "utf8");
    expect(summary).toContain("DAST — OWASP ZAP Baseline (juliapontes#75)");
    expect(summary).toContain("| ALTO | Alto |");
  });

  it("rejeita raiz que não é objeto JSON", () => {
    expect(() => evaluateReport([1, 2])).toThrow(DastReportError);
    expect(() => evaluateReport(null)).toThrow(DastReportError);
  });
});
