#!/usr/bin/env node
/**
 * Critério de falha do DAST (OWASP ZAP Baseline) — juliapontes#75 (Fase 10 / #11).
 *
 * O `zap-baseline.py` classifica cada alerta como PASS/INFO/WARN/FAIL a partir de um
 * arquivo de regras; sem regras, TODOS os alertas viram WARN e o processo sai com
 * código 2 (e o `-I` que usamos no workflow transforma isso em 0). Deixar o código de
 * saída do container decidir o gate seria, então, ou vacuamente verde (com `-I`) ou
 * vermelho em todo achado. Este script é a fonte única do critério, aplicada sobre o
 * relatório JSON real (`report_json.json`):
 *
 *   REPROVA (exit 1)  — qualquer alerta de risco ALTO (`riskcode >= 3`);
 *   PASSA   (exit 0)  — só MÉDIO/BAIXO/INFO (reportados, sem bloquear);
 *   FALHA FECHADA (exit 2) — relatório ausente, vazio, JSON inválido ou SEM nenhum
 *     site escaneado (scan que não cobriu nada não pode virar um gate verde).
 *
 * A adoção é progressiva: o baseline nasce bloqueando no nível ALTO e o nível pode
 * descer (MÉDIO) conforme o passivo for queimado — basta mudar `BLOCKING_RISK_CODE`.
 *
 * Uso:
 *   node scripts/ops/dast-gate.mjs <report_json> [--summary-file <arquivo>]
 *   node scripts/ops/dast-gate.mjs --self-test
 */
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Rótulos dos códigos de risco usados pelo relatório JSON do ZAP. */
export const RISK_LABELS = Object.freeze({ 0: "INFO", 1: "BAIXO", 2: "MÉDIO", 3: "ALTO" });

/** Risco a partir do qual um alerta reprova o gate (#75: "falhar em alertas FAIL / nível alto"). */
export const BLOCKING_RISK_CODE = 3;

/** Erro de relatório inválido/ausente (o gate falha fechado). */
export class DastReportError extends Error {}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * Normaliza o relatório JSON do ZAP em uma lista plana de alertas + contagens por risco.
 * Não decide nada: lança `DastReportError` se a raiz do JSON não for um objeto.
 */
export function evaluateReport(report) {
  if (report === null || typeof report !== "object" || Array.isArray(report)) {
    throw new DastReportError("relatório ZAP inválido: a raiz do JSON não é um objeto");
  }

  const sites = asArray(report.site);
  const alerts = [];

  for (const site of sites) {
    const siteName = typeof site?.["@name"] === "string" ? site["@name"] : "(sem @name)";
    for (const alert of asArray(site?.alerts)) {
      const parsedRisk = Number.parseInt(String(alert?.riskcode ?? ""), 10);
      alerts.push({
        site: siteName,
        pluginId: String(alert?.pluginid ?? "-"),
        name: String(alert?.alert ?? "(sem nome)"),
        confidence: String(alert?.confidence ?? "-"),
        instances: Number.parseInt(String(alert?.count ?? "0"), 10) || 0,
        riskCode: Number.isNaN(parsedRisk) ? -1 : parsedRisk,
        risk: RISK_LABELS[parsedRisk] ?? `DESCONHECIDO (riskcode=${alert?.riskcode})`,
      });
    }
  }

  const blocking = alerts.filter((alert) => alert.riskCode >= BLOCKING_RISK_CODE);
  const byRisk = { 3: 0, 2: 0, 1: 0, 0: 0, unknown: 0 };
  for (const alert of alerts) {
    if (Number.isInteger(alert.riskCode) && alert.riskCode >= 0 && alert.riskCode <= 3) {
      byRisk[alert.riskCode] += 1;
    } else {
      byRisk.unknown += 1;
    }
  }

  return {
    sites: sites.length,
    alerts,
    blocking,
    byRisk,
    instances: alerts.reduce((sum, alert) => sum + alert.instances, 0),
  };
}

/** Guarda fail-closed: um relatório sem nenhum site escaneado nunca é "verde". */
export function assertScanCovered(result) {
  if (result.sites < 1) {
    throw new DastReportError(
      "relatório sem nenhum site escaneado (gate vacuamente verde) — o alvo respondeu?",
    );
  }
  return result;
}

function renderMarkdown(result) {
  const rows = result.alerts
    .slice()
    .sort((a, b) => b.riskCode - a.riskCode)
    .map(
      (alert) =>
        `| ${alert.risk} | ${alert.name} | ${alert.pluginId} | ${alert.confidence} | ${alert.instances} |`,
    );

  const header = [
    "## DAST — OWASP ZAP Baseline (juliapontes#75)",
    "",
    `Sites escaneados: **${result.sites}** · Alertas distintos: **${result.alerts.length}** · Instâncias: **${result.instances}**`,
    "",
    `Risco ALTO (bloqueante): **${result.blocking.length}** · MÉDIO: ${result.byRisk[2]} · BAIXO: ${result.byRisk[1]} · INFO: ${result.byRisk[0]}`,
    "",
    "Critério: reprova em qualquer alerta de risco **ALTO**; MÉDIO/BAIXO/INFO apenas reportam.",
  ];

  if (rows.length === 0) {
    return [...header, "", "_Nenhum alerta encontrado._", ""].join("\n");
  }

  return [
    ...header,
    "",
    "| Risco | Alerta | Regra | Confiança | Instâncias |",
    "| --- | --- | --- | --- | --- |",
    ...rows,
    "",
  ].join("\n");
}

/**
 * Executa o critério sobre um relatório em disco. Retorna o exit code (não encerra o
 * processo, para ser testável) e, quando `options.summaryFile` é dado, anexa o resumo
 * em Markdown (uso: `$GITHUB_STEP_SUMMARY`).
 */
export function runGate(reportPath, options = {}) {
  const emit = (markdown) => {
    if (options.summaryFile) {
      appendFileSync(options.summaryFile, `${markdown}\n`);
    }
  };

  try {
    if (!reportPath) {
      throw new DastReportError(
        "uso: node scripts/ops/dast-gate.mjs <report_json> [--summary-file <arquivo>]",
      );
    }

    let raw;
    try {
      raw = readFileSync(reportPath, "utf8");
    } catch {
      throw new DastReportError(
        `relatório não encontrado: ${reportPath} (o scan ZAP não gerou saída)`,
      );
    }
    if (raw.trim() === "") {
      throw new DastReportError(`relatório vazio: ${reportPath}`);
    }

    let report;
    try {
      report = JSON.parse(raw);
    } catch {
      throw new DastReportError(`relatório não é JSON válido: ${reportPath}`);
    }

    const result = assertScanCovered(evaluateReport(report));
    const markdown = renderMarkdown(result);
    emit(markdown);

    console.info(
      `Sites: ${result.sites} · alertas: ${result.alerts.length} · instâncias: ${result.instances} · ` +
        `ALTO: ${result.blocking.length} · MÉDIO: ${result.byRisk[2]} · BAIXO: ${result.byRisk[1]} · INFO: ${result.byRisk[0]}`,
    );

    if (result.blocking.length > 0) {
      console.info("::error::DAST reprovado — alerta(s) de risco ALTO:");
      for (const alert of result.blocking) {
        console.info(`  [ALTO] ${alert.name} (regra ${alert.pluginId}, ${alert.instances}x) em ${alert.site}`);
      }
      return 1;
    }

    console.info("DAST aprovado: nenhum alerta de risco ALTO.");
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.info(`::error::${message}`);
    emit(["## DAST — OWASP ZAP Baseline (juliapontes#75)", "", `Falha fechada: ${message}`, ""].join("\n"));
    return 2;
  }
}

/** Auto-verificação do critério: prova, sem ZAP, que o gate não é vacuamente verde. */
function selfTest() {
  const high = {
    site: [{ "@name": "http://127.0.0.1:3000", alerts: [{ alert: "Alto", riskcode: "3", count: "2" }] }],
  };
  const mediumOnly = {
    site: [
      {
        "@name": "http://127.0.0.1:3000",
        alerts: [
          { alert: "Médio", riskcode: "2", count: "1" },
          { alert: "Baixo", riskcode: "1", count: "1" },
          { alert: "Info", riskcode: "0", count: "1" },
        ],
      },
    ],
  };
  const cases = [
    {
      name: "alerta ALTO reprova",
      run: () => evaluateReport(high).blocking.length === 1,
    },
    {
      name: "apenas MÉDIO/BAIXO/INFO não reprova",
      run: () => evaluateReport(mediumOnly).blocking.length === 0,
    },
    {
      name: "scan sem site falha fechado",
      run: () => {
        try {
          assertScanCovered(evaluateReport({ site: [] }));
          return false;
        } catch (error) {
          return error instanceof DastReportError;
        }
      },
    },
    {
      name: "raiz não-objeto falha fechado",
      run: () => {
        try {
          evaluateReport([1, 2, 3]);
          return false;
        } catch (error) {
          return error instanceof DastReportError;
        }
      },
    },
  ];

  let failed = 0;
  for (const testCase of cases) {
    const ok = testCase.run();
    console.info(`${ok ? "ok" : "::error::FALHOU"} — ${testCase.name}`);
    if (!ok) failed += 1;
  }

  console.info(failed === 0 ? `self-test OK (${cases.length} casos)` : `self-test: ${failed} falha(s)`);
  return failed === 0 ? 0 : 1;
}

function main(argv) {
  if (argv.includes("--self-test")) {
    return selfTest();
  }

  const summaryFlag = argv.indexOf("--summary-file");
  const summaryFile = summaryFlag >= 0 ? argv[summaryFlag + 1] : undefined;
  const reportPath = argv.find(
    (arg, index) => !arg.startsWith("--") && !(summaryFlag >= 0 && index === summaryFlag + 1),
  );

  return runGate(reportPath, { summaryFile });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
