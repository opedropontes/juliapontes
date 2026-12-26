import { describe, expect, it } from "vitest";
import { parseEnv, resolveCryptoSecrets, resolveEffectiveAppUrl } from "@/application/env";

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
    const res = parseEnv({
      NODE_ENV: "production",
      APP_URL: "https://juliapontes.com.br",
      DATABASE_URL: "postgresql://juliapontes:secret@postgres:5432/juliapontes",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(resolveCryptoSecrets(res.data).ok).toBe(false);
    }

    const withDevSecret = parseEnv({
      NODE_ENV: "production",
      APP_URL: "https://juliapontes.com.br",
      SESSION_SECRET: "dev_only_secret_must_be_rejected_in_prod_0000",
      ENCRYPTION_KEY: "dev_only_key_must_be_rejected_in_prod_000000",
    });
    expect(withDevSecret.ok).toBe(true);
    if (withDevSecret.ok) {
      expect(resolveCryptoSecrets(withDevSecret.data).ok).toBe(false);
    }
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
