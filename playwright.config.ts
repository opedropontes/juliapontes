import { defineConfig, devices } from "@playwright/test";

const e2ePort = process.env.E2E_PORT ?? "3100";
const baseURL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${e2ePort}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  // No CI: anotações GitHub + report HTML (publicado como artifact pelo workflow).
  // Localmente: reporter `list` no terminal.
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Issue #52: scan axe também no viewport mobile (smoke + a11y), além do desktop.
      name: "mobile",
      testMatch: /(?:smoke|a11y)\.spec\.ts/,
      use: { ...devices["Pixel 7"] },
    },
  ],
  // Sobe o mesmo artefato `output: "standalone"` empacotado em produção (Docker/Coolify)
  // via `node .next/standalone/server.js` — não `next start`, que emite o aviso
  // `"next start" does not work with "output: standalone"` no Next 16.5.
  // O launcher copia `public/`/`.next/static/` e carrega `.env.local` quando existir.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "node scripts/serve-standalone.mjs",
        url: `${baseURL}/pt`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        env: {
          ...process.env,
          PORT: e2ePort,
          HOSTNAME: "127.0.0.1",
          APP_URL: baseURL,
        },
      },
});
