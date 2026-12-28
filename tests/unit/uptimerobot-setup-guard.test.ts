import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  HEALTH_KEYWORD,
  HOMEPAGE_KEYWORD,
  KEYWORD_TYPES,
  MONITOR_NAMES,
  MONITOR_TYPES,
  UPTIMEROBOT_HOST_SUFFIX,
  UptimeRobotError,
  buildPlan,
  callApi,
  describeApiError,
  isExternalHeartbeat,
  normalizeBaseUrl,
  planActions,
  runSetup,
} from "../../scripts/ops/uptimerobot-setup.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
const SCRIPT_PATH = resolve(ROOT, "scripts/ops/uptimerobot-setup.mjs");
const README_PATH = resolve(ROOT, "scripts/ops/README.md");

const SCRIPT = readFileSync(SCRIPT_PATH, "utf8");
const README = readFileSync(README_PATH, "utf8");

/** Remove linhas de comentário (`//` e `/*`) para checar só código executável. */
function stripComments(source: string): string {
  return source
    .split(/\r?\n/u)
    .filter((line) => !line.trimStart().startsWith("//") && !line.trimStart().startsWith("*"))
    .join("\n");
}

const CODE = stripComments(SCRIPT);

/** Cliente falso que serve respostas roteirizadas por endpoint, sem rede. */
function fakeFetch(routes: Record<string, unknown>, calls: string[] = []) {
  return async (input: string, init?: { body?: unknown }) => {
    const endpoint = input.split("/").at(-1) ?? input;
    calls.push(endpoint);
    const payload = routes[endpoint];
    if (payload === undefined) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    void init;
    return { ok: true, status: 200, json: async () => payload };
  };
}

/**
 * Guarda do provisionamento do UptimeRobot (juliapontes#77 · Fase 10/#11).
 * Trava contra drift: API v2 (newMonitor/editMonitor/getMonitors), idempotência por
 * `friendly_name`, `--dry-run` sem credenciais que não toca na API, ausência de segredo
 * hardcoded/logado e mensagens de erro claras.
 */
describe("scripts/ops/uptimerobot-setup.mjs — script dos 4 monitores (juliapontes#77)", () => {
  it("é executável, tem shebang node e roda como CLI via import.meta.url", () => {
    expect(SCRIPT.startsWith("#!/usr/bin/env node\n")).toBe(true);
    if (process.platform !== "win32") {
      expect(statSync(SCRIPT_PATH).mode & 0o111).toBeGreaterThan(0);
    }
    expect(CODE).toContain("pathToFileURL(process.argv[1]).href");
  });

  it("usa a API v2 com os três endpoints exigidos pela issue", () => {
    expect(CODE).toContain('export const API_BASE = "https://api.uptimerobot.com/v2"');
    for (const endpoint of ["newMonitor", "editMonitor", "getMonitors"]) {
      expect(CODE).toContain(`"${endpoint}"`);
    }
    // POST form-urlencoded com api_key + format=json (formato da v2).
    expect(CODE).toContain('method: "POST"');
    expect(CODE).toContain('"content-type": "application/x-www-form-urlencoded"');
    expect(CODE).toContain('format: "json"');
  });

  it("é idempotente: casa pelo friendly_name antes de criar", () => {
    expect(CODE).toContain("planActions");
    expect(CODE).toContain("friendly_name");
    // existente => editMonitor; ausente => newMonitor (a v2 não tem upsert).
    const planBlock = CODE.slice(CODE.indexOf("export function planActions"), CODE.indexOf("export async function applyPlan"));
    expect(planBlock).toContain("update.push");
    expect(planBlock).toContain("create.push");
  });

  it("--dry-run é aceito, imprime o plano e NÃO chama a API", () => {
    expect(CODE).toContain('argv.includes("--dry-run")');
    const runSetupBlock = CODE.slice(CODE.indexOf("export async function runSetup"));
    const dryBranch = runSetupBlock.slice(
      runSetupBlock.indexOf("if (dryRun)"),
      runSetupBlock.indexOf("if (typeof apiKey"),
    );
    expect(dryBranch.length).toBeGreaterThan(0);
    expect(dryBranch).toContain("return 0");
    expect(dryBranch).not.toContain("listMonitors");
    expect(dryBranch).not.toContain("callApi");
  });

  it("nunca loga a API key e não hardcoda credenciais", () => {
    const logLines = CODE.split("\n").filter((line) => /(?:console\.\w+|^\s*log)\(/u.test(line));
    expect(logLines.length).toBeGreaterThan(0);
    for (const line of logLines) {
      expect(line, `possível log de segredo: ${line.trim()}`).not.toMatch(/apiKey|api_key|UPTIMEROBOT_API_KEY/u);
    }
    // A api_key só aparece no corpo da requisição, nunca em string literal.
    expect(CODE).not.toMatch(/UPTIMEROBOT_API_KEY"\s*[,;]/u);
    expect(CODE).not.toMatch(/api_key[=:]\s*"[A-Za-z0-9]{8,}"/u);
  });

  it("reporta erros da API com clareza (stat=fail, HTTP não-2xx, rede)", () => {
    expect(CODE).toContain("export function describeApiError");
    expect(CODE).toContain("payload?.stat");
    expect(CODE).toContain("describeApiError(endpoint, payload?.error)");
  });
});

describe("scripts/ops/uptimerobot-setup.mjs — plano dos 4 monitores (juliapontes#77)", () => {
  it("normaliza SITE_URL (barra final, default e inválida)", () => {
    expect(normalizeBaseUrl("https://juliapontes.com.br/")).toBe("https://juliapontes.com.br");
    expect(normalizeBaseUrl("https://x.test/pt/")).toBe("https://x.test/pt");
    expect(normalizeBaseUrl("")).toBe("https://juliapontes.com.br");
    expect(() => normalizeBaseUrl("ftp://x.test")).toThrow(UptimeRobotError);
    expect(() => normalizeBaseUrl("não é url")).toThrow(UptimeRobotError);
  });

  it("planeja os 4 monitores do Runbook §2 (Home, health, SSL, heartbeat)", () => {
    const plan = buildPlan({ siteUrl: "https://juliapontes.com.br" });
    expect(plan.monitors).toHaveLength(4);
    const byKey = Object.fromEntries(plan.monitors.map((m) => [m.key, m]));

    // 1. Home keyword
    expect(byKey.homepage?.friendlyName).toBe(MONITOR_NAMES.homepage);
    expect(byKey.homepage?.type).toBe(MONITOR_TYPES.KEYWORD);
    expect(byKey.homepage?.url).toBe("https://juliapontes.com.br/pt");
    expect(byKey.homepage?.keywordType).toBe(KEYWORD_TYPES.EXISTS);
    expect(byKey.homepage?.keywordValue).toBe(HOMEPAGE_KEYWORD);
    expect(byKey.homepage?.interval).toBe(300);

    // 2. /api/health (200 + status ok)
    expect(byKey.health?.url).toBe("https://juliapontes.com.br/api/health");
    expect(byKey.health?.keywordValue).toBe(HEALTH_KEYWORD);
    expect(byKey.health?.keywordType).toBe(KEYWORD_TYPES.EXISTS);

    // 3. SSL & domínio (HTTP(s) sobre a raiz)
    expect(byKey.ssl?.type).toBe(MONITOR_TYPES.HTTP);
    expect(byKey.ssl?.url).toBe("https://juliapontes.com.br");

    // 4. Heartbeat do backup (dead man's switch)
    expect(byKey.backup?.type).toBe(MONITOR_TYPES.HEARTBEAT);
    expect(byKey.backup?.url).toBeUndefined();
    expect(byKey.backup?.interval).toBe(86_400);
  });

  it("detecta heartbeat externo (Healthchecks.io) e mantém só 3 no plano", () => {
    expect(isExternalHeartbeat("")).toBe(false);
    expect(isExternalHeartbeat(`https://heartbeat.${UPTIMEROBOT_HOST_SUFFIX}/m1-abc`)).toBe(false);
    expect(isExternalHeartbeat("https://hc-ping.com/xyz")).toBe(true);

    const plan = buildPlan({ siteUrl: "https://x.test", backupHeartbeatUrl: "https://hc-ping.com/xyz" });
    expect(plan.externalHeartbeat).toBe(true);
    expect(plan.monitors).toHaveLength(3);
    expect(plan.monitors.some((m) => m.key === "backup")).toBe(false);
    expect(plan.notes.join(" ")).toContain("EXTERNO");
  });

  it("é determinístico: mesmo input => mesmo plano", () => {
    const a = buildPlan({ siteUrl: "https://x.test" });
    const b = buildPlan({ siteUrl: "https://x.test" });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe("scripts/ops/uptimerobot-setup.mjs — idempotência e API (juliapontes#77)", () => {
  const plan = () => buildPlan({ siteUrl: "https://x.test" }).monitors;

  it("classifica existente como update (por id) e ausente como create", () => {
    const actions = planActions(plan(), [
      { id: 42, friendly_name: MONITOR_NAMES.homepage },
      { id: 43, friendly_name: MONITOR_NAMES.ssl },
    ]);
    expect(actions.update.map((item) => item.id)).toEqual(["42", "43"]);
    expect(actions.create.map((item) => item.spec.key)).toEqual(["health", "backup"]);
  });

  it("segunda execução com tudo já criado => 0 creates (nenhuma duplicação)", () => {
    const existing = plan().map((spec, index) => ({ id: index + 1, friendly_name: spec.friendlyName }));
    const actions = planActions(plan(), existing);
    expect(actions.create).toHaveLength(0);
    expect(actions.update).toHaveLength(4);
  });

  it("callApi faz POST form-urlencoded sem expor a api_key no retorno", async () => {
    const seen: Array<Record<string, string>> = [];
    const fetchImpl = async (_input: string, init?: { body?: unknown }) => {
      const body = String(init?.body ?? "");
      seen.push(Object.fromEntries(new URLSearchParams(body)) as Record<string, string>);
      return { ok: true, status: 200, json: async () => ({ stat: "ok", monitor: { id: 7, url: "https://heartbeat.uptimerobot.com/7-abc" } }) };
    };
    const payload = await callApi("newMonitor", { friendly_name: "X", type: "5" }, { apiKey: "SECRET", fetchImpl });
    expect(seen[0]?.api_key).toBe("SECRET");
    expect(seen[0]?.format).toBe("json");
    expect(seen[0]?.friendly_name).toBe("X");
    expect(payload.monitor?.id).toBe(7);
  });

  it("callApi rejeita stat=fail com mensagem clara e mantém o endpoint", async () => {
    const fetchImpl = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ stat: "fail", error: { message: "api_key is invalid", parameter: "api_key" } }),
    });
    await expect(callApi("getMonitors", {}, { apiKey: "bad", fetchImpl })).rejects.toThrow(
      /UptimeRobot recusou getMonitors: api_key is invalid/u,
    );
  });

  it("callApi falha fechado sem api_key e em HTTP não-2xx", async () => {
    await expect(callApi("getMonitors", {}, { apiKey: "" })).rejects.toThrow(UptimeRobotError);
    const httpError = async () => ({ ok: false, status: 500, json: async () => ({}) });
    await expect(callApi("getMonitors", {}, { apiKey: "k", fetchImpl: httpError })).rejects.toThrow(
      /HTTP 500/u,
    );
  });

  it("describeApiError nunca menciona valores de segredo", () => {
    const message = describeApiError("newMonitor", { message: "invalid", parameter: "url" });
    expect(message).toContain("newMonitor");
    expect(message).toContain("invalid");
    expect(message).toContain("parâmetro: url");
  });
});

describe("scripts/ops/uptimerobot-setup.mjs — runSetup (juliapontes#77)", () => {
  it("--dry-run sem credenciais retorna 0 e não chama a API", async () => {
    const calls: string[] = [];
    const code = await runSetup({
      dryRun: true,
      apiKey: "",
      siteUrl: "https://x.test",
      fetchImpl: fakeFetch({}, calls),
      log: () => {},
    });
    expect(code).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it("sem credenciais e sem --dry-run falha fechado (exit 2)", async () => {
    const code = await runSetup({ apiKey: "", siteUrl: "https://x.test", log: () => {} });
    expect(code).toBe(2);
  });

  it("cria os ausentes e atualiza os existentes (upsert idempotente)", async () => {
    const calls: string[] = [];
    const routes: Record<string, unknown> = {
      getMonitors: {
        stat: "ok",
        pagination: { total: 1 },
        monitors: [{ id: 99, friendly_name: MONITOR_NAMES.homepage, url: "https://x.test/pt" }],
      },
      newMonitor: { stat: "ok", monitor: { id: 100, url: "https://heartbeat.uptimerobot.com/100-abc" } },
      editMonitor: { stat: "ok", monitor: { id: 99 } },
    };
    const code = await runSetup({
      apiKey: "k",
      siteUrl: "https://x.test",
      fetchImpl: fakeFetch(routes, calls),
      log: () => {},
    });
    expect(code).toBe(0);
    // 1 getMonitors + 3 newMonitor (health/ssl/backup) + 1 editMonitor (homepage).
    expect(calls.filter((c) => c === "getMonitors")).toHaveLength(1);
    expect(calls.filter((c) => c === "newMonitor")).toHaveLength(3);
    expect(calls.filter((c) => c === "editMonitor")).toHaveLength(1);
  });

  it("segunda execução com tudo existente não cria nada", async () => {
    const calls: string[] = [];
    const monitors = buildPlan({ siteUrl: "https://x.test" }).monitors.map((spec, index) => ({
      id: index + 1,
      friendly_name: spec.friendlyName,
    }));
    const routes: Record<string, unknown> = {
      getMonitors: { stat: "ok", pagination: { total: monitors.length }, monitors },
      editMonitor: { stat: "ok", monitor: {} },
    };
    const code = await runSetup({
      apiKey: "k",
      siteUrl: "https://x.test",
      fetchImpl: fakeFetch(routes, calls),
      log: () => {},
    });
    expect(code).toBe(0);
    expect(calls).not.toContain("newMonitor");
    expect(calls.filter((c) => c === "editMonitor")).toHaveLength(4);
  });

  it("erro da API derruba o setup com exit 2", async () => {
    const code = await runSetup({
      apiKey: "k",
      siteUrl: "https://x.test",
      fetchImpl: fakeFetch({ getMonitors: { stat: "fail", error: { message: "account suspended" } } }),
      log: () => {},
    });
    expect(code).toBe(2);
  });
});

describe("scripts/ops/README.md — documentação do UptimeRobot", () => {
  it("documenta o script, o --dry-run, as variáveis e os 4 monitores", () => {
    expect(README).toContain("uptimerobot-setup.mjs");
    expect(README).toContain("--dry-run");
    for (const variable of ["UPTIMEROBOT_API_KEY", "SITE_URL", "BACKUP_HEARTBEAT_URL"]) {
      expect(README).toContain(variable);
    }
    // Os 4 monitores do Runbook §2 e a API v2.
    expect(README).toContain("/api/health");
    expect(README).toMatch(/keyword/iu);
    expect(README).toMatch(/ssl/iu);
    expect(README).toMatch(/heartbeat/iu);
    expect(README).toContain("newMonitor");
    expect(README).toContain("editMonitor");
  });
});
