import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/contract/**/*.test.ts"],
    // Calibração de timeout (mesmo valor de `vitest.integration.config.mts`): testes que
    // carregam módulos pesados (ex.: `eslint-type-aware-config` importa `eslint.config.mjs`,
    // ~1,5 s isolado) passam de 5 s quando a suíte inteira roda em paralelo sob carga —
    // o gate é a suíte completa, então o limite global comporta a contenção entre workers.
    testTimeout: 15_000,
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/domain/**", "src/application/**"],
    },
  },
});
