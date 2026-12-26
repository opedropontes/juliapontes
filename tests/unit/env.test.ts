import { describe, expect, it } from "vitest";
import { parseEnv } from "@/application/env";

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

  it("aceita DATABASE_URL PostgreSQL válida", () => {
    const res = parseEnv({
      NODE_ENV: "production",
      APP_URL: "https://juliapontes.com.br",
      DATABASE_URL: "postgresql://juliapontes:secret@postgres:5432/juliapontes",
    });
    expect(res.ok).toBe(true);
  });
});
