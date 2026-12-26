import { describe, expect, it } from "vitest";
import ptMessages from "../../messages/pt.json";
import itMessages from "../../messages/it.json";

function flattenKeys(obj: Record<string, unknown>, prefix = ""): Array<readonly [string, string]> {
  const entries: Array<readonly [string, string]> = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      entries.push(...flattenKeys(value as Record<string, unknown>, fullKey));
    } else {
      entries.push([fullKey, String(value ?? "")]);
    }
  }
  return entries.sort(([a], [b]) => a.localeCompare(b));
}

/**
 * Termos técnicos proibidos na UI voltada a alunos e à Júlia (docs/design/design-system.md #5).
 */
const FORBIDDEN_UI_JARGON = [
  /\bhttpOnly\b/i,
  /\bpgvector\b/i,
  /\bRAG\b/,
  /\bSQL\b/,
  /\bSAQ-A\b/i,
  /\bPCI-DSS\b/i,
  /\bArgon2id\b/i,
  /\bRBAC\b/,
  /\bOAuth\b/i,
  /\bTOTP\b/,
  /\baudit_logs\b/i,
  /\baria-describedby\b/i,
];

describe("Contrato Bilíngue PT-BR / IT (ADR-0006 + UX Writing)", () => {
  const ptEntries = flattenKeys(ptMessages);
  const itEntries = flattenKeys(itMessages);

  it("mantém 100% de paridade exata de chaves entre pt.json e it.json", () => {
    const ptKeys = ptEntries.map(([k]) => k);
    const itKeys = itEntries.map(([k]) => k);
    expect(ptKeys).toEqual(itKeys);
  });

  it("não possui valores vazios nem jargão técnico de engenharia na UI", () => {
    for (const [locale, entries] of [
      ["pt", ptEntries],
      ["it", itEntries],
    ] as const) {
      for (const [key, value] of entries) {
        expect(value.trim().length, `${locale}:${key} não pode ser vazio`).toBeGreaterThan(0);
        for (const pattern of FORBIDDEN_UI_JARGON) {
          expect(
            pattern.test(value),
            `Jargão técnico proibido (${pattern}) encontrado em ${locale}:${key} => "${value}"`,
          ).toBe(false);
        }
      }
    }
  });
});
