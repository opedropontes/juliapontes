#!/usr/bin/env node
/**
 * Resumo dos relatórios do Lighthouse CI — juliapontes#76 (Fase 10 / #11).
 *
 * O critério de falha (os budgets) mora no `lighthouserc.json` (`ci.assert.assertions`)
 * e é aplicado pelo próprio `@lhci/cli autorun`. Este script NÃO reimplementa o critério;
 * ele faz duas coisas sobre os relatórios já gerados em `.lighthouseci/`:
 *
 *   1. publica uma tabela Markdown no `$GITHUB_STEP_SUMMARY` (scores + Core Web Vitals
 *      por rota), para leitura humana sem baixar o artifact;
 *   2. FALHA FECHADO (exit 2) quando NÃO há relatórios (`lhr-*.json`) ou eles são
 *      inválidos — um pipeline que não coletou nada não pode passar como verde.
 *
 * Uso:
 *   node scripts/ops/lighthouse-summary.mjs [dir] [--summary-file <arquivo>]
 *   node scripts/ops/lighthouse-summary.mjs --self-test
 */
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Categorias do Lighthouse cobertas pelos budgets do `lighthouserc.json`. */
export const CATEGORY_KEYS = Object.freeze(["performance", "accessibility", "best-practices", "seo"]);

/** Rótulos legíveis por categoria. */
export const CATEGORY_LABELS = Object.freeze({
  performance: "Performance",
  accessibility: "A11y",
  "best-practices": "Best-practices",
  seo: "SEO",
});

/** Métricas de Core Web Vitals (audits do Lighthouse) exibidas no resumo. */
export const METRIC_AUDITS = Object.freeze({
  lcp: "largest-contentful-paint",
  cls: "cumulative-layout-shift",
  tbt: "total-blocking-time",
});

/** Erro de relatório ausente/inválido (o resumo falha fechado). */
export class LighthouseReportError extends Error {}

function scoreOf(run, key) {
  const score = run?.categories?.[key]?.score;
  return typeof score === "number" ? score : null;
}

/** Formata um score 0..1 em percentual inteiro (ou "—"). */
export function formatScore(score) {
  return typeof score === "number" ? String(Math.round(score * 100)) : "—";
}

/**
 * Lê um diretório de saída do LHCI e normaliza os relatórios em uma lista de corridas
 * `{ url, scores, metrics }`. Lança `LighthouseReportError` se não houver relatório
 * legível (fail-closed).
 */
export function summarizeReports(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    throw new LighthouseReportError(`diretório de relatórios ausente: ${dir}`);
  }

  const files = entries.filter((name) => name.startsWith("lhr-") && name.endsWith(".json")).sort();
  if (files.length === 0) {
    throw new LighthouseReportError(
      `nenhum relatório Lighthouse (lhr-*.json) em ${dir} — a coleta não produziu nada`,
    );
  }

  const runs = files.map((file) => {
    let run;
    try {
      run = JSON.parse(readFileSync(join(dir, file), "utf8"));
    } catch {
      throw new LighthouseReportError(`relatório não é JSON válido: ${file}`);
    }
    if (run === null || typeof run !== "object" || Array.isArray(run)) {
      throw new LighthouseReportError(`relatório com raiz inválida: ${file}`);
    }
    const url = typeof run.finalDisplayedUrl === "string" ? run.finalDisplayedUrl : run.finalUrl;
    return {
      url: typeof url === "string" ? url : "(sem url)",
      scores: Object.fromEntries(CATEGORY_KEYS.map((key) => [key, scoreOf(run, key)])),
      metrics: Object.fromEntries(
        Object.entries(METRIC_AUDITS).map(([key, id]) => [key, run.audits?.[id]?.displayValue ?? "—"]),
      ),
    };
  });

  return { runs };
}

/** Renderiza o resumo em Markdown (tabela por rota). */
export function renderMarkdown(summary) {
  const header = [
    "## Lighthouse CI — Performance & A11y budgets (juliapontes#76)",
    "",
    `Rotas avaliadas: **${summary.runs.length}** · budgets definidos em \`lighthouserc.json\` (aplicados por \`@lhci/cli assert\`).`,
    "",
    "| Rota | Performance | A11y | Best-practices | SEO | LCP | CLS | TBT |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  const rows = summary.runs.map((run) => {
    const scores = CATEGORY_KEYS.map((key) => formatScore(run.scores[key]));
    return `| ${run.url} | ${scores.join(" | ")} | ${run.metrics.lcp} | ${run.metrics.cls} | ${run.metrics.tbt} |`;
  });
  return [...header, ...rows, ""].join("\n");
}

/**
 * Executa o resumo sobre um diretório. Retorna o exit code (não encerra o processo, para
 * ser testável) e, quando `options.summaryFile` é dado, anexa o Markdown (uso:
 * `$GITHUB_STEP_SUMMARY`).
 */
export function runSummary(dir, options = {}) {
  try {
    if (!dir) {
      throw new LighthouseReportError(
        "uso: node scripts/ops/lighthouse-summary.mjs <dir> [--summary-file <arquivo>]",
      );
    }
    const summary = summarizeReports(dir);
    const markdown = renderMarkdown(summary);
    if (options.summaryFile) {
      appendFileSync(options.summaryFile, `${markdown}\n`);
    }
    console.info(markdown);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.info(`::error::${message}`);
    if (options.summaryFile) {
      appendFileSync(
        options.summaryFile,
        ["## Lighthouse CI — Performance & A11y budgets (juliapontes#76)", "", `Falha fechada: ${message}`, ""].join("\n"),
      );
    }
    return 2;
  }
}

/** Auto-verificação: prova, sem Lighthouse, que o resumo funciona e falha fechado. */
function selfTest() {
  const scratch = mkdtempSync(join(tmpdir(), "lhci-summary-"));
  const bad = mkdtempSync(join(tmpdir(), "lhci-summary-bad-"));
  const cases = [];
  try {
    const sample = {
      finalDisplayedUrl: "http://127.0.0.1:3000/pt",
      categories: {
        performance: { score: 1 },
        accessibility: { score: 1 },
        "best-practices": { score: 1 },
        seo: { score: 0.92 },
      },
      audits: {
        "largest-contentful-paint": { displayValue: "1.2 s" },
        "cumulative-layout-shift": { displayValue: "0" },
        "total-blocking-time": { displayValue: "10 ms" },
      },
    };
    writeFileSync(join(scratch, "lhr-1.json"), JSON.stringify(sample));
    writeFileSync(join(bad, "lhr-1.json"), "{ não é json");

    cases.push({
      name: "resume um relatório válido",
      run: () => {
        const summary = summarizeReports(scratch);
        return summary.runs.length === 1 && summary.runs[0]?.scores.seo === 0.92;
      },
    });
    cases.push({
      name: "renderiza tabela Markdown com a rota e os scores",
      run: () => {
        const markdown = renderMarkdown(summarizeReports(scratch));
        return markdown.includes("http://127.0.0.1:3000/pt") && markdown.includes("| 100 |");
      },
    });
    cases.push({
      name: "falha fechado sem relatórios",
      run: () => {
        try {
          summarizeReports(join(scratch, "inexistente"));
          return false;
        } catch (error) {
          return error instanceof LighthouseReportError;
        }
      },
    });
    cases.push({
      name: "falha fechado com JSON inválido",
      run: () => {
        try {
          summarizeReports(bad);
          return false;
        } catch (error) {
          return error instanceof LighthouseReportError;
        }
      },
    });

    let failed = 0;
    for (const testCase of cases) {
      const ok = testCase.run();
      console.info(`${ok ? "ok" : "::error::FALHOU"} — ${testCase.name}`);
      if (!ok) failed += 1;
    }
    console.info(failed === 0 ? `self-test OK (${cases.length} casos)` : `self-test: ${failed} falha(s)`);
    return failed === 0 ? 0 : 1;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(bad, { recursive: true, force: true });
  }
}

function main(argv) {
  if (argv.includes("--self-test")) {
    return selfTest();
  }
  const summaryFlag = argv.indexOf("--summary-file");
  const summaryFile = summaryFlag >= 0 ? argv[summaryFlag + 1] : undefined;
  const dir = argv.find(
    (arg, index) => !arg.startsWith("--") && !(summaryFlag >= 0 && index === summaryFlag + 1),
  );
  return runSummary(dir, { summaryFile });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
