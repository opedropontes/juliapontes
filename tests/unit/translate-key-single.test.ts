import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC_ROOT = resolve(import.meta.dirname, "../../src");
const CANONICAL = "src/i18n/translate-key.ts";

function collectSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(full);
    if (!/\.(?:ts|tsx)$/u.test(entry.name)) return [];
    return [full];
  });
}

const sourceFiles = collectSourceFiles(SRC_ROOT).map((path) => ({
  file: relative(resolve(SRC_ROOT, ".."), path).replaceAll("\\", "/"),
  source: readFileSync(path, "utf8"),
}));

describe("translateKey único (DT-07) — guarda de duplicação", () => {
  it("nenhum arquivo em src/ redefine translateKey localmente (fora do módulo canônico)", () => {
    const definition = /const\s+translateKey\s*=\s*(?:\(|useCallback\s*\()|function\s+translateKey\s*\(/u;
    const offenders = sourceFiles
      .filter(({ file }) => file !== CANONICAL)
      .filter(({ source }) => definition.test(source))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it("todo consumidor de translateKey importa o hook/função do módulo canônico @/i18n/translate-key", () => {
    const consumers = sourceFiles.filter(
      ({ file, source }) =>
        file !== CANONICAL &&
        (/\btranslateKey\s*\(/u.test(source) || /\buseTranslateKey\b/u.test(source)),
    );
    expect(consumers.length).toBeGreaterThanOrEqual(17);
    const missingImport = consumers
      .filter(({ source }) => !source.includes('from "@/i18n/translate-key"'))
      .map(({ file }) => file);
    expect(missingImport).toEqual([]);
  });
});

describe("translateKey único (DT-07) — comportamento", () => {
  it("resolve a chave traduzida e encaminha valores de interpolação", async () => {
    const mod = (await import("@/i18n/translate-key")) as typeof import("@/i18n/translate-key");
    const calls: Array<{ key: string; values?: Record<string, unknown> }> = [];
    const t = (key: string, values?: Record<string, unknown>): string => {
      calls.push(values === undefined ? { key } : { key, values });
      return `T:${key}`;
    };

    expect(mod.translateKey(t, "adminStudio.saveCta")).toBe("T:adminStudio.saveCta");
    expect(mod.translateKey(t, "booking.windowClosedBadge", { hours: 24 })).toBe(
      "T:booking.windowClosedBadge",
    );
    expect(calls).toEqual([
      { key: "adminStudio.saveCta" },
      { key: "booking.windowClosedBadge", values: { hours: 24 } },
    ]);
  });

  it("cai em errors.generic quando o tradutor lança para chave ausente", async () => {
    const mod = (await import("@/i18n/translate-key")) as typeof import("@/i18n/translate-key");
    const t = (key: string): string => {
      if (key === "errors.generic") return "Erro inesperado";
      throw new Error(`MISSING_MESSAGE: ${key}`);
    };

    expect(mod.translateKey(t, "chave.inexistente")).toBe("Erro inesperado");
    expect(mod.translateKey(t, "chave.inexistente", { a: 1 })).toBe("Erro inesperado");
  });
});
