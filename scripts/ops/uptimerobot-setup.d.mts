/**
 * Tipos do provisionamento idempotente dos monitores do UptimeRobot
 * (`scripts/ops/uptimerobot-setup.mjs`, juliapontes#77).
 * O script é JavaScript puro (roda com `node` no CI/VPS, sem build); este arquivo dá
 * tipos ao import dos testes, já que `allowJs: false` no tsconfig.
 */

export declare const API_BASE: string;
export declare const MONITOR_TYPES: Readonly<{ HTTP: number; KEYWORD: number; HEARTBEAT: number }>;
export declare const KEYWORD_TYPES: Readonly<{ EXISTS: number; NOT_EXISTS: number }>;
export declare const DEFAULT_SITE_URL: string;
export declare const HOMEPAGE_PATH: string;
export declare const HEALTH_PATH: string;
export declare const HOMEPAGE_KEYWORD: string;
export declare const HEALTH_KEYWORD: string;
export declare const DEFAULT_INTERVAL_SECONDS: number;
export declare const SSL_INTERVAL_SECONDS: number;
export declare const HEARTBEAT_INTERVAL_SECONDS: number;
export declare const HEARTBEAT_GRACE_HOURS: number;
export declare const UPTIMEROBOT_HOST_SUFFIX: string;
export declare const MONITOR_NAMES: Readonly<{
  homepage: string;
  health: string;
  ssl: string;
  backup: string;
}>;

export declare class UptimeRobotError extends Error {}

export interface MonitorSpec {
  key: string;
  friendlyName: string;
  type: number;
  url?: string;
  keywordType?: number;
  keywordValue?: string;
  interval: number;
  description: string;
}

export interface MonitorPlan {
  base: string;
  monitors: MonitorSpec[];
  externalHeartbeat: boolean;
  notes: string[];
}

export interface ExistingMonitor {
  id: number | string;
  friendly_name: string;
  url?: string;
}

export interface PlannedActions {
  create: { spec: MonitorSpec }[];
  update: { spec: MonitorSpec; id: string; current: ExistingMonitor }[];
}

export interface ApplyResult {
  action: string;
  name: string;
  id?: number | string;
  url?: string;
}

export type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: unknown },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export declare function normalizeBaseUrl(raw?: string): string;
export declare function isExternalHeartbeat(backupHeartbeatUrl?: string): boolean;
export declare function buildPlan(input?: { siteUrl?: string; backupHeartbeatUrl?: string }): MonitorPlan;
export declare function toApiParams(spec: MonitorSpec): Record<string, string>;
export declare function describeApiError(endpoint: string, error?: unknown): string;
export declare function callApi(
  endpoint: string,
  params: Record<string, string>,
  options?: { apiKey?: string; fetchImpl?: FetchLike },
): Promise<{ stat: string; monitors?: unknown[]; monitor?: { id?: number | string; url?: string }; pagination?: { total?: number | string } }>;
export declare function listMonitors(options?: {
  apiKey?: string;
  fetchImpl?: FetchLike;
}): Promise<ExistingMonitor[]>;
export declare function planActions(desired: MonitorSpec[], existing: ExistingMonitor[]): PlannedActions;
export declare function applyPlan(
  plan: PlannedActions,
  deps: {
    createMonitor: (spec: MonitorSpec) => Promise<{ monitor?: { id?: number | string; url?: string } } | undefined>;
    editMonitor: (id: string, spec: MonitorSpec) => Promise<unknown>;
  },
): Promise<ApplyResult[]>;
export declare function formatPlan(plan: MonitorPlan): string;
export declare function runSetup(options?: {
  dryRun?: boolean;
  apiKey?: string;
  siteUrl?: string;
  backupHeartbeatUrl?: string;
  fetchImpl?: FetchLike;
  log?: (message: string) => void;
}): Promise<number>;
