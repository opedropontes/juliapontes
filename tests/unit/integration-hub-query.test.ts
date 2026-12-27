import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { integrationHubQuerySchema } from "@/application/contracts/admin.contracts";

describe("Query do hub de integrações validada por Zod (juliapontes#39)", () => {
  it("aceita apenas módulos conhecidos e rejeita valores/parâmetros inválidos", () => {
    expect(integrationHubQuerySchema.safeParse({}).success).toBe(true);
    for (const modulo of ["tutor", "media", "zoom", "calendar", "asaas", "email"]) {
      const parsed = integrationHubQuerySchema.safeParse({ modulo });
      expect(parsed.success && parsed.data.modulo).toBe(modulo);
    }
    expect(integrationHubQuerySchema.safeParse({ modulo: "financeiro" }).success).toBe(false);
    expect(integrationHubQuerySchema.safeParse({ modulo: ["tutor", "media"] }).success).toBe(false);
    expect(integrationHubQuerySchema.safeParse({ outro: "x" }).success).toBe(false);
  });

  it("página /admin/integracoes valida searchParams com Zod em vez de cast de query string", () => {
    const page = readFileSync(
      resolve(import.meta.dirname, "../../src/app/[locale]/admin/integracoes/page.tsx"),
      "utf8",
    );
    expect(page).toContain("integrationHubQuerySchema");
    expect(page).not.toMatch(/resolvedSearch\.modulo\s+as\s+IntegrationModuleId/u);
  });
});
