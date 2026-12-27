import { defineConfig } from "vitest/config";
import path from "node:path";

// Guarda de CI (opedropontes/juliapontes#30): sem DATABASE_URL a suíte inteira
// vira `describe.skipIf(!databaseUrl)` e sai 0 (falso-verde). No CI, exigimos
// banco configurado já na carga da config — falha rápido e com mensagem clara.
if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error(
    "[vitest.integration] DATABASE_URL é obrigatório quando CI está definido: " +
      "a suíte de integração não pode ser pulada por ausência de banco (juliapontes#30).",
  );
}

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    testTimeout: 15_000,
    reporters: ["default", "./tests/integration/strict-skipped-reporter.mjs"],
  },
});
