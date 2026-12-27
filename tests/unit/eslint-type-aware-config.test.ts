import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

interface FlatConfigBlock {
  readonly files?: unknown;
  readonly languageOptions?: {
    readonly parserOptions?: {
      readonly projectService?: unknown;
      readonly project?: unknown;
    };
  };
  readonly rules?: Record<string, unknown>;
}

const ESLINT_CONFIG_PATH = resolve(import.meta.dirname, "../../eslint.config.mjs");

describe("ESLint type-aware habilitado (juliapontes#39)", () => {
  it("configura parserOptions.projectService e as regras no-floating-promises/no-misused-promises", async () => {
    const mod = (await import(ESLINT_CONFIG_PATH)) as { default: unknown };
    const blocks: FlatConfigBlock[] = [];

    const collect = (value: unknown): void => {
      if (Array.isArray(value)) {
        for (const item of value) collect(item);
      } else if (value && typeof value === "object") {
        blocks.push(value as FlatConfigBlock);
      }
    };
    collect(mod.default);

    const typeAwareBlock = blocks.find(
      (block) => block.languageOptions?.parserOptions?.projectService,
    );
    expect(typeAwareBlock, "nenhum bloco com languageOptions.parserOptions.projectService").toBeDefined();

    const files = Array.isArray(typeAwareBlock?.files) ? typeAwareBlock.files.map(String) : [];
    expect(files.some((pattern) => pattern.includes("*.ts"))).toBe(true);

    const rules = typeAwareBlock?.rules ?? {};
    const enabledAsError = (rules: Record<string, unknown>, name: string): boolean => {
      const value = rules[name];
      return value === "error" || (Array.isArray(value) && value[0] === "error");
    };
    expect(enabledAsError(rules, "@typescript-eslint/no-floating-promises")).toBe(true);
    expect(enabledAsError(rules, "@typescript-eslint/no-misused-promises")).toBe(true);

    // A configuração precisa ser carregável (sem depender de plugin ausente no package.json).
    const raw = readFileSync(ESLINT_CONFIG_PATH, "utf8");
    expect(raw).not.toContain("@typescript-eslint/eslint-plugin");
  });
});
