import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  envSchemaKeys,
  parseEnv,
  resolveCryptoSecrets,
  resolveEffectiveAppUrl,
} from "@/application/env";

const PROD_ENV = {
  NODE_ENV: "production",
  APP_URL: "https://juliapontes.com.br",
  DATABASE_URL: "postgresql://juliapontes:secret@postgres:5432/juliapontes",
  ASAAS_API_BASE_URL: "https://api.asaas.com/v3",
} as const;

const SANDBOX_ASAAS_BASE_URL = "https://api-sandbox.asaas.com/v3";

function issuePaths(res: ReturnType<typeof parseEnv>): readonly string[] {
  if (res.ok) return [];
  const issues = (res.error.details?.issues ?? []) as readonly { readonly path: string }[];
  return issues.map((issue) => issue.path);
}

describe("parseEnv (Schema-First)", () => {
  it("aplica defaults seguros quando variáveis opcionais estão ausentes", () => {
    const res = parseEnv({});
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.NODE_ENV).toBe("development");
      expect(res.data.APP_URL).toBe("http://localhost:3000");
      expect(res.data.WORKER_HEARTBEAT_MAX_AGE_MS).toBe(60_000);
    }
  });

  it("rejeita DATABASE_URL com protocolo inválido", () => {
    const res = parseEnv({ DATABASE_URL: "mysql://user:pass@localhost/db" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("aceita DATABASE_URL PostgreSQL válida e falha fechado em produção sem segredos fortes", () => {
    const res = parseEnv(PROD_ENV);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(resolveCryptoSecrets(res.data).ok).toBe(false);
    }

    const withDevSecret = parseEnv({
      ...PROD_ENV,
      SESSION_SECRET: "dev_only_secret_must_be_rejected_in_prod_0000",
      ENCRYPTION_KEY: "dev_only_key_must_be_rejected_in_prod_000000",
    });
    expect(withDevSecret.ok).toBe(true);
    if (withDevSecret.ok) {
      expect(resolveCryptoSecrets(withDevSecret.data).ok).toBe(false);
    }
  });

  it("exige DATABASE_URL fora de development/test (fail-fast em produção)", () => {
    for (const NODE_ENV of ["development", "test"] as const) {
      expect(parseEnv({ NODE_ENV }).ok).toBe(true);
    }

    const withoutDb = {
      NODE_ENV: PROD_ENV.NODE_ENV,
      APP_URL: PROD_ENV.APP_URL,
      ASAAS_API_BASE_URL: PROD_ENV.ASAAS_API_BASE_URL,
    };
    const res = parseEnv(withoutDb);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION_ERROR");
      expect(issuePaths(res)).toContain("DATABASE_URL");
    }
  });

  it("remove o default sandbox do Asaas em produção e exige ASAAS_API_BASE_URL explícita", () => {
    for (const NODE_ENV of ["development", "test"] as const) {
      const res = parseEnv({ NODE_ENV });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.ASAAS_API_BASE_URL).toBe(SANDBOX_ASAAS_BASE_URL);
      }
    }

    const withoutAsaas = {
      NODE_ENV: PROD_ENV.NODE_ENV,
      APP_URL: PROD_ENV.APP_URL,
      DATABASE_URL: PROD_ENV.DATABASE_URL,
    };
    const missing = parseEnv(withoutAsaas);
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("VALIDATION_ERROR");
      expect(issuePaths(missing)).toContain("ASAAS_API_BASE_URL");
    }

    const explicit = parseEnv(PROD_ENV);
    expect(explicit.ok).toBe(true);
    if (explicit.ok) {
      expect(explicit.data.ASAAS_API_BASE_URL).toBe("https://api.asaas.com/v3");
    }
  });

  it("mantém .env.example em paridade com o envSchema (inclui GEMINI_API_BASE_URL)", () => {
    const exampleLines = readFileSync(resolve(process.cwd(), ".env.example"), "utf8").split(/\r?\n/u);
    const exampleKeys = new Set(
      exampleLines
        .map((line) => /^#?\s*([A-Z][A-Z0-9_]+)=/u.exec(line)?.[1])
        .filter((key): key is string => typeof key === "string" && !key.startsWith("POSTGRES_")),
    );

    expect(envSchemaKeys).toContain("GEMINI_API_BASE_URL");
    const missingKeys = envSchemaKeys.filter(
      (key) => key !== "NODE_ENV" && !exampleKeys.has(key),
    );
    expect(missingKeys).toEqual([]);
    expect(exampleLines).toContain(
      "GEMINI_API_BASE_URL=https://generativelanguage.googleapis.com/v1beta",
    );
  });

  it("METRICS_TOKEN é opcional (vazio vira undefined) e WORKER_METRICS_PORT tem default 9464 (juliapontes#73)", () => {
    const defaults = parseEnv({});
    expect(defaults.ok).toBe(true);
    if (defaults.ok) {
      expect(defaults.data.METRICS_TOKEN).toBeUndefined();
      expect(defaults.data.WORKER_METRICS_PORT).toBe(9464);
    }

    const blankToken = parseEnv({ METRICS_TOKEN: "   " });
    expect(blankToken.ok).toBe(true);
    if (blankToken.ok) {
      expect(blankToken.data.METRICS_TOKEN).toBeUndefined();
    }

    const configured = parseEnv({ METRICS_TOKEN: "tok_abc123", WORKER_METRICS_PORT: "0" });
    expect(configured.ok).toBe(true);
    if (configured.ok) {
      expect(configured.data.METRICS_TOKEN).toBe("tok_abc123");
      expect(configured.data.WORKER_METRICS_PORT).toBe(0);
    }

    expect(parseEnv({ WORKER_METRICS_PORT: "-1" }).ok).toBe(false);
    expect(parseEnv({ WORKER_METRICS_PORT: "70000" }).ok).toBe(false);
  });

  it("acompanha a porta local em loopback e bloqueia Host Header Injection em produção", () => {
    expect(resolveEffectiveAppUrl("http://localhost:3000", "http://localhost:3001")).toBe(
      "http://localhost:3001",
    );
    expect(resolveEffectiveAppUrl("http://localhost:3000", "http://127.0.0.1:3100")).toBe(
      "http://127.0.0.1:3100",
    );
    expect(resolveEffectiveAppUrl("http://localhost:3000", "https://evil.example")).toBe(
      "http://localhost:3000",
    );
    expect(resolveEffectiveAppUrl("https://juliapontes.com.br", "http://localhost:3001")).toBe(
      "https://juliapontes.com.br",
    );
    expect(resolveEffectiveAppUrl("https://juliapontes.com.br", "https://evil.example")).toBe(
      "https://juliapontes.com.br",
    );
  });
});
