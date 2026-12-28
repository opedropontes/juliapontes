#!/usr/bin/env node
/**
 * Provisionamento idempotente dos 4 monitores do UptimeRobot — juliapontes#77 (Fase 10 / #11).
 *
 * Camada 1 (sentinela EXTERNA, fora da OCI) do ADR-0007 §3: como a VPS pode cair por
 * completo, o monitoramento que dispara o alerta tem que viver fora dela. Este script
 * materializa os 4 monitores do Runbook §2 a partir de `UPTIMEROBOT_API_KEY` + `SITE_URL`:
 *
 *   1. Home (keyword)        — `GET <SITE_URL>/pt`, keyword estrutural (`Júlia Pontes`), 5 min.
 *   2. `/api/health`         — keyword `"status":"ok"` no corpo JSON (200 + DB + worker), 5 min.
 *   3. SSL & domínio         — HTTP(s) em `<SITE_URL>`; a UptimeRobot monitora a validade do
 *                              certificado/domínio dos monitores HTTPS e alerta 30/14/7 dias
 *                              antes do vencimento (configurado no alert contact).
 *   4. Dead Man's Switch     — Heartbeat (push) do backup diário: o `backup-db.sh` (#70) faz
 *                              `curl` na URL de push ao fim de cada backup; sem ping dentro de
 *                              ~26 h a UptimeRobot dispara o alerta.
 *
 * Idempotência: o script lê `getMonitors` e casa cada monitor desejado pelo `friendly_name`
 * — existente => `editMonitor` (atualiza), ausente => `newMonitor` (cria). Rodar N vezes não
 * duplica nada (a API v2 não tem upsert nativo).
 *
 * A API usada é a **v2** (`/v2/newMonitor` · `/v2/editMonitor` · `/v2/getMonitors`), conforme
 * a issue #77; a v3 (REST + Bearer) é a sucessora e pode substituir este script no futuro.
 *
 * Segurança: a API key NUNCA é logada (nem em `--dry-run`, nem em erro) e nenhum segredo é
 * hardcoded — tudo vem do ambiente.
 *
 * Uso:
 *   node scripts/ops/uptimerobot-setup.mjs --dry-run   # imprime o plano SEM tocar na API
 *   UPTIMEROBOT_API_KEY=... SITE_URL=https://... node scripts/ops/uptimerobot-setup.mjs
 *   node scripts/ops/uptimerobot-setup.mjs --self-test
 */
import { pathToFileURL } from "node:url";

/** Base da API v2 do UptimeRobot. */
export const API_BASE = "https://api.uptimerobot.com/v2";

/** Códigos de `type` da API v2 usados pelos monitores do Runbook §2. */
export const MONITOR_TYPES = Object.freeze({ HTTP: 1, KEYWORD: 2, HEARTBEAT: 5 });

/** Códigos de `keyword_type` da API v2 (`1` = existe, `2` = não existe). */
export const KEYWORD_TYPES = Object.freeze({ EXISTS: 1, NOT_EXISTS: 2 });

/** Domínio público padrão (usado quando `SITE_URL` não é definida). */
export const DEFAULT_SITE_URL = "https://juliapontes.com.br";

/** Caminhos monitorados. */
export const HOMEPAGE_PATH = "/pt";
export const HEALTH_PATH = "/api/health";

/** Palavras-chave estruturais (substring simples no corpo da resposta). */
export const HOMEPAGE_KEYWORD = "Júlia Pontes";
export const HEALTH_KEYWORD = '"status":"ok"';

/** Intervalo de checagem padrão dos monitores HTTP/keyword (5 min, conforme a issue). */
export const DEFAULT_INTERVAL_SECONDS = 300;

/** Intervalo do monitor de SSL/domínio (1 h — expiração muda devagar). */
export const SSL_INTERVAL_SECONDS = 3600;

/** Intervalo esperado do heartbeat: 24 h -> alerta em ~26 h com a carência da UptimeRobot. */
export const HEARTBEAT_INTERVAL_SECONDS = 86_400;
export const HEARTBEAT_GRACE_HOURS = 26;

/** Host dos heartbeats hospedados pela própria UptimeRobot. */
export const UPTIMEROBOT_HOST_SUFFIX = "uptimerobot.com";

/** Nomes (`friendly_name`) canônicos — a chave de idempotência. */
export const MONITOR_NAMES = Object.freeze({
  homepage: "JP · Home (keyword)",
  health: "JP · /api/health",
  ssl: "JP · SSL & domínio",
  backup: "JP · Backup diário (heartbeat)",
});

/** Erro de chamada/configuração (mensagens claras, sem segredos). */
export class UptimeRobotError extends Error {}

/** Valida/normaliza `SITE_URL` (sem barra final). Cai no domínio público se vazia. */
export function normalizeBaseUrl(raw) {
  const value = (raw ?? "").trim() || DEFAULT_SITE_URL;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new UptimeRobotError(`SITE_URL inválida: "${value}" (esperado http(s)://host)`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UptimeRobotError(`SITE_URL precisa ser http(s): "${value}"`);
  }
  const path = url.pathname.replace(/\/+$/u, "");
  return `${url.protocol}//${url.host}${path}`;
}

/**
 * `true` quando o `BACKUP_HEARTBEAT_URL` aponta para um serviço EXTERNO (ex.: Healthchecks.io)
 * em vez de um heartbeat da própria UptimeRobot — nesse caso o card 4 não é gerenciado aqui.
 */
export function isExternalHeartbeat(backupHeartbeatUrl) {
  const value = (backupHeartbeatUrl ?? "").trim();
  if (value === "") return false;
  let host;
  try {
    host = new URL(value).host;
  } catch {
    return true;
  }
  return !(host === UPTIMEROBOT_HOST_SUFFIX || host.endsWith(`.${UPTIMEROBOT_HOST_SUFFIX}`));
}

/**
 * Constrói o plano dos monitores desejados (sem tocar na API). Puro: mesmas entradas =>
 * mesmas saídas, o que torna a idempotência verificável em teste.
 */
export function buildPlan({ siteUrl, backupHeartbeatUrl } = {}) {
  const base = normalizeBaseUrl(siteUrl);
  const externalHeartbeat = isExternalHeartbeat(backupHeartbeatUrl);
  const notes = [];

  const monitors = [
    {
      key: "homepage",
      friendlyName: MONITOR_NAMES.homepage,
      type: MONITOR_TYPES.KEYWORD,
      url: `${base}${HOMEPAGE_PATH}`,
      keywordType: KEYWORD_TYPES.EXISTS,
      keywordValue: HOMEPAGE_KEYWORD,
      interval: DEFAULT_INTERVAL_SECONDS,
      description: `Keyword "${HOMEPAGE_KEYWORD}" na Home (${HOMEPAGE_PATH})`,
    },
    {
      key: "health",
      friendlyName: MONITOR_NAMES.health,
      type: MONITOR_TYPES.KEYWORD,
      url: `${base}${HEALTH_PATH}`,
      keywordType: KEYWORD_TYPES.EXISTS,
      keywordValue: HEALTH_KEYWORD,
      interval: DEFAULT_INTERVAL_SECONDS,
      description: `HTTP 200 + corpo contém ${HEALTH_KEYWORD}`,
    },
    {
      key: "ssl",
      friendlyName: MONITOR_NAMES.ssl,
      type: MONITOR_TYPES.HTTP,
      url: base,
      interval: SSL_INTERVAL_SECONDS,
      description: "HTTP(s) — a UptimeRobot alerta a expiração do SSL/domínio em 30/14/7 dias",
    },
    {
      key: "backup",
      friendlyName: MONITOR_NAMES.backup,
      type: MONITOR_TYPES.HEARTBEAT,
      interval: HEARTBEAT_INTERVAL_SECONDS,
      description: `Heartbeat do backup diário (dead man's switch, alerta em ~${HEARTBEAT_GRACE_HOURS} h sem ping)`,
    },
  ];

  if (externalHeartbeat) {
    const idx = monitors.findIndex((monitor) => monitor.key === "backup");
    const [heartbeat] = monitors.splice(idx, 1);
    notes.push(
      `BACKUP_HEARTBEAT_URL aponta para um heartbeat EXTERNO (${heartbeat.description.split(" (")[0]}) — ` +
        `o monitor "${heartbeat.friendlyName}" NÃO é gerenciado por este script (3 monitores no plano).`,
    );
  }

  return { base, monitors, externalHeartbeat, notes };
}

/** Converte um spec do plano nos parâmetros `snake_case` da API v2 (sem `url` p/ heartbeat). */
export function toApiParams(spec) {
  const params = {
    friendly_name: spec.friendlyName,
    type: String(spec.type),
  };
  if (typeof spec.url === "string" && spec.url !== "") params.url = spec.url;
  if (typeof spec.interval === "number") params.interval = String(spec.interval);
  if (typeof spec.keywordType === "number") params.keyword_type = String(spec.keywordType);
  if (typeof spec.keywordValue === "string") params.keyword_value = spec.keywordValue;
  return params;
}

/** Mensagem de erro de API legível (sem segredo): endpoint + `message`/`parameter` + dica. */
export function describeApiError(endpoint, error) {
  const message =
    typeof error?.message === "string" && error.message !== ""
      ? error.message
      : "erro desconhecido da API";
  const parameter =
    typeof error?.parameter === "string" && error.parameter !== ""
      ? ` (parâmetro: ${error.parameter})`
      : "";
  return (
    `UptimeRobot recusou ${endpoint}: ${message}${parameter} — ` +
    "verifique UPTIMEROBOT_API_KEY, SITE_URL e os parâmetros do monitor"
  );
}

/**
 * Faz uma chamada POST form-urlencoded à API v2. `api_key` só entra no corpo da requisição —
 * nunca é impresso. Lança `UptimeRobotError` em erro de transporte, HTTP não-2xx, JSON
 * inválido ou `stat: "fail"`.
 */
export async function callApi(endpoint, params, { apiKey, fetchImpl = fetch } = {}) {
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new UptimeRobotError("UPTIMEROBOT_API_KEY não definida — uso: use --dry-run sem credenciais");
  }

  const body = new URLSearchParams({ api_key: apiKey, format: "json", ...params });
  let response;
  try {
    response = await fetchImpl(`${API_BASE}/${endpoint}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "cache-control": "no-cache" },
      body,
    });
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new UptimeRobotError(`falha de rede ao chamar ${endpoint}: ${cause}`);
  }

  if (!response.ok) {
    throw new UptimeRobotError(`UptimeRobot respondeu HTTP ${response.status} em ${endpoint}`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new UptimeRobotError(`resposta não-JSON de ${endpoint}`);
  }

  if (payload?.stat !== "ok") {
    throw new UptimeRobotError(describeApiError(endpoint, payload?.error));
  }
  return payload;
}

/** Lista todos os monitores da conta (paginado, `getMonitors`). */
export async function listMonitors({ apiKey, fetchImpl = fetch } = {}) {
  const monitors = [];
  const limit = 50;
  for (let offset = 0; ; offset += limit) {
    const payload = await callApi(
      "getMonitors",
      { limit: String(limit), offset: String(offset) },
      { apiKey, fetchImpl },
    );
    const page = Array.isArray(payload.monitors) ? payload.monitors : [];
    monitors.push(...page);
    const pagination = payload.pagination ?? {};
    const total = Number.parseInt(String(pagination.total ?? monitors.length), 10);
    if (page.length === 0 || (Number.isFinite(total) && monitors.length >= total)) break;
  }
  return monitors;
}

/**
 * Decide, por `friendly_name`, o que criar e o que atualizar (idempotência).
 * A UptimeRobot não tem upsert: existente => `editMonitor`, ausente => `newMonitor`.
 */
export function planActions(desired, existing) {
  const byName = new Map(
    (Array.isArray(existing) ? existing : [])
      .filter((monitor) => typeof monitor?.friendly_name === "string")
      .map((monitor) => [monitor.friendly_name, monitor]),
  );

  const create = [];
  const update = [];
  for (const spec of desired) {
    const found = byName.get(spec.friendlyName);
    if (found && found.id !== undefined && found.id !== null) {
      update.push({ spec, id: String(found.id), current: found });
    } else {
      create.push({ spec });
    }
  }
  return { create, update };
}

/** Aplica o plano via API (DI: `createMonitor`/`editMonitor`), retornando o log de ações. */
export async function applyPlan(plan, deps) {
  const results = [];
  for (const item of plan.create) {
    const payload = await deps.createMonitor(item.spec);
    results.push({ action: "criado", name: item.spec.friendlyName, id: payload?.monitor?.id, url: payload?.monitor?.url });
  }
  for (const item of plan.update) {
    await deps.editMonitor(item.id, item.spec);
    const url = item.current?.url;
    results.push({ action: "atualizado", name: item.spec.friendlyName, id: item.id, url });
  }
  return results;
}

/** Renderiza o plano em texto legível (nunca inclui a API key). */
export function formatPlan(plan) {
  const lines = [`Plano: ${plan.monitors.length} monitor(es) para \`${plan.base}\``];
  for (const spec of plan.monitors) {
    const extra = [
      `tipo=${spec.type}`,
      spec.url ? `url=${spec.url}` : "url=(heartbeat push)",
      `intervalo=${spec.interval}s`,
      spec.keywordValue ? `keyword=${JSON.stringify(spec.keywordValue)}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    lines.push(`  - ${spec.friendlyName} — ${spec.description} [${extra}]`);
  }
  for (const note of plan.notes) lines.push(`  ! ${note}`);
  return lines.join("\n");
}

/**
 * Executa o setup. `dryRun` imprime o plano e NÃO chama a API (funciona sem credenciais);
 * fora de `dryRun`, exige `UPTIMEROBOT_API_KEY` e faz o upsert idempotente.
 * Retorna o exit code (não encerra o processo, para ser testável).
 */
export async function runSetup(options = {}) {
  const {
    dryRun = false,
    apiKey = process.env.UPTIMEROBOT_API_KEY,
    siteUrl = process.env.SITE_URL,
    backupHeartbeatUrl = process.env.BACKUP_HEARTBEAT_URL,
    fetchImpl = fetch,
    log = console.info,
  } = options;

  try {
    const plan = buildPlan({ siteUrl, backupHeartbeatUrl });
    log(formatPlan(plan));

    if (dryRun) {
      log("--dry-run: plano acima; nenhuma chamada à API foi feita.");
      return 0;
    }

    if (typeof apiKey !== "string" || apiKey.trim() === "") {
      throw new UptimeRobotError(
        "UPTIMEROBOT_API_KEY não definida — rode com `--dry-run` para ver o plano sem credenciais.",
      );
    }

    const existing = await listMonitors({ apiKey, fetchImpl });
    const actions = planActions(plan.monitors, existing);
    log(
      `UptimeRobot: ${existing.length} monitor(es) existente(s) · criar ${actions.create.length} · atualizar ${actions.update.length}`,
    );

    const results = await applyPlan(actions, {
      createMonitor: (spec) => callApi("newMonitor", toApiParams(spec), { apiKey, fetchImpl }),
      editMonitor: (id, spec) =>
        callApi("editMonitor", { id, ...toApiParams(spec) }, { apiKey, fetchImpl }),
    });

    for (const result of results) {
      log(`  ${result.action}: ${result.name} (id ${result.id ?? "?"})`);
      if (result.name === MONITOR_NAMES.backup && typeof result.url === "string") {
        log(
          `  → BACKUP_HEARTBEAT_URL=https://${String(result.url).replace(/^https?:\/\//u, "")} ` +
            "(cole no ambiente do backup-db.sh)",
        );
      }
    }
    log("UptimeRobot: setup concluído (idempotente — reexecutar não duplica monitores).");
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log(`erro: ${message}`);
    return 2;
  }
}

/** Auto-verificação: prova, sem rede, o plano, a idempotência e o fail-closed. */
async function selfTest() {
  const cases = [];
  const siteUrl = "https://example.test/";

  cases.push({
    name: "planeja os 4 monitores com tipos/urls/keywords corretos",
    run: () => {
      const plan = buildPlan({ siteUrl });
      const byKey = Object.fromEntries(plan.monitors.map((m) => [m.key, m]));
      return (
        plan.monitors.length === 4 &&
        byKey.homepage?.url === "https://example.test/pt" &&
        byKey.homepage?.keywordValue === HOMEPAGE_KEYWORD &&
        byKey.health?.url === "https://example.test/api/health" &&
        byKey.health?.keywordValue === HEALTH_KEYWORD &&
        byKey.ssl?.type === MONITOR_TYPES.HTTP &&
        byKey.ssl?.url === "https://example.test" &&
        byKey.backup?.type === MONITOR_TYPES.HEARTBEAT &&
        byKey.backup?.interval === HEARTBEAT_INTERVAL_SECONDS
      );
    },
  });

  cases.push({
    name: "idempotência: existente => update, ausente => create",
    run: () => {
      const plan = buildPlan({ siteUrl });
      const existing = [
        { id: 111, friendly_name: MONITOR_NAMES.homepage },
        { id: 222, friendly_name: MONITOR_NAMES.health },
      ];
      const actions = planActions(plan.monitors, existing);
      return actions.update.length === 2 && actions.create.length === 2;
    },
  });

  cases.push({
    name: "nada a fazer quando todos os monitores já existem",
    run: () => {
      const plan = buildPlan({ siteUrl });
      const existing = plan.monitors.map((m, index) => ({ id: index + 1, friendly_name: m.friendlyName }));
      const actions = planActions(plan.monitors, existing);
      return actions.create.length === 0 && actions.update.length === plan.monitors.length;
    },
  });

  cases.push({
    name: "heartbeat externo remove o card 4 do plano",
    run: () => {
      const plan = buildPlan({ siteUrl, backupHeartbeatUrl: "https://hc-ping.com/abc" });
      return plan.monitors.length === 3 && plan.externalHeartbeat === true;
    },
  });

  cases.push({
    name: "--dry-run sem credenciais não chama a API e retorna 0",
    run: async () => {
      let called = false;
      const code = await runSetup({
        dryRun: true,
        apiKey: "",
        siteUrl,
        fetchImpl: () => {
          called = true;
          throw new Error("não deveria chamar a API em dry-run");
        },
        log: () => {},
      });
      return code === 0 && called === false;
    },
  });

  cases.push({
    name: "sem API key e sem dry-run falha fechado (exit 2)",
    run: async () => {
      const code = await runSetup({
        apiKey: "",
        siteUrl,
        fetchImpl: () => {
          throw new Error("não deveria chamar a API sem credenciais");
        },
        log: () => {},
      });
      return code === 2;
    },
  });

  cases.push({
    name: "erro da API é reportado com clareza (stat=fail)",
    run: async () => {
      const fetchImpl = async () => ({
        ok: true,
        status: 200,
        json: async () => ({ stat: "fail", error: { message: "api_key is invalid", parameter: "api_key" } }),
      });
      try {
        await callApi("newMonitor", {}, { apiKey: "segredo-nao-vaza", fetchImpl });
        return false;
      } catch (error) {
        return error instanceof UptimeRobotError && error.message.includes("api_key is invalid");
      }
    },
  });

  let failed = 0;
  for (const testCase of cases) {
    const ok = await testCase.run();
    console.info(`${ok ? "ok" : "::error::FALHOU"} — ${testCase.name}`);
    if (!ok) failed += 1;
  }
  console.info(failed === 0 ? `self-test OK (${cases.length} casos)` : `self-test: ${failed} falha(s)`);
  return failed === 0 ? 0 : 1;
}

async function main(argv) {
  if (argv.includes("--self-test")) {
    return selfTest();
  }
  if (argv.includes("--help") || argv.includes("-h")) {
    console.info(
      "uso: node scripts/ops/uptimerobot-setup.mjs [--dry-run] [--self-test]\n" +
        "  env: UPTIMEROBOT_API_KEY (obrigatória fora de --dry-run), SITE_URL, BACKUP_HEARTBEAT_URL",
    );
    return 0;
  }
  return runSetup({ dryRun: argv.includes("--dry-run") });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
