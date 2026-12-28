import { describe, expect, it } from "vitest";
import { extractMetricsToken, isMetricsTokenValid } from "@/infrastructure/metrics/metrics-auth";

describe("autenticação do endpoint de métricas por token (juliapontes#73)", () => {
  it("extrai o token do header Authorization: Bearer (case-insensitive, com espaços)", () => {
    expect(extractMetricsToken("Bearer s3gredo", null)).toBe("s3gredo");
    expect(extractMetricsToken("bearer   s3gredo  ", null)).toBe("s3gredo");
    expect(extractMetricsToken(null, "via-query")).toBe("via-query");
    expect(extractMetricsToken(null, "  via-query  ")).toBe("via-query");
  });

  it("header Bearer tem precedência sobre o query param e header vazio cai no query", () => {
    expect(extractMetricsToken("Bearer do-header", "da-query")).toBe("do-header");
    expect(extractMetricsToken("Basic dXNlcjpwYXNz", "da-query")).toBe("da-query");
    expect(extractMetricsToken("Bearer   ", "da-query")).toBeNull();
    expect(extractMetricsToken(null, "")).toBeNull();
    expect(extractMetricsToken(undefined, undefined)).toBeNull();
  });

  it("valida o token em tempo constante apenas quando METRICS_TOKEN está configurado", () => {
    expect(isMetricsTokenValid("Bearer s3gredo", null, "s3gredo")).toBe(true);
    expect(isMetricsTokenValid(null, "s3gredo", "s3gredo")).toBe(true);
    expect(isMetricsTokenValid("Bearer errado", null, "s3gredo")).toBe(false);
    expect(isMetricsTokenValid("Bearer s3gredo", null, "outro-token")).toBe(false);
    expect(isMetricsTokenValid(null, null, "s3gredo")).toBe(false);
  });

  it("falha fechado quando METRICS_TOKEN está ausente/vazio (nenhum token é aceito)", () => {
    expect(isMetricsTokenValid("Bearer ", null, undefined)).toBe(false);
    expect(isMetricsTokenValid(null, "", undefined)).toBe(false);
    expect(isMetricsTokenValid(null, "qualquer", undefined)).toBe(false);
    expect(isMetricsTokenValid(null, "qualquer", "")).toBe(false);
    expect(isMetricsTokenValid(null, "", "")).toBe(false);
  });

  it("rejeita candidatos absurdamente longos sem lançar (anti-DoS no timingSafeEqual)", () => {
    const huge = "x".repeat(10_000);
    expect(isMetricsTokenValid(`Bearer ${huge}`, null, "s3gredo")).toBe(false);
    expect(extractMetricsToken(`Bearer ${huge}`, null)).toBeNull();
  });
});
