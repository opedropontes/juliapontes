import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { afterAll, describe, expect, it } from "vitest";
import {
  CATEGORY_KEYS,
  LighthouseReportError,
  formatScore,
  renderMarkdown,
  runSummary,
  summarizeReports,
} from "../../scripts/ops/lighthouse-summary.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
const read = (rel: string): string => readFileSync(resolve(ROOT, rel), "utf8");

const WORKFLOW = read(".github/workflows/lighthouse.yml");
const GITIGNORE = read(".gitignore");

/** Remove linhas de comentário (`#`) preservando a estrutura do YAML. */
function stripComments(source: string): string {
  return source
    .split(/\r?\n/u)
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
}

const CODE = stripComments(WORKFLOW);

interface LhciAssertion {
  minScore: number;
  aggregationMethod?: string;
}
type LhciAssertions = Record<string, [string, LhciAssertion]>;

const CONFIG = JSON.parse(read("lighthouserc.json")) as {
  ci: {
    collect: { url: string[]; numberOfRuns: number; settings: { chromeFlags: string } };
    assert: { assertions: LhciAssertions };
    upload: { target: string; outputDir: string };
  };
};

const ROUTES = ["/pt", "/pt/cursos", "/pt/blog", "/pt/entrar"];
const ORIGIN = "http://127.0.0.1:3000";

/**
 * Guarda do Lighthouse CI (juliapontes#76 · Fase 10/#11).
 * Trava contra drift: budgets definidos no `lighthouserc.json`, workflow com as 4 rotas
 * chave, app REAL local (Postgres + migrate + seed + build standalone), artifact,
 * actions pinadas por SHA, menor privilégio, zero segredo — e a referência de que a
 * a11y funcional (axe) já é coberta em `tests/e2e/a11y.spec.ts`.
 */
describe("lighthouserc.json — budgets do Lighthouse CI (juliapontes#76)", () => {
  it("define os budgets das 4 categorias com os limiares documentados", () => {
    const assertions = CONFIG.ci.assert.assertions;
    expect(Object.keys(assertions).sort()).toEqual(
      ["categories:accessibility", "categories:best-practices", "categories:performance", "categories:seo"].sort(),
    );
    // Cada budget é um gate (`error`) — não apenas um aviso.
    for (const value of Object.values(assertions)) {
      expect(value[0]).toBe("error");
    }
    expect(assertions["categories:performance"]?.[1].minScore).toBe(0.85);
    // Piso de a11y sugerido pela issue (#76: "ex.: a11y ≥ 0.95").
    expect(assertions["categories:accessibility"]?.[1].minScore).toBeGreaterThanOrEqual(0.95);
    expect(assertions["categories:best-practices"]?.[1].minScore).toBe(0.9);
    expect(assertions["categories:seo"]?.[1].minScore).toBe(0.9);
  });

  it("mede exatamente as rotas-chave da issue, no app local", () => {
    expect(CONFIG.ci.collect.url).toEqual(ROUTES.map((route) => `${ORIGIN}${route}`));
    // Nenhuma URL externa: só o app servido no próprio runner.
    for (const url of CONFIG.ci.collect.url) {
      expect(url.startsWith(`${ORIGIN}/`)).toBe(true);
    }
  });

  it("mede 3 execuções por rota e agrega os budgets pela mediana (robustez à variância do runner)", () => {
    // 1 corrida isolada num runner de 2 vCPUs é ruidosa (o 1º /pt a frio marcou TBT
    // 850 ms → Perf 80, enquanto as rotas seguintes marcaram 30–40 ms). Com 3 corridas
    // e mediana, um pico isolado não reprova o gate; uma regressão real reprova.
    expect(CONFIG.ci.collect.numberOfRuns).toBe(3);
    for (const [key, value] of Object.entries(CONFIG.ci.assert.assertions)) {
      expect(value[1].aggregationMethod, `budget ${key} sem aggregationMethod`).toBe("median");
    }
  });

  it("sempre roda com Chrome headless sem sandbox e grava os relatórios em disco", () => {
    expect(CONFIG.ci.collect.settings.chromeFlags).toContain("--headless=new");
    expect(CONFIG.ci.collect.settings.chromeFlags).toContain("--no-sandbox");
    expect(CONFIG.ci.upload).toEqual({ target: "filesystem", outputDir: ".lighthouseci" });
  });
});

describe(".github/workflows/lighthouse.yml — Lighthouse CI (juliapontes#76)", () => {
  it("é YAML válido e dispara em PR/push para main (+ manual)", () => {
    const doc = parseYaml(WORKFLOW) as { name?: string; on?: Record<string, unknown>; jobs?: unknown };
    expect(doc.name).toBe("Lighthouse CI (Performance & A11y budgets)");
    expect(Object.keys(doc.on ?? {}).sort()).toEqual(["pull_request", "push", "workflow_dispatch"]);
    expect(CODE).toMatch(/^ {2}push:\n {4}branches: \[main\]/mu);
    expect(CODE).toMatch(/^ {2}pull_request:\n {4}branches: \[main\]/mu);
  });

  it("roda em menor privilégio e sem nenhum segredo", () => {
    expect(CODE).toMatch(/permissions:\n {2}contents: read/u);
    expect(CODE).not.toMatch(/\$\{\{ secrets\./u);
    expect(CODE).not.toMatch(/ghp_[A-Za-z0-9]{20,}/u);
    expect(CODE).not.toMatch(/Bearer [A-Za-z0-9._-]{16,}/u);
  });

  it("sobe o app REAL local: Postgres + migrate + seed + build standalone", () => {
    expect(CODE).toContain("pgvector/pgvector:0.8.0-pg16");
    expect(CODE).toMatch(/DATABASE_URL: postgresql:\/\//u);
    for (const step of ["npm ci", "npm run db:migrate", "npm run db:seed", "npm run build"]) {
      expect(CODE, `step ausente: ${step}`).toContain(step);
    }
    expect(CODE).toContain("node scripts/serve-standalone.mjs");
    expect(CODE).toContain("http://127.0.0.1:3000/pt");
  });

  it("aplica os budgets pelo @lhci/cli autorun com a versão pinada", () => {
    expect(CODE).toContain("npx --yes @lhci/cli@0.18.0 autorun");
    // Versão não pode ficar flutuando em `@latest`/sem versão.
    expect(CODE).not.toMatch(/@lhci\/cli(?!@\d)/u);
    // O resumo em tabela vai para o job summary e falha fechado sem relatórios.
    expect(CODE).toContain("node scripts/ops/lighthouse-summary.mjs .lighthouseci");
    expect(CODE).toContain("--summary-file \"$GITHUB_STEP_SUMMARY\"");
    expect(CODE).toContain("node scripts/ops/lighthouse-summary.mjs --self-test");
  });

  it("publica o relatório como artifact mesmo em falha do gate", () => {
    expect(CODE).toContain("actions/upload-artifact@");
    expect(CODE).toMatch(/if: \$\{\{ !cancelled\(\) \}\}/u);
    expect(CODE).toMatch(/path: \.lighthouseci\//u);
    expect(CODE).toContain("retention-days: 14");
    // `.lighthouseci` é diretório OCULTO: sem `include-hidden-files: true` o
    // upload-artifact v7 ignora o path e nenhum relatório é publicado (run 52215642584:
    // "No files were found with the provided path: .lighthouseci/").
    expect(CODE).toMatch(/include-hidden-files: true/u);
  });

  it("documenta que a a11y funcional (axe) já é coberta em tests/e2e/a11y.spec.ts", () => {
    expect(WORKFLOW).toMatch(/tests\/e2e\/a11y\.spec\.ts/u);
    expect(WORKFLOW).toMatch(/axe/u);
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

  it("não versiona o diretório de relatórios do Lighthouse", () => {
    expect(GITIGNORE).toMatch(/^\.lighthouseci\/$/mu);
  });
});

describe("scripts/ops/lighthouse-summary.mjs — resumo e fail-closed (juliapontes#76)", () => {
  const scratch = mkdtempSync(join(tmpdir(), "lhci-summary-"));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));

  const sampleRun = (url: string, seo: number) => ({
    finalDisplayedUrl: url,
    categories: {
      performance: { score: 1 },
      accessibility: { score: 1 },
      "best-practices": { score: 1 },
      seo: { score: seo },
    },
    audits: {
      "largest-contentful-paint": { displayValue: "1.2 s" },
      "cumulative-layout-shift": { displayValue: "0" },
      "total-blocking-time": { displayValue: "10 ms" },
    },
  });

  it("cobre as 4 categorias e normaliza score/URL", () => {
    expect([...CATEGORY_KEYS]).toEqual(["performance", "accessibility", "best-practices", "seo"]);
    writeFileSync(join(scratch, "lhr-a.json"), JSON.stringify(sampleRun(`${ORIGIN}/pt`, 0.92)));
    const summary = summarizeReports(scratch);
    expect(summary.runs).toHaveLength(1);
    expect(summary.runs[0]?.url).toBe(`${ORIGIN}/pt`);
    expect(summary.runs[0]?.scores.seo).toBe(0.92);
    expect(summary.runs[0]?.metrics.lcp).toBe("1.2 s");
  });

  it("renderiza a tabela Markdown com rota e percentuais", () => {
    const markdown = renderMarkdown(summarizeReports(scratch));
    expect(markdown).toContain("Lighthouse CI — Performance & A11y budgets (juliapontes#76)");
    expect(markdown).toContain(`${ORIGIN}/pt`);
    expect(markdown).toContain("| 100 |");
    expect(markdown).toContain("92");
  });

  it("formata scores ausentes como travessão", () => {
    expect(formatScore(1)).toBe("100");
    expect(formatScore(0.925)).toBe("93");
    expect(formatScore(null)).toBe("—");
  });

  it("falha fechado (exit 2) sem relatórios ou com JSON inválido", () => {
    const empty = mkdtempSync(join(tmpdir(), "lhci-empty-"));
    expect(() => summarizeReports(empty)).toThrow(LighthouseReportError);
    expect(runSummary(empty)).toBe(2);
    expect(runSummary(join(scratch, "inexistente"))).toBe(2);
    expect(runSummary(undefined)).toBe(2);

    const bad = mkdtempSync(join(tmpdir(), "lhci-bad-"));
    writeFileSync(join(bad, "lhr-b.json"), "{ não é json");
    expect(() => summarizeReports(bad)).toThrow(LighthouseReportError);
    rmSync(empty, { recursive: true, force: true });
    rmSync(bad, { recursive: true, force: true });
  });

  it("retorna 0 e anexa o resumo em Markdown quando há relatórios", () => {
    const summaryFile = join(scratch, "summary.md");
    writeFileSync(summaryFile, "");
    expect(runSummary(scratch, { summaryFile })).toBe(0);
    expect(readFileSync(summaryFile, "utf8")).toContain("Lighthouse CI — Performance & A11y budgets");
  });
});
