import { describe, expect, it } from "vitest";
import { serializeJsonLd } from "@/domain/shared/json-ld";

const MALICIOUS_PAYLOAD = "</script><script>alert(1)</script>";

describe("serializeJsonLd — serialização segura de JSON-LD (issue #27)", () => {
  it("escapa '<' como \\u003c mantendo JSON válido e round-trip fiel", () => {
    const data = {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: "Italiano < B1 > A1 — perché no",
      nested: { list: ["a < b", "</script>", 42, null, true] },
    };

    const serialized = serializeJsonLd(data);

    expect(serialized).not.toContain("<");
    expect(serialized).toContain("\\u003c");
    expect(JSON.parse(serialized)).toEqual(data);
  });

  it("neutraliza payload </script><script>alert(1)</script> em título e excerpt", () => {
    const serialized = serializeJsonLd({
      headline: MALICIOUS_PAYLOAD,
      description: `Resumo </ScRiPt >${MALICIOUS_PAYLOAD}<!-- <img src=x onerror=alert(1)>`,
    });

    expect(serialized).not.toMatch(/<\/script/iu);
    expect(serialized).not.toContain("<script");
    expect(serialized).not.toContain("<!--");
    expect(serialized).not.toContain("<");

    const parsed = JSON.parse(serialized) as { headline: string; description: string };
    expect(parsed.headline).toBe(MALICIOUS_PAYLOAD);
    expect(parsed.description).toContain(MALICIOUS_PAYLOAD);
  });

  it("preserva acentos, escapes JSON e números sem alterar o conteúdo", () => {
    const data = {
      name: 'Júlia "Pontes" \\ Caffè',
      price: "197.00",
      date: new Date("2026-12-01T12:00:00.000Z").toISOString(),
    };

    const serialized = serializeJsonLd(data);

    expect(JSON.parse(serialized)).toEqual(data);
    expect(serialized).toBe(JSON.stringify(data));
  });

  it("rejeita valor não serializável em JSON (undefined) com TypeError explícito", () => {
    expect(() => serializeJsonLd(undefined)).toThrow(TypeError);
  });
});
